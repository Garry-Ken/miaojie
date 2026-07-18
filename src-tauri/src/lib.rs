mod capture;
mod history;
mod overlay;
mod pin;
mod vision;
mod windetect;

pub const DEFAULT_HOTKEY: &str = "ctrl+cmd+a";

fn stored_hotkey(app: &AppHandle) -> String {
    use tauri_plugin_store::StoreExt;
    app.store("settings.json")
        .ok()
        .and_then(|s| s.get("hotkey"))
        .and_then(|v| v.as_str().map(String::from))
        .unwrap_or_else(|| DEFAULT_HOTKEY.into())
}

#[tauri::command]
fn get_hotkey(app: AppHandle) -> String {
    stored_hotkey(&app)
}

/// 重新注册全局快捷键;冲突/非法时报错并保持旧键
#[tauri::command]
fn set_hotkey(app: AppHandle, shortcut: String) -> Result<(), String> {
    use tauri_plugin_global_shortcut::GlobalShortcutExt;
    use tauri_plugin_store::StoreExt;
    let gs = app.global_shortcut();
    let old = stored_hotkey(&app);
    let _ = gs.unregister_all();
    if let Err(e) = gs.register(shortcut.as_str()) {
        let _ = gs.register(old.as_str());
        return Err(format!("注册失败:{e}"));
    }
    let store = app.store("settings.json").map_err(|e| e.to_string())?;
    store.set("hotkey", serde_json::json!(shortcut));
    let _ = store.save();
    Ok(())
}

use tauri::{
    menu::{MenuBuilder, MenuItemBuilder},
    tray::TrayIconBuilder,
    AppHandle, Manager,
};

pub fn show_main(app: &AppHandle) {
    let app2 = app.clone();
    let _ = app.run_on_main_thread(move || {
        if let Some(w) = app2.get_webview_window("main") {
            let _ = w.show();
            let _ = w.set_focus();
        }
    });
}

/// 程序化绘制托盘模板图标(44×44,四角截图框 + 中心点)。
/// 模板图只看 alpha 通道,macOS 自动适配深浅色菜单栏。
fn tray_icon() -> tauri::image::Image<'static> {
    const S: usize = 44;
    let mut buf = vec![0u8; S * S * 4];
    fn fill(buf: &mut [u8], x0: usize, y0: usize, x1: usize, y1: usize) {
        for y in y0..y1 {
            for x in x0..x1 {
                buf[(y * S + x) * 4 + 3] = 255;
            }
        }
    }
    const M: usize = 6; // 边距
    const A: usize = 13; // 角臂长
    const W: usize = 4; // 线宽
    // 四角 L 形
    fill(&mut buf, M, M, M + A, M + W);
    fill(&mut buf, M, M, M + W, M + A);
    fill(&mut buf, S - M - A, M, S - M, M + W);
    fill(&mut buf, S - M - W, M, S - M, M + A);
    fill(&mut buf, M, S - M - W, M + A, S - M);
    fill(&mut buf, M, S - M - A, M + W, S - M);
    fill(&mut buf, S - M - A, S - M - W, S - M, S - M);
    fill(&mut buf, S - M - W, S - M - A, S - M, S - M);
    // 中心点
    fill(&mut buf, S / 2 - 3, S / 2 - 3, S / 2 + 3, S / 2 + 3);
    tauri::image::Image::new_owned(buf, S as u32, S as u32)
}

/// 仅 debug 构建:轮询 $TMPDIR/miaojie/trigger 文件,存在即触发截图。
/// 用于自动化验证(全局快捷键无法由脚本模拟)。
#[cfg(debug_assertions)]
fn spawn_trigger_watcher(app: &AppHandle) {
    let app = app.clone();
    std::thread::spawn(move || loop {
        let p = std::env::temp_dir().join("miaojie-trigger");
        if p.exists() {
            let force = std::fs::read_to_string(&p)
                .map(|s| s.trim() == "force")
                .unwrap_or(false);
            let _ = std::fs::remove_file(&p);
            if force {
                // 绕过预检直接抓屏:失败也会促使 TCC 注册本 app
                capture::force_grab_for_registration(&app);
            } else {
                capture::trigger_capture_delayed(&app, 0);
            }
        }
        std::thread::sleep(std::time::Duration::from_millis(300));
    });
}

fn build_tray(app: &AppHandle) -> tauri::Result<()> {
    let capture_i = MenuItemBuilder::with_id("capture", "截图")
        .accelerator("Ctrl+Cmd+A")
        .build(app)?;
    let settings_i = MenuItemBuilder::with_id("settings", "设置…").build(app)?;
    let quit_i = MenuItemBuilder::with_id("quit", "退出妙截").build(app)?;
    let menu = MenuBuilder::new(app)
        .item(&capture_i)
        .separator()
        .item(&settings_i)
        .separator()
        .item(&quit_i)
        .build()?;
    let _tray = TrayIconBuilder::with_id("main")
        .icon(tray_icon())
        .icon_as_template(true)
        .menu(&menu)
        .on_menu_event(|app, event| match event.id().as_ref() {
            // 延迟等托盘菜单收起,避免截到菜单残影
            "capture" => capture::trigger_capture_delayed(app, 150),
            "settings" => show_main(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .build(app)?;
    Ok(())
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_store::Builder::new().build())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ))
        .manage(capture::CaptureSession::default())
        .setup(|app| {
            // 菜单栏常驻:无 Dock 图标、无应用菜单(plist 的 LSUIElement 会被
            // tauri 默认的 Regular 策略覆盖,必须运行时显式设置)。
            // Accessory 同时保证唤起遮罩不激活 app、不切换 Space、不打扰当前应用。
            // MIAOJIE_REGULAR=1 保留 Dock 图标供 UI 自动化验证,仅 debug 构建生效。
            #[cfg(target_os = "macos")]
            {
                let keep_regular =
                    cfg!(debug_assertions) && std::env::var("MIAOJIE_REGULAR").is_ok();
                if !keep_regular {
                    app.set_activation_policy(tauri::ActivationPolicy::Accessory);
                }
            }
            {
                use tauri_plugin_global_shortcut::{
                    Builder as GsBuilder, GlobalShortcutExt, ShortcutState,
                };
                app.handle().plugin(
                    GsBuilder::new()
                        .with_handler(|app, _shortcut, event| {
                            if event.state == ShortcutState::Pressed {
                                capture::trigger_capture_delayed(app, 0);
                            }
                        })
                        .build(),
                )?;
                let hk = stored_hotkey(app.handle());
                if let Err(e) = app.global_shortcut().register(hk.as_str()) {
                    capture::dlog(&format!("快捷键 {hk} 注册失败: {e},回退默认"));
                    let _ = app.global_shortcut().register(DEFAULT_HOTKEY);
                }
            }
            build_tray(app.handle())?;
            #[cfg(debug_assertions)]
            spawn_trigger_watcher(app.handle());
            // 首启无权限 → 弹出引导窗;有权限则静默常驻托盘
            if !capture::has_screen_permission() {
                show_main(app.handle());
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            // 主窗点关闭 = 隐藏,app 常驻托盘
            if window.label() == "main" {
                if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            capture::get_capture_session,
            capture::check_screen_permission_cmd,
            capture::request_screen_permission,
            capture::open_screen_settings,
            capture::restart_app,
            capture::capture_now,
            capture::finish_capture,
            capture::cancel_capture,
            capture::copy_text,
            pin::pin_capture,
            vision::ocr_capture,
            history::list_history,
            history::copy_history_item,
            history::reveal_history,
            get_hotkey,
            set_hotkey,
        ])
        .build(tauri::generate_context!())
        .expect("error while building miaojie")
        .run(|app, event| {
            match event {
                // overlay 全部销毁后不退出(常驻托盘);仅显式 app.exit(code) 放行
                tauri::RunEvent::ExitRequested { api, code, .. } => {
                    if code.is_none() {
                        api.prevent_exit();
                    }
                }
                // 用户在 Finder/启动台再次打开 app → 显示主窗
                #[cfg(target_os = "macos")]
                tauri::RunEvent::Reopen { .. } => {
                    show_main(app);
                }
                _ => {}
            }
        });
}

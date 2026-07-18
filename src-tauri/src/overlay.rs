use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

use crate::capture::MonitorInfo;

/// 抬到菜单栏和 Dock 之上,并允许出现在所有 Space / 全屏辅助层
/// (break-bell 已验证模式)
#[cfg(target_os = "macos")]
fn raise_above_everything(win: &tauri::WebviewWindow) {
    use cocoa::appkit::{NSWindow, NSWindowCollectionBehavior};
    use cocoa::base::id;
    if let Ok(ns) = win.ns_window() {
        let ns = ns as id;
        // MIAOJIE_WINLEVEL 供 UI 自动化验证降层级用,仅 debug 构建生效
        let level: i64 = if cfg!(debug_assertions) {
            std::env::var("MIAOJIE_WINLEVEL")
                .ok()
                .and_then(|v| v.parse().ok())
                .unwrap_or(25)
        } else {
            25
        };
        unsafe {
            ns.setLevel_(level); // 默认 25 = NSStatusWindowLevel,高于菜单栏与 Dock
            let behavior = NSWindowCollectionBehavior::NSWindowCollectionBehaviorCanJoinAllSpaces
                | NSWindowCollectionBehavior::NSWindowCollectionBehaviorFullScreenAuxiliary
                | NSWindowCollectionBehavior::NSWindowCollectionBehaviorStationary;
            ns.setCollectionBehavior_(behavior);
        }
    }
}

/// 每个显示器开一个全屏遮罩窗,加载对应冻结帧。
/// 窗口位置/尺寸直接用 xcap 的全局逻辑坐标(与 tao 同为 CG 左上原点坐标系)。
pub fn show_overlays(app: &AppHandle, infos: Vec<MonitorInfo>) {
    let app2 = app.clone();
    let _ = app.run_on_main_thread(move || {
        for info in &infos {
            let label = format!("overlay-{}", info.index);
            if app2.get_webview_window(&label).is_some() {
                continue;
            }
            let url = format!("index.html?mode=overlay&idx={}", info.index);
            let built = WebviewWindowBuilder::new(&app2, &label, WebviewUrl::App(url.into()))
                .decorations(false)
                .always_on_top(true)
                .skip_taskbar(true)
                .visible_on_all_workspaces(true)
                .resizable(false)
                .shadow(false)
                .focused(true)
                .visible(false)
                .accept_first_mouse(true)
                .build();
            match built {
                Ok(win) => {
                    let _ = win.set_position(tauri::LogicalPosition::new(info.x, info.y));
                    let _ = win.set_size(tauri::LogicalSize::new(info.width, info.height));
                    #[cfg(target_os = "macos")]
                    raise_above_everything(&win);
                    let _ = win.show();
                    let _ = win.set_focus();
                    crate::capture::dlog(&format!("overlay {label} 已显示"));
                }
                Err(e) => crate::capture::dlog(&format!("overlay {label} 创建失败: {e}")),
            }
        }
    });
}

pub fn close_overlays(app: &AppHandle) {
    let app2 = app.clone();
    let _ = app.run_on_main_thread(move || {
        for (label, win) in app2.webview_windows() {
            if label.starts_with("overlay-") {
                let _ = win.destroy();
            }
        }
    });
}

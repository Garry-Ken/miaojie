use serde::{Deserialize, Serialize};
use std::{fs, path::Path, path::PathBuf, sync::Mutex};
use tauri::{AppHandle, Manager};

use crate::overlay;
use crate::windetect::{self, WinRect};

fn estr<E: std::fmt::Display>(e: E) -> String {
    e.to_string()
}

/// debug 构建的文件日志(open 启动的 app stderr 不可见)
pub fn dlog(msg: &str) {
    #[cfg(debug_assertions)]
    {
        use std::io::Write;
        if let Ok(mut f) = std::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(std::env::temp_dir().join("miaojie-debug.log"))
        {
            let _ = writeln!(
                f,
                "[{}] {}",
                chrono::Local::now().format("%H:%M:%S%.3f"),
                msg
            );
        }
    }
    #[cfg(not(debug_assertions))]
    let _ = msg;
}

#[derive(Serialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct MonitorInfo {
    pub index: usize,
    /// 全局逻辑坐标(CG 坐标系,主屏左上为原点)
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    pub scale_factor: f64,
    /// 冻结帧 PNG(物理像素)
    pub image_path: String,
}

#[derive(Serialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct SessionData {
    pub monitors: Vec<MonitorInfo>,
    /// 冻结时刻的可吸附窗口(z 序前到后,全局逻辑坐标)
    pub windows: Vec<WinRect>,
}

#[derive(Default)]
pub struct CaptureSession(pub Mutex<SessionData>);

#[link(name = "CoreGraphics", kind = "framework")]
extern "C" {
    fn CGPreflightScreenCaptureAccess() -> bool;
    fn CGRequestScreenCaptureAccess() -> bool;
}

static PERM_OK: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// macOS 15 上 CGPreflightScreenCaptureAccess 可能与 ScreenCaptureKit
/// 的实际权限状态不同步(误报 false),preflight 失败时实际试抓一帧判定。
pub fn has_screen_permission() -> bool {
    use std::sync::atomic::Ordering;
    if PERM_OK.load(Ordering::Relaxed) {
        return true;
    }
    let ok = unsafe { CGPreflightScreenCaptureAccess() } || capture_probe();
    if ok {
        PERM_OK.store(true, Ordering::Relaxed);
    }
    ok
}

fn capture_probe() -> bool {
    xcap::Monitor::all()
        .ok()
        .and_then(|ms| ms.into_iter().next())
        .and_then(|m| m.capture_image().ok())
        .is_some()
}

#[tauri::command]
pub fn check_screen_permission_cmd() -> bool {
    has_screen_permission()
}

#[tauri::command]
pub fn request_screen_permission() -> bool {
    unsafe { CGRequestScreenCaptureAccess() }
}

#[tauri::command]
pub fn open_screen_settings(app: AppHandle) {
    use tauri_plugin_opener::OpenerExt;
    let _ = app.opener().open_url(
        "x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture",
        None::<String>,
    );
}

#[tauri::command]
pub fn restart_app(app: AppHandle) {
    app.restart();
}

#[tauri::command]
pub fn capture_now(app: AppHandle) {
    trigger_capture_delayed(&app, 150);
}

#[tauri::command]
pub fn cancel_capture(app: AppHandle) {
    overlay::close_overlays(&app);
}

fn temp_dir() -> PathBuf {
    std::env::temp_dir().join("miaojie")
}

/// debug 用:无视预检直接尝试抓屏,促使 TCC 注册本 app(macOS 15 上
/// CGRequestScreenCaptureAccess 可能被限流不弹条目)
#[cfg(debug_assertions)]
pub fn force_grab_for_registration(_app: &AppHandle) {
    dlog("force: 绕过预检直接抓屏(触发 TCC 注册)");
    match grab_all() {
        Ok(v) => dlog(&format!("force: 竟然抓成功了 {} 屏", v.len())),
        Err(e) => dlog(&format!("force: 抓屏失败(预期): {e}")),
    }
}

pub fn trigger_capture_delayed(app: &AppHandle, delay_ms: u64) {
    let app = app.clone();
    std::thread::spawn(move || {
        // 主窗可见则先藏起来,避免截到设置窗自己
        if let Some(w) = app.get_webview_window("main") {
            if w.is_visible().unwrap_or(false) {
                let _ = w.hide();
                std::thread::sleep(std::time::Duration::from_millis(200));
            }
        }
        if delay_ms > 0 {
            std::thread::sleep(std::time::Duration::from_millis(delay_ms));
        }
        trigger_capture_now(&app);
    });
}

fn trigger_capture_now(app: &AppHandle) {
    // 防重入:已有遮罩窗则忽略
    if app
        .webview_windows()
        .keys()
        .any(|l| l.starts_with("overlay-"))
    {
        dlog("trigger: overlay 已存在,忽略");
        return;
    }
    if !has_screen_permission() {
        dlog("trigger: 无屏幕录制权限 → 引导窗");
        // 请求一次让 app 出现在系统设置的屏幕录制列表里,再弹引导窗
        unsafe { CGRequestScreenCaptureAccess() };
        crate::show_main(app);
        return;
    }
    dlog("trigger: 开始抓屏");
    match grab_all() {
        Ok(infos) => {
            dlog(&format!("trigger: 抓到 {} 屏,开遮罩", infos.len()));
            let windows = windetect::list_windows();
            *app.state::<CaptureSession>().0.lock().unwrap() = SessionData {
                monitors: infos.clone(),
                windows,
            };
            overlay::show_overlays(app, infos);
        }
        Err(e) => dlog(&format!("抓屏失败: {e}")),
    }
}

fn save_png_fast(img: &image::RgbaImage, path: &Path) -> Result<(), String> {
    use image::codecs::png::{CompressionType, FilterType, PngEncoder};
    let f = fs::File::create(path).map_err(estr)?;
    let enc = PngEncoder::new_with_quality(
        std::io::BufWriter::new(f),
        CompressionType::Fast,
        FilterType::NoFilter,
    );
    img.write_with_encoder(enc).map_err(estr)
}

fn grab_all() -> Result<Vec<MonitorInfo>, String> {
    let dir = temp_dir();
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).map_err(estr)?;
    let monitors = xcap::Monitor::all().map_err(estr)?;
    let stamp = chrono::Local::now().format("%H%M%S%3f").to_string();
    let mut infos = Vec::new();
    for (i, m) in monitors.iter().enumerate() {
        let img = m.capture_image().map_err(estr)?;
        let path = dir.join(format!("screen-{i}-{stamp}.png"));
        save_png_fast(&img, &path)?;
        infos.push(MonitorInfo {
            index: i,
            x: m.x().map_err(estr)? as f64,
            y: m.y().map_err(estr)? as f64,
            width: m.width().map_err(estr)? as f64,
            height: m.height().map_err(estr)? as f64,
            scale_factor: m.scale_factor().map_err(estr)? as f64,
            image_path: path.to_string_lossy().into_owned(),
        });
    }
    if infos.is_empty() {
        return Err("未找到显示器".into());
    }
    Ok(infos)
}

#[tauri::command]
pub fn get_capture_session(state: tauri::State<CaptureSession>) -> SessionData {
    state.0.lock().unwrap().clone()
}

#[tauri::command]
pub fn copy_text(app: AppHandle, text: String) -> Result<(), String> {
    use tauri_plugin_clipboard_manager::ClipboardExt;
    app.clipboard().write_text(text).map_err(estr)
}

#[derive(Deserialize)]
pub struct RectF {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

pub fn session_monitor(app: &AppHandle, monitor_index: usize) -> Result<MonitorInfo, String> {
    let st = app.state::<CaptureSession>();
    let g = st.0.lock().unwrap();
    g.monitors
        .iter()
        .find(|m| m.index == monitor_index)
        .cloned()
        .ok_or_else(|| "截图会话不存在".into())
}

/// 取最终成品 PNG:前端传了合成图(base64)就用它,否则从冻结帧按物理像素裁剪
pub fn resolve_png(
    app: &AppHandle,
    monitor_index: usize,
    rect: &RectF,
    png_base64: Option<String>,
) -> Result<Vec<u8>, String> {
    use base64::Engine;
    match png_base64 {
        Some(b) if !b.is_empty() => base64::engine::general_purpose::STANDARD
            .decode(b)
            .map_err(estr),
        _ => {
            let info = session_monitor(app, monitor_index)?;
            crop_frozen(&info, rect)
        }
    }
}

/// 完成截图:action: "copy" | "save"
#[tauri::command]
pub fn finish_capture(
    app: AppHandle,
    monitor_index: usize,
    rect: RectF,
    action: String,
    png_base64: Option<String>,
) -> Result<String, String> {
    let bytes = resolve_png(&app, monitor_index, &rect, png_base64)?;
    let mut out = String::new();
    match action.as_str() {
        "copy" => copy_png_bytes(&app, &bytes)?,
        "save" => out = save_png_file(&app, &bytes)?,
        _ => return Err(format!("未知动作 {action}")),
    }
    crate::history::record(&app, &bytes);
    overlay::close_overlays(&app);
    Ok(out)
}

fn crop_frozen(info: &MonitorInfo, rect: &RectF) -> Result<Vec<u8>, String> {
    let img = image::open(&info.image_path).map_err(estr)?.to_rgba8();
    let sf = info.scale_factor;
    let iw = img.width() as f64;
    let ih = img.height() as f64;
    let px = (rect.x * sf).round().clamp(0.0, iw - 1.0);
    let py = (rect.y * sf).round().clamp(0.0, ih - 1.0);
    let pw = (rect.w * sf).round().clamp(1.0, iw - px);
    let ph = (rect.h * sf).round().clamp(1.0, ih - py);
    let cropped =
        image::imageops::crop_imm(&img, px as u32, py as u32, pw as u32, ph as u32).to_image();
    encode_png(&cropped)
}

fn encode_png(img: &image::RgbaImage) -> Result<Vec<u8>, String> {
    let mut buf = Vec::new();
    let enc = image::codecs::png::PngEncoder::new(&mut buf);
    img.write_with_encoder(enc).map_err(estr)?;
    Ok(buf)
}

pub fn copy_png_bytes(app: &AppHandle, png: &[u8]) -> Result<(), String> {
    use tauri_plugin_clipboard_manager::ClipboardExt;
    let img = tauri::image::Image::from_bytes(png).map_err(estr)?;
    app.clipboard().write_image(&img).map_err(estr)
}

fn save_png_file(app: &AppHandle, png: &[u8]) -> Result<String, String> {
    let dir = app.path().desktop_dir().map_err(estr)?;
    let name = format!(
        "妙截 {}.png",
        chrono::Local::now().format("%Y-%m-%d %H.%M.%S")
    );
    let p = dir.join(name);
    fs::write(&p, png).map_err(estr)?;
    Ok(p.to_string_lossy().into_owned())
}

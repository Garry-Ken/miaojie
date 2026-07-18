use std::fs;
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

use crate::capture::{self, RectF};
use crate::overlay;

fn pct(s: &str) -> String {
    let mut out = String::new();
    for b in s.as_bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' | b'/' => {
                out.push(*b as char)
            }
            _ => out.push_str(&format!("%{:02X}", b)),
        }
    }
    out
}

/// 钉住:成品 PNG 存盘,在选区原位开置顶贴图小窗
#[tauri::command]
pub fn pin_capture(
    app: AppHandle,
    monitor_index: usize,
    rect: RectF,
    png_base64: Option<String>,
) -> Result<(), String> {
    let bytes = capture::resolve_png(&app, monitor_index, &rect, png_base64)?;
    crate::history::record(&app, &bytes);
    let info = capture::session_monitor(&app, monitor_index)?;
    let gx = info.x + rect.x;
    let gy = info.y + rect.y;
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("pins");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let ts = chrono::Local::now().format("%Y%m%d%H%M%S%3f");
    let path = dir.join(format!("pin-{ts}.png"));
    fs::write(&path, &bytes).map_err(|e| e.to_string())?;

    let label = format!("pin-{ts}");
    let (w, h) = (rect.w.max(40.0), rect.h.max(30.0));
    let url = format!(
        "index.html?mode=pin&file={}&w={}&h={}",
        pct(&path.to_string_lossy()),
        w,
        h
    );
    let app2 = app.clone();
    let _ = app.run_on_main_thread(move || {
        let built = WebviewWindowBuilder::new(&app2, &label, WebviewUrl::App(url.into()))
            .decorations(false)
            .always_on_top(true)
            .skip_taskbar(true)
            .visible_on_all_workspaces(true)
            .resizable(false)
            .shadow(true)
            .accept_first_mouse(true)
            .position(gx, gy)
            .inner_size(w, h)
            .build();
        if let Err(e) = built {
            crate::capture::dlog(&format!("pin 窗创建失败: {e}"));
        }
    });
    overlay::close_overlays(&app);
    Ok(())
}

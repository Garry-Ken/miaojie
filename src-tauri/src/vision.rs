use std::fs;
use tauri::{AppHandle, Manager};

use crate::capture::{self, RectF};

/// 对选区跑 Vision OCR + 二维码识别,复制结果文本到剪贴板并返回。
/// 返回值首行若为 "QR\t<payload>" 表示识别到二维码。
#[tauri::command]
pub fn ocr_capture(
    app: AppHandle,
    monitor_index: usize,
    rect: RectF,
    png_base64: Option<String>,
) -> Result<String, String> {
    let bytes = capture::resolve_png(&app, monitor_index, &rect, png_base64)?;
    let tmp = std::env::temp_dir().join("miaojie").join("ocr-input.png");
    if let Some(p) = tmp.parent() {
        let _ = fs::create_dir_all(p);
    }
    fs::write(&tmp, &bytes).map_err(|e| e.to_string())?;

    // dev 模式 resource_dir 即 src-tauri;打包后为 .app/Contents/Resources
    let helper = app
        .path()
        .resource_dir()
        .map_err(|e| e.to_string())?
        .join("bin/mj-ocr");
    if !helper.exists() {
        return Err("OCR 组件缺失".into());
    }
    let out = std::process::Command::new(&helper)
        .arg(&tmp)
        .output()
        .map_err(|e| e.to_string())?;
    if !out.status.success() {
        return Err(format!(
            "识别失败:{}",
            String::from_utf8_lossy(&out.stderr).trim()
        ));
    }
    let text = String::from_utf8_lossy(&out.stdout).trim().to_string();
    if text.is_empty() {
        return Err("未识别到文字".into());
    }
    // 复制:二维码只复制 payload,文本复制全文
    let clip = if let Some(rest) = text.strip_prefix("QR\t") {
        rest.lines().next().unwrap_or(rest).to_string()
    } else {
        text.clone()
    };
    use tauri_plugin_clipboard_manager::ClipboardExt;
    app.clipboard().write_text(clip).map_err(|e| e.to_string())?;
    Ok(text)
}

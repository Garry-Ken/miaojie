use serde::Serialize;
use std::fs;
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

const MAX_ITEMS: usize = 20;

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct HistoryItem {
    pub path: String,
    /// 文件名里的时间戳(展示用)
    pub name: String,
}

fn dir(app: &AppHandle) -> Result<PathBuf, String> {
    let d = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("history");
    fs::create_dir_all(&d).map_err(|e| e.to_string())?;
    Ok(d)
}

/// 每次截图完成(复制/保存/贴图)都落一份到历史,超量删最旧
pub fn record(app: &AppHandle, png: &[u8]) {
    let Ok(d) = dir(app) else { return };
    let name = format!(
        "妙截 {}.png",
        chrono::Local::now().format("%Y-%m-%d %H.%M.%S%.3f")
    );
    let _ = fs::write(d.join(&name), png);
    // 清理:按文件名排序(时间戳格式天然有序),删最旧
    if let Ok(entries) = fs::read_dir(&d) {
        let mut files: Vec<PathBuf> = entries
            .flatten()
            .map(|e| e.path())
            .filter(|p| p.extension().map(|x| x == "png").unwrap_or(false))
            .collect();
        files.sort();
        while files.len() > MAX_ITEMS {
            let _ = fs::remove_file(files.remove(0));
        }
    }
}

#[tauri::command]
pub fn list_history(app: AppHandle) -> Result<Vec<HistoryItem>, String> {
    let d = dir(&app)?;
    let mut files: Vec<PathBuf> = fs::read_dir(&d)
        .map_err(|e| e.to_string())?
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.extension().map(|x| x == "png").unwrap_or(false))
        .collect();
    files.sort();
    files.reverse(); // 新的在前
    Ok(files
        .into_iter()
        .map(|p| HistoryItem {
            name: p
                .file_stem()
                .map(|s| s.to_string_lossy().into_owned())
                .unwrap_or_default(),
            path: p.to_string_lossy().into_owned(),
        })
        .collect())
}

#[tauri::command]
pub fn copy_history_item(app: AppHandle, path: String) -> Result<(), String> {
    // 只允许历史目录内的文件,防任意路径读取
    let d = dir(&app)?;
    let p = PathBuf::from(&path);
    if !p.starts_with(&d) {
        return Err("非法路径".into());
    }
    let bytes = fs::read(&p).map_err(|e| e.to_string())?;
    crate::capture::copy_png_bytes(&app, &bytes)
}

#[tauri::command]
pub fn reveal_history(app: AppHandle) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    let d = dir(&app)?;
    app.opener()
        .open_path(d.to_string_lossy(), None::<String>)
        .map_err(|e| e.to_string())
}

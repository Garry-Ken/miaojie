fn main() {
    // 编译 Vision OCR/二维码 helper(macOS)
    #[cfg(target_os = "macos")]
    {
        println!("cargo:rerun-if-changed=helper/mj-ocr.swift");
        let _ = std::fs::create_dir_all("bin");
        let src = std::path::Path::new("helper/mj-ocr.swift");
        let dst = std::path::Path::new("bin/mj-ocr");
        let need = !dst.exists()
            || (src.metadata().and_then(|s| s.modified()).ok()
                > dst.metadata().and_then(|d| d.modified()).ok());
        if need {
            let ok = std::process::Command::new("swiftc")
                .args(["-O", "helper/mj-ocr.swift", "-o", "bin/mj-ocr"])
                .status()
                .map(|s| s.success())
                .unwrap_or(false);
            if !ok {
                println!("cargo:warning=mj-ocr helper 编译失败,OCR 功能将不可用");
            }
        }
    }
    tauri_build::build()
}

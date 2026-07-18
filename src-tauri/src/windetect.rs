use serde::Serialize;

/// 屏幕上一个可吸附窗口的全局逻辑坐标(CG 坐标系,与 MonitorInfo 一致)。
/// 列表按 z 序从前到后。
#[derive(Serialize, Clone, Default, Debug)]
#[serde(rename_all = "camelCase")]
pub struct WinRect {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

#[cfg(target_os = "macos")]
pub fn list_windows() -> Vec<WinRect> {
    use core_foundation::array::CFArray;
    use core_foundation::base::{CFType, TCFType};
    use core_foundation::dictionary::CFDictionary;
    use core_foundation::number::CFNumber;
    use core_foundation::string::CFString;
    use core_graphics::window::{
        kCGNullWindowID, kCGWindowListExcludeDesktopElements, kCGWindowListOptionOnScreenOnly,
        CGWindowListCopyWindowInfo,
    };

    let my_pid = std::process::id() as i64;
    let mut out = Vec::new();
    unsafe {
        let raw = CGWindowListCopyWindowInfo(
            kCGWindowListOptionOnScreenOnly | kCGWindowListExcludeDesktopElements,
            kCGNullWindowID,
        );
        if raw.is_null() {
            return out;
        }
        let arr: CFArray<CFDictionary<CFString, CFType>> = CFArray::wrap_under_create_rule(raw);
        let get_num = |d: &CFDictionary<CFString, CFType>, key: &str| -> Option<f64> {
            d.find(CFString::new(key))
                .and_then(|v| v.downcast::<CFNumber>())
                .and_then(|n| n.to_f64())
        };
        for d in arr.iter() {
            let layer = get_num(&d, "kCGWindowLayer").unwrap_or(-1.0);
            if layer != 0.0 {
                continue; // 只要普通窗口层(排除菜单栏 / Dock / 悬浮)
            }
            let pid = get_num(&d, "kCGWindowOwnerPID").unwrap_or(-1.0) as i64;
            if pid == my_pid {
                continue;
            }
            let alpha = get_num(&d, "kCGWindowAlpha").unwrap_or(1.0);
            if alpha < 0.05 {
                continue;
            }
            let bounds = match d.find(CFString::new("kCGWindowBounds")) {
                Some(b) => b,
                None => continue,
            };
            let bd = match bounds.downcast::<CFDictionary>() {
                Some(x) => x,
                None => continue,
            };
            let Some(r) = core_graphics::geometry::CGRect::from_dict_representation(&bd) else {
                continue;
            };
            let (x, y, w, h) = (r.origin.x, r.origin.y, r.size.width, r.size.height);
            if w < 40.0 || h < 30.0 {
                continue;
            }
            out.push(WinRect { x, y, w, h });
        }
    }
    out
}

#[cfg(not(target_os = "macos"))]
pub fn list_windows() -> Vec<WinRect> {
    Vec::new()
}

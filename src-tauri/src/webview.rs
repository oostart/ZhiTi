use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

pub fn check_storage_path(app: &AppHandle, target: &Path) -> Result<(), String> {
    let root = std::env::var_os("WEBVIEW2_USER_DATA_FOLDER")
        .filter(|value| !value.is_empty())
        .map(PathBuf::from)
        .unwrap_or(app.path().app_local_data_dir().map_err(crate::error)?);
    if overlaps_profile(target, &root.join("EBWebView")) {
        return Err("该目录与 WebView2 浏览器配置重叠，请选择独立的题库目录".into());
    }
    Ok(())
}

fn overlaps_profile(target: &Path, profile: &Path) -> bool {
    // 允许同一应用目录下的「知题数据」与 EBWebView 并列。
    crate::paths::is_inside(target, profile)
        || crate::paths::is_inside(profile, target)
        || target.join("EBWebView").is_dir()
        || target.ancestors().any(|dir| {
            dir.file_name()
                .is_some_and(|name| name.eq_ignore_ascii_case("EBWebView"))
        })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_library_outside_browser_profile() {
        let temp = tempfile::tempdir().unwrap();
        let root = temp.path();
        let profile = root.join("EBWebView");
        let cache = profile.join("Default/Cache");
        std::fs::create_dir_all(&cache).unwrap();
        assert!(overlaps_profile(root, &profile));
        assert!(overlaps_profile(&cache, &profile));
        assert!(overlaps_profile(&profile, &profile));
        assert!(!overlaps_profile(&root.join("知题数据"), &profile));
    }
}

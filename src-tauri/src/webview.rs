use std::path::{Path, PathBuf};

pub fn check_storage_path(target: &Path) -> Result<(), String> {
    let active = std::env::var_os("WEBVIEW2_USER_DATA_FOLDER")
        .filter(|value| !value.is_empty())
        .map(PathBuf::from);
    if overlaps_profile(target, active.as_deref()) {
        return Err("该目录与 WebView2 浏览器配置重叠，请选择独立的题库目录".into());
    }
    Ok(())
}

fn overlaps_profile(target: &Path, active: Option<&Path>) -> bool {
    let target = target.canonicalize().unwrap_or_else(|_| target.to_owned());
    active.is_some_and(|root| {
        crate::paths::is_inside(&target, root) || crate::paths::is_inside(root, &target)
    }) || target.ancestors().any(|dir| dir.join("EBWebView").is_dir())
}

// 目录存在不代表当前用户能写入已有的浏览器配置。
fn writable(root: &Path) -> std::io::Result<()> {
    let profile = root.join("EBWebView").join("Default");
    std::fs::create_dir_all(&profile)?;
    for dir in [root, profile.parent().unwrap(), &profile] {
        tempfile::tempfile_in(dir)?;
    }
    Ok(())
}

fn select_dir(exe: Option<&Path>, home: Option<PathBuf>) -> Option<PathBuf> {
    exe.and_then(Path::parent)
        .map(|dir| dir.join("WebView2"))
        .filter(|dir| writable(dir).is_ok())
        .or_else(|| home.map(|dir| dir.join(".zhiti").join("WebView2")))
}

pub fn configure() {
    const KEY: &str = "WEBVIEW2_USER_DATA_FOLDER";
    if std::env::var_os(KEY).is_some_and(|v| !v.is_empty()) {
        return;
    }
    if let Some(dir) = select_dir(
        std::env::current_exe().ok().as_deref(),
        std::env::home_dir(),
    ) {
        std::env::set_var(KEY, dir);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_library_outside_browser_profile() {
        let temp = tempfile::tempdir().unwrap();
        let root = temp.path().join("WebView2");
        let cache = root.join("EBWebView/Default/Cache");
        std::fs::create_dir_all(&cache).unwrap();
        assert!(overlaps_profile(&root, Some(&root)));
        assert!(overlaps_profile(&cache, None));
        assert!(overlaps_profile(temp.path(), Some(&root)));
        assert!(!overlaps_profile(
            &temp.path().join("知题数据"),
            Some(&root)
        ));
    }

    #[test]
    fn prefers_exe_directory() {
        let app = tempfile::tempdir().unwrap();
        let exe = app.path().join("zhiti.exe");
        assert_eq!(
            select_dir(Some(&exe), None),
            Some(app.path().join("WebView2"))
        );
    }

    #[test]
    fn falls_back_when_profile_cannot_be_created() {
        let app = tempfile::tempdir().unwrap();
        let exe = app.path().join("zhiti.exe");
        std::fs::write(app.path().join("WebView2"), b"occupied").unwrap();
        let home = app.path().join("user");
        assert_eq!(
            select_dir(Some(&exe), Some(home.clone())),
            Some(home.join(".zhiti/WebView2"))
        );
    }
}

use crate::error;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

pub const DB_FILE: &str = "zhiti.db";
pub const MEDIA_DIR: &str = "media";
pub const SOURCE_DIR: &str = "files";
pub const BACKUP_DIR: &str = "backups";
pub const REPORT_FILE: &str = "migration-report.json";
pub const CONFIG_FILE: &str = "storage.json";

const DATA_DIR_NAME: &str = "知题数据";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageState {
    pub data_dir: String,
    pub default_dir: String,
    pub configured: bool,
    pub fresh: bool,
    pub exists: bool,
    pub schema_version: i64,
    pub needs_migration: bool,
    pub legacy_detected: bool,
}

#[derive(Debug, Default, Serialize, Deserialize)]
struct StorageConfig {
    #[serde(default)]
    data_dir: String,
}

pub fn config_path(app: &AppHandle) -> Result<PathBuf, String> {
    #[cfg(debug_assertions)]
    if dev_root().join(CONFIG_FILE).is_file() {
        return Ok(dev_root().join(CONFIG_FILE));
    }
    let primary = app
        .path()
        .app_config_dir()
        .map_err(error)?
        .join(CONFIG_FILE);
    if primary.try_exists().map_err(error)? {
        return Ok(primary);
    }
    let local = app
        .path()
        .app_local_data_dir()
        .map_err(error)?
        .join(CONFIG_FILE);
    if local.try_exists().map_err(error)? {
        return Ok(local);
    }
    Ok(primary)
}

pub fn checked_config(app: &AppHandle) -> Result<Option<PathBuf>, String> {
    let path = config_path(app)?;
    let text = match fs::read_to_string(&path) {
        Ok(text) => text,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(e) => return Err(format!("无法读取配置（{}）：{e}", path.display())),
    };
    let config: StorageConfig =
        serde_json::from_str(&text).map_err(|e| format!("配置损坏（{}）：{e}", path.display()))?;
    let value = config.data_dir.trim();
    if value.is_empty() {
        return Err(format!("配置缺少数据目录：{}", path.display()));
    }
    Ok(Some(PathBuf::from(value)))
}

pub fn configured_dir(app: &AppHandle) -> Option<PathBuf> {
    checked_config(app).ok().flatten()
}

#[cfg(debug_assertions)]
fn dev_root() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .unwrap()
        .join(".zhiti")
}

// 只允许新库自动回退。无法读取目录时不能假设里面没有数据。
pub fn is_fresh(dir: &Path) -> bool {
    let entries = match fs::read_dir(dir) {
        Ok(entries) => entries,
        Err(e) => return e.kind() == std::io::ErrorKind::NotFound,
    };
    for entry in entries {
        let Ok(entry) = entry else { return false };
        if !matches!(entry.file_name().to_str(), Some(MEDIA_DIR | SOURCE_DIR))
            || !fs::read_dir(entry.path()).is_ok_and(|mut entries| entries.next().is_none())
        {
            return false;
        }
    }
    true
}

pub fn check_writable(dir: &Path) -> Result<(), String> {
    ensure_layout(dir)?;
    for path in [dir.to_owned(), dir.join(MEDIA_DIR), dir.join(SOURCE_DIR)] {
        tempfile::NamedTempFile::new_in(&path)
            .map_err(|e| format!("无法写入（{}）：{e}", path.display()))?;
    }
    Ok(())
}

fn select_data_dir(primary: PathBuf, fallback: PathBuf) -> PathBuf {
    select_with_probe(primary, fallback, check_writable)
}

fn select_with_probe(
    primary: PathBuf,
    fallback: PathBuf,
    probe: impl FnOnce(&Path) -> Result<(), String>,
) -> PathBuf {
    if !is_fresh(&primary) {
        return primary;
    }
    if fallback.join(DB_FILE).is_file() || has_legacy_data(&fallback) || probe(&primary).is_err() {
        return fallback;
    }
    primary
}

pub fn default_data_dir(app: &AppHandle) -> PathBuf {
    app.path()
        .home_dir()
        .or_else(|_| app.path().app_data_dir())
        .map(|dir| dir.join(DATA_DIR_NAME))
        .unwrap_or_else(|_| PathBuf::from(DATA_DIR_NAME))
}

/// 数据目录缓存：避免每个命令都从磁盘重读 storage.json；write_config 时失效
static DIR_CACHE: Mutex<Option<PathBuf>> = Mutex::new(None);

pub fn invalidate_dir_cache() {
    if let Ok(mut cache) = DIR_CACHE.lock() {
        *cache = None;
    }
}

pub fn resolve_dir(app: &AppHandle) -> PathBuf {
    if let Ok(cache) = DIR_CACHE.lock() {
        if let Some(dir) = cache.as_ref() {
            return dir.clone();
        }
    }
    let dir = resolve_dir_uncached(app);
    if let Ok(mut cache) = DIR_CACHE.lock() {
        *cache = Some(dir.clone());
    }
    dir
}

fn resolve_dir_uncached(app: &AppHandle) -> PathBuf {
    if let Some(dir) = configured_dir(app) {
        return dir;
    }
    let primary = default_data_dir(app);
    #[cfg(debug_assertions)]
    let fallback = dev_root().join(DATA_DIR_NAME);
    #[cfg(not(debug_assertions))]
    let fallback = match app.path().app_local_data_dir() {
        Ok(dir) => dir.join(DATA_DIR_NAME),
        Err(_) => return primary,
    };
    select_data_dir(primary, fallback)
}

pub fn ensure_layout(dir: &Path) -> Result<(), String> {
    for path in [dir.to_owned(), dir.join(MEDIA_DIR), dir.join(SOURCE_DIR)] {
        fs::create_dir_all(&path)
            .map_err(|e| format!("创建数据目录失败（{}）：{e}", path.display()))?;
    }
    Ok(())
}

pub fn write_config(app: &AppHandle, dir: &Path) -> Result<(), String> {
    let config = StorageConfig {
        data_dir: dir.to_string_lossy().to_string(),
    };
    let text = serde_json::to_string_pretty(&config).map_err(error)?;
    let path = config_path(app)?;
    #[cfg(debug_assertions)]
    let path = if dir == dev_root().join(DATA_DIR_NAME) {
        dev_root().join(CONFIG_FILE)
    } else {
        path
    };
    let save = |path: &Path| -> Result<(), String> {
        fs::create_dir_all(path.parent().unwrap()).map_err(error)?;
        write_text_atomic(path, &text)
    };
    if let Err(e) = save(&path) {
        if path.try_exists().map_err(error)? {
            return Err(format!("无法更新配置（{}）：{e}", path.display()));
        }
        let local = app
            .path()
            .app_local_data_dir()
            .map_err(error)?
            .join(CONFIG_FILE);
        save(&local).map_err(|other| format!("无法保存目录配置：{e}；{other}"))?;
    }
    invalidate_dir_cache();
    Ok(())
}

pub fn write_text_atomic(path: &Path, text: &str) -> Result<(), String> {
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, text).map_err(|e| format!("写入文件失败：{e}"))?;
    fs::rename(&tmp, path).map_err(|e| format!("替换文件失败：{e}"))
}

pub fn has_legacy_data(dir: &Path) -> bool {
    ["papers", "questions", "knowledge", "settings"]
        .iter()
        .any(|name| {
            fs::read_dir(dir.join(name))
                .map(|entries| {
                    entries.filter_map(|entry| entry.ok()).any(|entry| {
                        entry.path().extension().and_then(|ext| ext.to_str()) == Some("json")
                    })
                })
                .unwrap_or(false)
        })
}

pub fn state_of(app: &AppHandle) -> StorageState {
    let default_dir = default_data_dir(app);
    let configured = configured_dir(app);
    let data_dir = resolve_dir(app);
    let db_exists = data_dir.join(DB_FILE).is_file();
    StorageState {
        data_dir: data_dir.to_string_lossy().to_string(),
        default_dir: default_dir.to_string_lossy().to_string(),
        configured: configured.is_some(),
        fresh: configured.is_none() && is_fresh(&data_dir),
        exists: data_dir.is_dir(),
        schema_version: if db_exists { 1 } else { 0 },
        needs_migration: !db_exists,
        legacy_detected: has_legacy_data(&data_dir),
    }
}

pub fn copy_file(src: &Path, dst: &Path) -> Result<(), String> {
    if let Some(parent) = dst.parent() {
        fs::create_dir_all(parent).map_err(error)?;
    }
    fs::copy(src, dst).map_err(error)?;
    Ok(())
}

pub fn copy_dir_all(src: &Path, dst: &Path) -> Result<(), String> {
    if !src.is_dir() {
        return Ok(());
    }
    fs::create_dir_all(dst).map_err(error)?;
    for entry in fs::read_dir(src).map_err(error)? {
        let entry = entry.map_err(error)?;
        let target = dst.join(entry.file_name());
        if entry.file_type().map_err(error)?.is_dir() {
            copy_dir_all(&entry.path(), &target)?;
        } else {
            fs::copy(entry.path(), target).map_err(error)?;
        }
    }
    Ok(())
}

/// 切换数据目录时复制的内容：数据库、图片、原始试卷与迁移报告。
/// 旧版 JSON 备份目录不复制，避免把历史备份再翻一倍。
pub fn copy_data(src: &Path, dst: &Path) -> Result<(), String> {
    ensure_layout(dst)?;
    let db = src.join(DB_FILE);
    if db.is_file() {
        copy_file(&db, &dst.join(DB_FILE))?;
    }
    for child in [MEDIA_DIR, SOURCE_DIR] {
        copy_dir_all(&src.join(child), &dst.join(child))?;
    }
    let report = src.join(REPORT_FILE);
    if report.is_file() {
        copy_file(&report, &dst.join(REPORT_FILE))?;
    }
    Ok(())
}

pub fn dir_size(dir: &Path) -> u64 {
    let Ok(entries) = fs::read_dir(dir) else {
        return 0;
    };
    let mut total = 0;
    for entry in entries.filter_map(|entry| entry.ok()) {
        let path = entry.path();
        if entry.file_type().map(|kind| kind.is_dir()).unwrap_or(false) {
            total += dir_size(&path);
        } else {
            total += entry.metadata().map(|meta| meta.len()).unwrap_or(0);
        }
    }
    total
}

pub fn file_size(path: &Path) -> u64 {
    path.metadata().map(|meta| meta.len()).unwrap_or(0)
}

/// 判断 target 是否位于 base 目录内部（用于拒绝把导出文件写进数据目录）。
pub fn is_inside(target: &Path, base: &Path) -> bool {
    let normalize = |path: &Path| -> PathBuf {
        path.canonicalize().unwrap_or_else(|_| {
            if let Some(parent) = path.parent() {
                parent
                    .canonicalize()
                    .map(|parent| parent.join(path.file_name().unwrap_or_default()))
                    .unwrap_or_else(|_| path.to_path_buf())
            } else {
                path.to_path_buf()
            }
        })
    };
    normalize(target).starts_with(normalize(base))
}

pub fn timestamp() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|duration| duration.as_secs())
        .unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_legacy_json_directory() {
        let temp = tempfile::tempdir().unwrap();
        assert!(!has_legacy_data(temp.path()));
        fs::create_dir_all(temp.path().join("questions")).unwrap();
        fs::write(temp.path().join("questions/1.json"), "{}").unwrap();
        assert!(has_legacy_data(temp.path()));
    }

    #[test]
    fn denied_write_only_redirects_empty_libraries() {
        let temp = tempfile::tempdir().unwrap();
        let primary = temp.path().join("primary");
        let fallback = temp.path().join("local");
        let select = || {
            select_with_probe(
                primary.clone(),
                fallback.clone(),
                |_| Err("拒绝访问".into()),
            )
        };
        assert_eq!(select(), fallback);
        ensure_layout(&primary).unwrap();
        assert_eq!(select(), fallback);
        fs::write(primary.join(MEDIA_DIR).join("image.png"), b"image").unwrap();
        assert_eq!(select(), primary);
        fs::write(primary.join(DB_FILE), b"existing").unwrap();
        assert_eq!(select(), primary);
    }

    #[test]
    fn fresh_install_uses_writable_primary_or_fallback() {
        let temp = tempfile::tempdir().unwrap();
        let primary = temp.path().join("home");
        let fallback = temp.path().join("local");
        assert_eq!(select_data_dir(primary.clone(), fallback.clone()), primary);
        assert!(is_fresh(&primary));
        fs::write(primary.join(DB_FILE), b"existing").unwrap();
        assert!(!is_fresh(&primary));
        let blocked = temp.path().join("blocked");
        fs::write(&blocked, b"file").unwrap();
        assert!(check_writable(&blocked.join("data")).is_err());
    }

    #[test]
    fn fallback_preserves_existing_data() {
        let temp = tempfile::tempdir().unwrap();
        let primary = temp.path().join("home");
        let fallback = temp.path().join("dev");
        let select = || select_data_dir(primary.clone(), fallback.clone());
        fs::create_dir_all(&fallback).unwrap();
        fs::write(fallback.join(DB_FILE), b"db").unwrap();
        assert_eq!(select(), fallback);
        fs::create_dir_all(primary.join("papers")).unwrap();
        assert_eq!(select(), primary);
    }

    #[test]
    fn copies_database_media_and_sources_only() {
        let temp = tempfile::tempdir().unwrap();
        let src = temp.path().join("src");
        let dst = temp.path().join("dst");
        fs::create_dir_all(src.join("media")).unwrap();
        fs::create_dir_all(src.join("files")).unwrap();
        fs::create_dir_all(src.join("backups/legacy-json-1")).unwrap();
        fs::write(src.join("zhiti.db"), b"db").unwrap();
        fs::write(src.join("media/a.jpg"), b"image").unwrap();
        fs::write(src.join("files/1.pdf"), b"pdf").unwrap();
        fs::write(src.join("backups/legacy-json-1/1.json"), b"legacy").unwrap();

        copy_data(&src, &dst).unwrap();

        assert_eq!(fs::read(dst.join("zhiti.db")).unwrap(), b"db");
        assert_eq!(fs::read(dst.join("media/a.jpg")).unwrap(), b"image");
        assert_eq!(fs::read(dst.join("files/1.pdf")).unwrap(), b"pdf");
        assert!(!dst.join("backups").exists());
    }

    #[test]
    fn detects_paths_inside_data_directory() {
        let temp = tempfile::tempdir().unwrap();
        let data = temp.path().join("data");
        fs::create_dir_all(&data).unwrap();
        let target = data.join("export.pdf");
        fs::write(&target, b"x").unwrap();
        assert!(is_inside(&target, &data));
        let outside = temp.path().join("export.pdf");
        fs::write(&outside, b"x").unwrap();
        assert!(!is_inside(&outside, &data));
    }
}

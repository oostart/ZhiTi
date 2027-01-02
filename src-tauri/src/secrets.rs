use keyring::Entry;

const ACCOUNT: &str = "ai-api-key";

fn entry(app: &tauri::AppHandle) -> Result<Entry, String> {
    Entry::new(&app.config().identifier, ACCOUNT)
        .map_err(|error| format!("无法访问本机安全存储：{error}"))
}

#[tauri::command(async)]
pub fn secret_ai_key_get(app: tauri::AppHandle) -> Result<Option<String>, String> {
    match entry(&app)?.get_password() {
        Ok(value) => Ok(Some(value)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(error) => Err(format!("读取已保存的密钥失败：{error}")),
    }
}

#[tauri::command(async)]
pub fn secret_ai_key_set(app: tauri::AppHandle, value: String) -> Result<(), String> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        return Err("API 密钥不能为空".to_string());
    }
    entry(&app)?
        .set_password(trimmed)
        .map_err(|error| format!("保存密钥失败：{error}"))
}

#[tauri::command(async)]
pub fn secret_ai_key_delete(app: tauri::AppHandle) -> Result<(), String> {
    match entry(&app)?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(error) => Err(format!("删除已保存的密钥失败：{error}")),
    }
}

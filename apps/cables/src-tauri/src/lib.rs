mod api_types;
mod outbox;
mod server;
mod uploader;
#[cfg(test)]
mod testserver;

use base64::{Engine, engine::general_purpose::STANDARD};
use outbox::{Item, Outbox};
use server::Server;
use tauri::{Manager, State};
use uploader::FlushReport;

#[derive(serde::Serialize)]
struct AppInfo {
    data_dir: String,
    outbox_count: usize,
}

/// Decodes the base64 photo the UI sends. On Android, Tauri cannot use its raw-body IPC
/// channel (the WebView cannot read request bodies), so binary data travels as base64 in JSON.
fn decode_photo(data_base64: &str) -> Result<Vec<u8>, String> {
    STANDARD
        .decode(data_base64.trim())
        .map_err(|e| format!("bad photo data: {e}"))
}

#[tauri::command]
fn app_info(app: tauri::AppHandle, outbox: State<'_, Outbox>) -> Result<AppInfo, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let count = outbox.list().map_err(|e| e.to_string())?.len();
    Ok(AppInfo { data_dir: dir.display().to_string(), outbox_count: count })
}

/// Stores a photo durably in the outbox. The photo arrives as base64 text.
#[tauri::command]
fn save_photo(
    name: String,
    content_type: String,
    data_base64: String,
    outbox: State<'_, Outbox>,
) -> Result<Item, String> {
    let bytes = decode_photo(&data_base64)?;
    outbox.add(&bytes, &name, &content_type).map_err(|e| e.to_string())
}

#[tauri::command]
fn list_outbox(outbox: State<'_, Outbox>) -> Result<Vec<Item>, String> {
    outbox.list().map_err(|e| e.to_string())
}

/// Uploads queued photos. With no arguments it uses the paired server; explicit values
/// are for development against a stub.
#[tauri::command]
async fn flush_outbox(
    base_url: Option<String>,
    token: Option<String>,
    outbox: State<'_, Outbox>,
    server: State<'_, Server>,
) -> Result<FlushReport, String> {
    let (base, token) = match (base_url, token) {
        (Some(b), Some(t)) => (b, t),
        _ => server.credentials().ok_or("not paired")?,
    };
    uploader::flush(&outbox, &base, &token).await
}

#[tauri::command]
async fn pair(
    base_url: String,
    code: String,
    name: String,
    server: State<'_, Server>,
) -> Result<server::Status, String> {
    server.pair(&base_url, &code, &name).await
}

#[tauri::command]
fn server_status(server: State<'_, Server>) -> server::Status {
    server.status()
}

#[tauri::command]
fn unpair(server: State<'_, Server>) -> Result<(), String> {
    server.unpair().map_err(|e| e.to_string())
}

#[tauri::command]
async fn fetch_photo(item_id: String, server: State<'_, Server>) -> Result<server::Photo, String> {
    server.photo(&item_id).await
}

#[tauri::command]
async fn server_call(
    method: String,
    path: String,
    body: Option<serde_json::Value>,
    server: State<'_, Server>,
) -> Result<serde_json::Value, String> {
    server.call(&method, &path, body).await
}

/// Adds another photo to an item. Photos travel as base64 text on Android (see decode_photo).
#[tauri::command]
async fn add_item_photo(
    item_id: String,
    idempotency_key: String,
    content_type: String,
    data_base64: String,
    server: State<'_, Server>,
) -> Result<serde_json::Value, String> {
    let bytes = decode_photo(&data_base64)?;
    server.add_photo(&item_id, &idempotency_key, &content_type, bytes).await
}

#[tauri::command]
async fn fetch_extra_photo(item_id: String, photo_id: String, server: State<'_, Server>) -> Result<server::Photo, String> {
    server.photo_at(&item_id, Some(&photo_id)).await
}

#[tauri::command]
async fn fetch_items(server: State<'_, Server>) -> Result<serde_json::Value, String> {
    server.items().await
}

#[cfg(test)]
mod tests {
    use super::decode_photo;

    #[test]
    fn decodes_photo_data() {
        assert_eq!(decode_photo("aGVsbG8=").unwrap(), b"hello");
        assert_eq!(decode_photo("  aGVsbG8=\n").unwrap(), b"hello");
    }

    #[test]
    fn rejects_bad_photo_data() {
        assert!(decode_photo("not base64 !!").is_err());
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            let dir = app.path().app_data_dir()?.join("outbox");
            let outbox = Outbox::open(&dir)?;
            app.manage(outbox);
            app.manage(Server::open(&app.path().app_data_dir()?)?);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            app_info,
            save_photo,
            list_outbox,
            flush_outbox,
            pair,
            server_status,
            unpair,
            fetch_items,
            fetch_photo,
            server_call,
            add_item_photo,
            fetch_extra_photo
        ])
        .run(tauri::generate_context!())
        .expect("error while building tauri application");
}

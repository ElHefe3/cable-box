//! Uploads outbox items to the server, one at a time.
//!
//! Each upload carries the item id as an `Idempotency-Key`, so retrying after a lost
//! response cannot create a second copy on the server. An item is marked uploaded only
//! when the server confirms and echoes back the same SHA-256 of the bytes it stored.

use crate::outbox::{Item, Outbox};
use serde::{Deserialize, Serialize};
use std::time::Duration;

#[derive(Debug, Serialize, PartialEq, Eq)]
pub struct FlushReport {
    pub uploaded: u32,
    pub failed: u32,
    pub remaining: u32,
}

#[derive(Deserialize)]
struct UploadResponse {
    id: String,
    sha256: String,
}

pub async fn flush(outbox: &Outbox, base_url: &str, token: &str) -> Result<FlushReport, String> {
    let base = base_url.trim().trim_end_matches('/');
    if !(base.starts_with("http://") || base.starts_with("https://")) {
        return Err("server URL must start with http:// or https://".into());
    }
    let url = format!("{base}/uploads");
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(30))
        .build()
        .map_err(|e| e.to_string())?;

    let mut uploaded = 0;
    let mut failed = 0;
    for item in outbox.pending().map_err(|e| e.to_string())? {
        match upload_one(&client, &url, token, outbox, &item).await {
            Ok(server_id) => {
                outbox.mark_uploaded(&item.id, &server_id).map_err(|e| e.to_string())?;
                uploaded += 1;
            }
            Err(err) => {
                outbox.mark_failed(&item.id, &err).map_err(|e| e.to_string())?;
                failed += 1;
            }
        }
    }
    let remaining = outbox.pending().map_err(|e| e.to_string())?.len() as u32;
    Ok(FlushReport { uploaded, failed, remaining })
}

async fn upload_one(
    client: &reqwest::Client,
    url: &str,
    token: &str,
    outbox: &Outbox,
    item: &Item,
) -> Result<String, String> {
    let bytes = outbox.read_bytes(&item.id).map_err(|e| format!("cannot read photo: {e}"))?;
    let resp = client
        .post(url)
        .bearer_auth(token)
        .header("Idempotency-Key", &item.id)
        .header("X-Content-SHA256", &item.sha256)
        .header("Content-Type", &item.content_type)
        .body(bytes)
        .send()
        .await
        .map_err(|e| format!("request failed: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("server returned {}", resp.status()));
    }
    let body: UploadResponse = resp.json().await.map_err(|e| format!("bad response: {e}"))?;
    if body.sha256 != item.sha256 {
        return Err("server stored different bytes (hash mismatch)".into());
    }
    Ok(body.id)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashMap;
    use std::io::{Read, Write};
    use std::net::TcpListener;
    use std::thread;

    /// Tiny one-shot HTTP server: answers every request using `reply`, which gets the headers.
    fn spawn_server(reply: fn(&HashMap<String, String>) -> (u16, String)) -> (String, thread::JoinHandle<()>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        let handle = thread::spawn(move || {
            // Serve exactly the connections the test makes, then stop.
            listener.set_nonblocking(false).unwrap();
            for stream in listener.incoming().take(1) {
                let mut stream = stream.unwrap();
                let mut buf = Vec::new();
                let mut chunk = [0u8; 4096];
                let (headers, body_start) = loop {
                    let n = stream.read(&mut chunk).unwrap();
                    buf.extend_from_slice(&chunk[..n]);
                    if let Some(pos) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
                        let text = String::from_utf8_lossy(&buf[..pos]).to_string();
                        break (text, pos + 4);
                    }
                    assert!(n > 0, "connection closed before headers");
                };
                let mut map = HashMap::new();
                for line in headers.lines().skip(1) {
                    if let Some((k, v)) = line.split_once(':') {
                        map.insert(k.trim().to_lowercase(), v.trim().to_string());
                    }
                }
                let len: usize = map.get("content-length").and_then(|v| v.parse().ok()).unwrap_or(0);
                while buf.len() < body_start + len {
                    let n = stream.read(&mut chunk).unwrap();
                    buf.extend_from_slice(&chunk[..n]);
                }
                let (status, body) = reply(&map);
                let resp = format!(
                    "HTTP/1.1 {status} X\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                    body.len()
                );
                stream.write_all(resp.as_bytes()).unwrap();
            }
        });
        (format!("http://{addr}"), handle)
    }

    fn temp_dir() -> std::path::PathBuf {
        std::env::temp_dir().join(format!("cables-upload-test-{}", uuid::Uuid::new_v4()))
    }

    #[tokio::test]
    async fn successful_upload_marks_item_uploaded() {
        let dir = temp_dir();
        let outbox = Outbox::open(&dir).unwrap();
        let item = outbox.add(b"photo bytes", "p.jpg", "image/jpeg").unwrap();
        let (url, server) = spawn_server(|h| {
            assert_eq!(h.get("authorization").map(String::as_str), Some("Bearer tok"));
            let key = h.get("idempotency-key").cloned().unwrap();
            let sha = h.get("x-content-sha256").cloned().unwrap();
            (200, format!(r#"{{"id":"srv-{key}","sha256":"{sha}"}}"#))
        });
        let report = flush(&outbox, &url, "tok").await.unwrap();
        server.join().unwrap();
        assert_eq!(report, FlushReport { uploaded: 1, failed: 0, remaining: 0 });
        assert_eq!(outbox.get(&item.id).unwrap().server_id, Some(format!("srv-{}", item.id)));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn hash_mismatch_is_a_failure_and_keeps_the_photo() {
        let dir = temp_dir();
        let outbox = Outbox::open(&dir).unwrap();
        let item = outbox.add(b"photo bytes", "p.jpg", "image/jpeg").unwrap();
        let (url, server) = spawn_server(|_| (200, r#"{"id":"x","sha256":"deadbeef"}"#.to_string()));
        let report = flush(&outbox, &url, "tok").await.unwrap();
        server.join().unwrap();
        assert_eq!(report, FlushReport { uploaded: 0, failed: 1, remaining: 1 });
        assert_eq!(outbox.read_bytes(&item.id).unwrap(), b"photo bytes");
        assert!(outbox.get(&item.id).unwrap().last_error.unwrap().contains("hash mismatch"));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn server_error_keeps_item_for_retry() {
        let dir = temp_dir();
        let outbox = Outbox::open(&dir).unwrap();
        outbox.add(b"photo bytes", "p.jpg", "image/jpeg").unwrap();
        let (url, server) = spawn_server(|_| (503, "{}".to_string()));
        let report = flush(&outbox, &url, "tok").await.unwrap();
        server.join().unwrap();
        assert_eq!(report, FlushReport { uploaded: 0, failed: 1, remaining: 1 });
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn unreachable_server_loses_nothing() {
        let dir = temp_dir();
        let outbox = Outbox::open(&dir).unwrap();
        let item = outbox.add(b"photo bytes", "p.jpg", "image/jpeg").unwrap();
        // Bind then drop to get a port nothing is listening on.
        let port = TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap().port();
        let report = flush(&outbox, &format!("http://127.0.0.1:{port}"), "tok").await.unwrap();
        assert_eq!(report, FlushReport { uploaded: 0, failed: 1, remaining: 1 });
        assert_eq!(outbox.read_bytes(&item.id).unwrap(), b"photo bytes");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn rejects_a_bad_server_url() {
        let dir = temp_dir();
        let outbox = Outbox::open(&dir).unwrap();
        assert!(flush(&outbox, "ftp://nope", "t").await.is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }
}

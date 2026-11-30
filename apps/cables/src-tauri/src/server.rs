//! The paired server: where it is and the token this phone was given.

use base64::{Engine, engine::general_purpose::STANDARD};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::time::Duration;

#[derive(Serialize, Deserialize)]
struct Saved {
    base_url: String,
    token: String,
}

/// What the UI may know. The token never leaves the Rust core.
#[derive(Serialize, Debug, PartialEq, Eq)]
pub struct Status {
    pub paired: bool,
    pub base_url: Option<String>,
}

#[derive(Serialize, Debug)]
pub struct Photo {
    pub content_type: String,
    pub data_base64: String,
}

pub struct Server {
    path: PathBuf,
}

#[derive(Deserialize)]
struct Redeemed {
    token: String,
}

fn normalise(base_url: &str) -> Result<String, String> {
    let base = base_url.trim().trim_end_matches('/');
    if base.starts_with("http://") || base.starts_with("https://") {
        Ok(base.to_string())
    } else {
        Err("server URL must start with http:// or https://".into())
    }
}

/// Exact routes the UI may use: items and boxes, with UUID ids.
fn allowed(method: &str, path: &str) -> bool {
    // A query string is allowed only on the two list calls, and only plain text of bounded length.
    let (path, query) = match path.split_once('?') {
        Some((p, q)) => (p, Some(q)),
        None => (path, None),
    };
    if let Some(q) = query {
        let plain = q.len() <= 300 && !q.chars().any(|c| c.is_control() || c == '#' || c == ' ');
        if !plain || !matches!(path, "/items" | "/boxes") || method != "GET" {
            return false;
        }
    }
    let parts: Vec<&str> = path.trim_start_matches('/').split('/').collect();
    if !path.starts_with('/') {
        return false;
    }
    let id_ok = |id: &str| uuid::Uuid::parse_str(id).is_ok();
    match (method, parts.as_slice()) {
        ("GET", ["boxes"]) | ("POST", ["boxes"]) => true,
        ("GET", ["items"]) | ("POST", ["items"]) => true,
        ("GET", ["boxes", id]) | ("PATCH", ["boxes", id]) | ("DELETE", ["boxes", id]) => id_ok(id),
        ("PATCH", ["items", id]) | ("DELETE", ["items", id]) => id_ok(id),
        ("POST", ["items", id, "retry"]) | ("POST", ["items", id, "resubmit"]) | ("POST", ["items", id, "identify"]) => id_ok(id),
        ("GET", ["capabilities"]) | ("PATCH", ["settings"]) => true,
        _ => false,
    }
}

fn client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder().timeout(Duration::from_secs(30)).build().map_err(|e| e.to_string())
}

impl Server {
    pub fn open(dir: &Path) -> std::io::Result<Server> {
        std::fs::create_dir_all(dir)?;
        Ok(Server { path: dir.join("server.json") })
    }

    fn load(&self) -> Option<Saved> {
        serde_json::from_slice(&std::fs::read(&self.path).ok()?).ok()
    }

    pub fn status(&self) -> Status {
        match self.load() {
            Some(saved) => Status { paired: true, base_url: Some(saved.base_url) },
            None => Status { paired: false, base_url: None },
        }
    }

    /// (base URL, token) for the Rust core only.
    pub fn credentials(&self) -> Option<(String, String)> {
        self.load().map(|s| (s.base_url, s.token))
    }

    pub fn unpair(&self) -> std::io::Result<()> {
        match std::fs::remove_file(&self.path) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e),
            _ => Ok(()),
        }
    }

    fn save(&self, saved: &Saved) -> std::io::Result<()> {
        let tmp = self.path.with_extension("json.tmp");
        std::fs::write(&tmp, serde_json::to_vec(saved)?)?;
        std::fs::rename(&tmp, &self.path)
    }

    /// Exchanges the one-time code for a device token and remembers it.
    pub async fn pair(&self, base_url: &str, code: &str, name: &str) -> Result<Status, String> {
        let base = normalise(base_url)?;
        let resp = client()?
            .post(format!("{base}/pairing/redeem"))
            .json(&serde_json::json!({ "code": code.trim(), "name": name }))
            .send()
            .await
            .map_err(|e| format!("cannot reach the server: {e}"))?;
        match resp.status().as_u16() {
            201 => {}
            401 => return Err("That code is invalid or has expired. Create a new one on the server.".into()),
            429 => return Err("Too many attempts. Wait a minute and try again.".into()),
            other => return Err(format!("server returned {other}")),
        }
        let redeemed: Redeemed = resp.json().await.map_err(|e| format!("bad response: {e}"))?;
        self.save(&Saved { base_url: base, token: redeemed.token }).map_err(|e| e.to_string())?;
        Ok(self.status())
    }

    /// One item photo, base64 encoded for the UI (Android cannot pass raw bytes over IPC).
    pub async fn photo(&self, item_id: &str) -> Result<Photo, String> {
        self.photo_at(item_id, None).await
    }

    /// The main photo (`None`) or one extra photo (`Some(photo_id)`) of an item.
    pub async fn photo_at(&self, item_id: &str, photo_id: Option<&str>) -> Result<Photo, String> {
        uuid::Uuid::parse_str(item_id).map_err(|_| "invalid item id".to_string())?;
        let path = match photo_id {
            None => format!("/items/{item_id}/photo"),
            Some(photo) => {
                uuid::Uuid::parse_str(photo).map_err(|_| "invalid photo id".to_string())?;
                format!("/items/{item_id}/photos/{photo}")
            }
        };
        let (base, token) = self.credentials().ok_or("not paired")?;
        let resp = client()?
            .get(format!("{base}{path}"))
            .bearer_auth(token)
            .send()
            .await
            .map_err(|e| format!("cannot reach the server: {e}"))?;
        if !resp.status().is_success() {
            return Err(format!("server returned {}", resp.status()));
        }
        let content_type = resp
            .headers()
            .get(reqwest::header::CONTENT_TYPE)
            .and_then(|v| v.to_str().ok())
            .unwrap_or("application/octet-stream")
            .to_string();
        let bytes = resp.bytes().await.map_err(|e| format!("bad response: {e}"))?;
        Ok(Photo { content_type, data_base64: STANDARD.encode(bytes) })
    }

    /// Uploads one more photo of an item. The caller supplies the idempotency key, so retrying the same
    /// photo after a lost reply cannot create a second copy on the server.
    pub async fn add_photo(&self, item_id: &str, idempotency_key: &str, content_type: &str, bytes: Vec<u8>) -> Result<serde_json::Value, String> {
        uuid::Uuid::parse_str(item_id).map_err(|_| "invalid item id".to_string())?;
        if idempotency_key.is_empty() || idempotency_key.len() > 100 || !idempotency_key.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') {
            return Err("invalid idempotency key".into());
        }
        if !content_type.starts_with("image/") {
            return Err("only images can be added".into());
        }
        let (base, token) = self.credentials().ok_or("not paired")?;
        let sha = {
            use sha2::{Digest, Sha256};
            crate::outbox::hex(&Sha256::digest(&bytes))
        };
        let resp = client()?
            .post(format!("{base}/items/{item_id}/photos"))
            .bearer_auth(token)
            .header("Idempotency-Key", idempotency_key)
            .header("X-Content-SHA256", &sha)
            .header(reqwest::header::CONTENT_TYPE, content_type)
            .body(bytes)
            .send()
            .await
            .map_err(|e| format!("cannot reach the server: {e}"))?;
        let status = resp.status();
        if status.as_u16() == 401 {
            return Err("This phone is no longer paired. Pair it again.".into());
        }
        let value: serde_json::Value = resp.json().await.map_err(|e| format!("bad response: {e}"))?;
        if !status.is_success() {
            let message = value["error"]["message"].as_str().unwrap_or("request failed");
            return Err(format!("{message} ({status})"));
        }
        if value["sha256"].as_str() != Some(sha.as_str()) {
            return Err("server stored different bytes (hash mismatch)".into());
        }
        Ok(value)
    }

    /// A JSON call to one of the phone's own endpoints (items and boxes). Anything else is refused,
    /// so the UI cannot use the device token against agent or pairing routes.
    pub async fn call(&self, method: &str, path: &str, body: Option<serde_json::Value>) -> Result<serde_json::Value, String> {
        if !allowed(method, path) {
            return Err(format!("{method} {path} is not allowed"));
        }
        let (base, token) = self.credentials().ok_or("not paired")?;
        let method = reqwest::Method::from_bytes(method.as_bytes()).map_err(|e| e.to_string())?;
        let mut request = client()?.request(method, format!("{base}{path}")).bearer_auth(token);
        if let Some(body) = body {
            request = request.json(&body);
        }
        let resp = request.send().await.map_err(|e| format!("cannot reach the server: {e}"))?;
        let status = resp.status();
        if status.as_u16() == 401 {
            return Err("This phone is no longer paired. Pair it again.".into());
        }
        if status.as_u16() == 204 {
            return Ok(serde_json::Value::Null);
        }
        let value: serde_json::Value = resp.json().await.map_err(|e| format!("bad response: {e}"))?;
        if !status.is_success() {
            let message = value["error"]["message"].as_str().unwrap_or("request failed");
            return Err(format!("{message} ({status})"));
        }
        Ok(value)
    }

    /// The server's item list, as the server sent it.
    pub async fn items(&self) -> Result<serde_json::Value, String> {
        let (base, token) = self.credentials().ok_or("not paired")?;
        let resp = client()?
            .get(format!("{base}/items"))
            .bearer_auth(token)
            .send()
            .await
            .map_err(|e| format!("cannot reach the server: {e}"))?;
        if resp.status().as_u16() == 401 {
            return Err("This phone is no longer paired. Pair it again.".into());
        }
        if !resp.status().is_success() {
            return Err(format!("server returned {}", resp.status()));
        }
        resp.json().await.map_err(|e| format!("bad response: {e}"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testserver::serve;

    fn temp_dir() -> PathBuf {
        std::env::temp_dir().join(format!("cables-server-test-{}", uuid::Uuid::new_v4()))
    }

    #[tokio::test]
    async fn pairing_stores_the_token_and_reports_paired() {
        let (url, seen, handle) = serve(vec![(201, r#"{"device_id":"d1","token":"secret-token"}"#.into())]);
        let server = Server::open(&temp_dir()).unwrap();
        assert!(!server.status().paired);
        let status = server.pair(&url, "ABCD2345EF", "My phone").await.unwrap();
        handle.join().unwrap();
        assert!(status.paired);
        assert_eq!(status.base_url.as_deref(), Some(url.as_str()));
        let seen = seen.lock().unwrap();
        assert!(seen[0].request_line.starts_with("POST /pairing/redeem"));
        assert!(seen[0].body.contains("ABCD2345EF") && seen[0].body.contains("My phone"));
        assert_eq!(server.credentials().unwrap().1, "secret-token");
    }

    #[tokio::test]
    async fn pairing_survives_a_restart() {
        let dir = temp_dir();
        let (url, _seen, handle) = serve(vec![(201, r#"{"device_id":"d1","token":"t"}"#.into())]);
        Server::open(&dir).unwrap().pair(&url, "CODE", "p").await.unwrap();
        handle.join().unwrap();
        assert!(Server::open(&dir).unwrap().status().paired);
    }

    #[tokio::test]
    async fn a_bad_code_gives_a_readable_error_and_stays_unpaired() {
        let (url, _seen, handle) = serve(vec![(401, r#"{"error":{"code":"invalid_code","message":"Code is invalid or expired"}}"#.into())]);
        let server = Server::open(&temp_dir()).unwrap();
        let err = server.pair(&url, "WRONG", "p").await.unwrap_err();
        handle.join().unwrap();
        assert!(err.contains("invalid or has expired"), "{err}");
        assert!(!server.status().paired);
    }

    #[tokio::test]
    async fn rejects_a_bad_server_url() {
        let server = Server::open(&temp_dir()).unwrap();
        assert!(server.pair("ftp://x", "C", "p").await.is_err());
    }

    #[tokio::test]
    async fn status_never_contains_the_token() {
        let (url, _seen, handle) = serve(vec![(201, r#"{"device_id":"d1","token":"secret-token"}"#.into())]);
        let server = Server::open(&temp_dir()).unwrap();
        let status = server.pair(&url, "C", "p").await.unwrap();
        handle.join().unwrap();
        assert!(!serde_json::to_string(&status).unwrap().contains("secret-token"));
    }

    #[tokio::test]
    async fn items_are_fetched_with_the_token() {
        let (url, seen, handle) = serve(vec![
            (201, r#"{"device_id":"d1","token":"tok"}"#.into()),
            (200, r#"{"items":[{"id":"i1","disposition":"undecided"}]}"#.into()),
        ]);
        let server = Server::open(&temp_dir()).unwrap();
        server.pair(&url, "C", "p").await.unwrap();
        let items = server.items().await.unwrap();
        handle.join().unwrap();
        assert_eq!(items["items"][0]["id"], "i1");
        assert_eq!(seen.lock().unwrap()[1].authorization.as_deref(), Some("Bearer tok"));
    }

    #[tokio::test]
    async fn a_photo_is_fetched_with_the_token_and_returned_as_base64() {
        let (url, seen, handle) = serve(vec![
            (201, r#"{"device_id":"d1","token":"tok"}"#.into()),
            (200, "PNGBYTES".into()),
        ]);
        let server = Server::open(&temp_dir()).unwrap();
        server.pair(&url, "C", "p").await.unwrap();
        let photo = server.photo("0b9b2a4e-6d0e-4c5a-9a53-3f6d5e0c1a11").await.unwrap();
        handle.join().unwrap();
        assert_eq!(photo.data_base64, "UE5HQllURVM=");
        let seen = seen.lock().unwrap();
        assert!(seen[1].request_line.starts_with("GET /items/0b9b2a4e-6d0e-4c5a-9a53-3f6d5e0c1a11/photo"));
        assert_eq!(seen[1].authorization.as_deref(), Some("Bearer tok"));
    }

    #[tokio::test]
    async fn a_photo_id_that_is_not_a_uuid_is_refused_before_any_request() {
        let server = Server::open(&temp_dir()).unwrap();
        assert!(server.photo("../../etc/passwd").await.unwrap_err().contains("invalid"));
    }

    #[tokio::test]
    async fn an_item_is_edited_with_a_patch_and_the_token() {
        let (url, seen, handle) = serve(vec![
            (201, r#"{"device_id":"d1","token":"tok"}"#.into()),
            (200, r#"{"id":"i1","disposition":"keep"}"#.into()),
        ]);
        let server = Server::open(&temp_dir()).unwrap();
        server.pair(&url, "C", "p").await.unwrap();
        let out = server
            .call("PATCH", "/items/0b9b2a4e-6d0e-4c5a-9a53-3f6d5e0c1a11", Some(serde_json::json!({"disposition":"keep"})))
            .await
            .unwrap();
        handle.join().unwrap();
        assert_eq!(out["disposition"], "keep");
        let seen = seen.lock().unwrap();
        assert!(seen[1].request_line.starts_with("PATCH /items/0b9b2a4e"));
        assert!(seen[1].body.contains("keep"));
        assert_eq!(seen[1].authorization.as_deref(), Some("Bearer tok"));
    }

    #[tokio::test]
    async fn boxes_are_created_and_a_204_becomes_null() {
        let (url, _seen, handle) = serve(vec![
            (201, r#"{"device_id":"d1","token":"tok"}"#.into()),
            (201, r#"{"id":"b1","code":"BOX-2222","label":"A","item_ids":[]}"#.into()),
            (204, String::new()),
            (204, String::new()),
        ]);
        let server = Server::open(&temp_dir()).unwrap();
        server.pair(&url, "C", "p").await.unwrap();
        let created = server.call("POST", "/boxes", Some(serde_json::json!({"label":"A"}))).await.unwrap();
        assert_eq!(created["code"], "BOX-2222");
        let gone = server.call("DELETE", "/items/0b9b2a4e-6d0e-4c5a-9a53-3f6d5e0c1a11", None).await.unwrap();
        let box_gone = server.call("DELETE", "/boxes/0b9b2a4e-6d0e-4c5a-9a53-3f6d5e0c1a22", None).await.unwrap();
        handle.join().unwrap();
        assert!(gone.is_null() && box_gone.is_null());
        assert!(server.call("DELETE", "/boxes", None).await.is_err(), "only a single box can be deleted");
    }

    #[test]
    fn resubmitting_an_identification_is_allowed_only_for_an_item_id() {
        let id = "0b9b2a4e-6d0e-4c5a-9a53-3f6d5e0c1a11";
        assert!(allowed("POST", &format!("/items/{id}/resubmit")));
        assert!(!allowed("POST", "/items/not-a-uuid/resubmit"));
        assert!(!allowed("GET", &format!("/items/{id}/resubmit")));
    }

    #[tokio::test]
    async fn a_failed_identification_can_be_retried_through_the_allow_list() {
        let (url, seen, handle) = serve(vec![
            (201, r#"{"device_id":"d1","token":"tok"}"#.into()),
            (200, r#"{"id":"i1","status":"draft","job_status":"queued"}"#.into()),
        ]);
        let server = Server::open(&temp_dir()).unwrap();
        server.pair(&url, "C", "p").await.unwrap();
        let out = server.call("POST", "/items/0b9b2a4e-6d0e-4c5a-9a53-3f6d5e0c1a11/retry", None).await.unwrap();
        handle.join().unwrap();
        assert_eq!(out["job_status"], "queued");
        assert!(seen.lock().unwrap()[1].request_line.starts_with("POST /items/0b9b2a4e-6d0e-4c5a-9a53-3f6d5e0c1a11/retry"));
        // Retry for something that is not an id is still refused.
        assert!(server.call("POST", "/items/not-a-uuid/retry", None).await.unwrap_err().contains("not allowed"));
    }

    #[test]
    fn the_webhook_routes_are_on_the_allow_list_and_nothing_near_them() {
        let id = "0b9b2a4e-6d0e-4c5a-9a53-3f6d5e0c1a11";
        assert!(allowed("POST", &format!("/items/{id}/identify")));
        assert!(allowed("GET", "/capabilities"));
        assert!(allowed("PATCH", "/settings"));
        assert!(!allowed("POST", "/items/not-a-uuid/identify"));
        assert!(!allowed("GET", "/settings"));
        assert!(!allowed("POST", "/jobs/claim"));
    }

    #[tokio::test]
    async fn an_extra_photo_is_uploaded_with_its_hash_and_key() {
        let bytes = b"PNGDATA".to_vec();
        let expected = {
            use sha2::{Digest, Sha256};
            crate::outbox::hex(&Sha256::digest(&bytes))
        };
        let (url, seen, handle) = serve(vec![
            (201, r#"{"device_id":"d1","token":"tok"}"#.into()),
            (201, format!(r#"{{"id":"p1","sha256":"{expected}"}}"#)),
        ]);
        let server = Server::open(&temp_dir()).unwrap();
        server.pair(&url, "C", "p").await.unwrap();
        let out = server
            .add_photo("0b9b2a4e-6d0e-4c5a-9a53-3f6d5e0c1a11", "key-1", "image/png", bytes)
            .await
            .unwrap();
        handle.join().unwrap();
        assert_eq!(out["id"], "p1");
        let seen = seen.lock().unwrap();
        assert!(seen[1].request_line.starts_with("POST /items/0b9b2a4e-6d0e-4c5a-9a53-3f6d5e0c1a11/photos"));
        assert_eq!(seen[1].authorization.as_deref(), Some("Bearer tok"));
        assert_eq!(seen[1].body, "PNGDATA");
    }

    #[tokio::test]
    async fn an_extra_photo_with_a_different_echoed_hash_is_an_error() {
        let (url, _seen, handle) = serve(vec![
            (201, r#"{"device_id":"d1","token":"tok"}"#.into()),
            (201, r#"{"id":"p1","sha256":"deadbeef"}"#.into()),
        ]);
        let server = Server::open(&temp_dir()).unwrap();
        server.pair(&url, "C", "p").await.unwrap();
        let err = server.add_photo("0b9b2a4e-6d0e-4c5a-9a53-3f6d5e0c1a11", "k", "image/png", b"x".to_vec()).await.unwrap_err();
        handle.join().unwrap();
        assert!(err.contains("hash mismatch"), "{err}");
    }

    #[tokio::test]
    async fn bad_photo_arguments_are_refused_before_any_request() {
        let server = Server::open(&temp_dir()).unwrap();
        assert!(server.add_photo("../x", "k", "image/png", vec![1]).await.unwrap_err().contains("invalid item id"));
        let id = "0b9b2a4e-6d0e-4c5a-9a53-3f6d5e0c1a11";
        assert!(server.add_photo(id, "bad key!", "image/png", vec![1]).await.unwrap_err().contains("idempotency"));
        assert!(server.add_photo(id, "k", "text/html", vec![1]).await.unwrap_err().contains("only images"));
    }

    #[test]
    fn search_queries_and_manual_items_are_allowed_but_nothing_looser() {
        assert!(allowed("GET", "/items?q=usb&box_id=0b9b2a4e-6d0e-4c5a-9a53-3f6d5e0c1a11&disposition=keep"));
        assert!(allowed("GET", "/boxes?q=desk"));
        assert!(allowed("POST", "/items"));
        assert!(!allowed("POST", "/items?q=x"), "a query on a write call is refused");
        assert!(!allowed("GET", "/jobs/claim?x=1"));
        assert!(!allowed("GET", "/items?q=a b"), "spaces must be encoded");
        assert!(!allowed("GET", &format!("/items?q={}", "a".repeat(301))));
        assert!(!allowed("GET", "/items?q=a#frag"));
        // The agent and pairing routes stay closed.
        assert!(!allowed("POST", "/jobs/0b9b2a4e-6d0e-4c5a-9a53-3f6d5e0c1a11/result"));
        assert!(!allowed("POST", "/pairing/redeem"));
    }

    #[tokio::test]
    async fn only_known_paths_can_be_called() {
        let server = Server::open(&temp_dir()).unwrap();
        for bad in ["/jobs/claim", "/pairing/redeem", "/uploads", "/items/../jobs", "http://evil.example/x", "/items/not-a-uuid"] {
            let err = server.call("GET", bad, None).await.unwrap_err();
            assert!(err.contains("not allowed"), "{bad}: {err}");
        }
    }

    #[tokio::test]
    async fn an_extra_photo_is_fetched_by_its_own_id() {
        let (url, seen, handle) = serve(vec![
            (201, r#"{"device_id":"d1","token":"tok"}"#.into()),
            (200, "EXTRA".into()),
        ]);
        let server = Server::open(&temp_dir()).unwrap();
        server.pair(&url, "C", "p").await.unwrap();
        let photo = server
            .photo_at("0b9b2a4e-6d0e-4c5a-9a53-3f6d5e0c1a11", Some("1c9b2a4e-6d0e-4c5a-9a53-3f6d5e0c1a22"))
            .await
            .unwrap();
        handle.join().unwrap();
        assert_eq!(photo.data_base64, "RVhUUkE=");
        assert!(seen.lock().unwrap()[1].request_line.starts_with(
            "GET /items/0b9b2a4e-6d0e-4c5a-9a53-3f6d5e0c1a11/photos/1c9b2a4e-6d0e-4c5a-9a53-3f6d5e0c1a22"
        ));
        assert!(server.photo_at("0b9b2a4e-6d0e-4c5a-9a53-3f6d5e0c1a11", Some("../x")).await.unwrap_err().contains("invalid photo id"));
    }

    #[tokio::test]
    async fn items_need_pairing_first() {
        let server = Server::open(&temp_dir()).unwrap();
        assert_eq!(server.items().await.unwrap_err(), "not paired");
    }

    #[tokio::test]
    async fn unpairing_forgets_the_token() {
        let (url, _seen, handle) = serve(vec![(201, r#"{"device_id":"d1","token":"t"}"#.into())]);
        let server = Server::open(&temp_dir()).unwrap();
        server.pair(&url, "C", "p").await.unwrap();
        handle.join().unwrap();
        server.unpair().unwrap();
        assert!(!server.status().paired);
        assert!(server.credentials().is_none());
    }
}

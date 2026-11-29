//! Crash-safe local outbox for photos.
//!
//! Layout under the outbox directory:
//!   photos/<id>.bin   the photo bytes
//!   meta/<id>.json    the item record (state, attempts, hash, ...)
//!
//! Every write goes to a `.tmp` file, is flushed to disk, then renamed into place.
//! `add` writes the photo first and the record second, so an item exists only once
//! both are on disk. Once `add` returns, the photo survives an app kill or reboot.
//! A photo is only marked uploaded after the server confirms it.

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

/// Lower-case hex of a digest. (`{:x}` stopped working on digests in sha2 0.11.)
pub fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}
use std::fs::{self, File};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum State {
    /// Waiting for its first upload attempt.
    Queued,
    /// The last attempt failed; it will be retried.
    Failed,
    /// The server confirmed it. The local bytes are kept for now.
    Uploaded,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Item {
    /// Also the idempotency key sent to the server.
    pub id: String,
    pub name: String,
    pub content_type: String,
    pub size: u64,
    pub sha256: String,
    pub created_at: u64,
    pub state: State,
    pub attempts: u32,
    pub last_error: Option<String>,
    pub server_id: Option<String>,
}

#[derive(Debug, Clone)]
pub struct Outbox {
    dir: PathBuf,
}

fn now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn write_atomic(path: &Path, bytes: &[u8]) -> io::Result<()> {
    let tmp = path.with_extension("tmp");
    {
        let mut f = File::create(&tmp)?;
        f.write_all(bytes)?;
        f.sync_all()?;
    }
    fs::rename(&tmp, path)
}

fn valid_id(id: &str) -> bool {
    uuid::Uuid::parse_str(id).is_ok()
}

impl Outbox {
    /// Opens (and creates) the outbox, then cleans up anything a crash left half-written.
    pub fn open(dir: &Path) -> io::Result<Self> {
        fs::create_dir_all(dir.join("photos"))?;
        fs::create_dir_all(dir.join("meta"))?;
        let outbox = Outbox { dir: dir.to_path_buf() };
        outbox.recover()?;
        Ok(outbox)
    }

    fn photos(&self) -> PathBuf {
        self.dir.join("photos")
    }

    fn meta(&self) -> PathBuf {
        self.dir.join("meta")
    }

    fn recover(&self) -> io::Result<()> {
        for sub in [self.photos(), self.meta()] {
            for entry in fs::read_dir(&sub)? {
                let path = entry?.path();
                if path.extension().and_then(|e| e.to_str()) == Some("tmp") {
                    let _ = fs::remove_file(&path);
                }
            }
        }
        // A photo without a record means the app died before `add` returned.
        for entry in fs::read_dir(self.photos())? {
            let path = entry?.path();
            if let Some(stem) = path.file_stem().and_then(|s| s.to_str()) {
                if !self.meta().join(format!("{stem}.json")).exists() {
                    let _ = fs::remove_file(&path);
                }
            }
        }
        Ok(())
    }

    /// Stores a photo durably and returns its record.
    pub fn add(&self, bytes: &[u8], name: &str, content_type: &str) -> io::Result<Item> {
        if bytes.is_empty() {
            return Err(io::Error::new(io::ErrorKind::InvalidInput, "empty photo"));
        }
        let id = uuid::Uuid::new_v4().to_string();
        let item = Item {
            id: id.clone(),
            name: name.to_string(),
            content_type: content_type.to_string(),
            size: bytes.len() as u64,
            sha256: hex(&Sha256::digest(bytes)),
            created_at: now_secs(),
            state: State::Queued,
            attempts: 0,
            last_error: None,
            server_id: None,
        };
        write_atomic(&self.photos().join(format!("{id}.bin")), bytes)?;
        self.save(&item)?;
        Ok(item)
    }

    fn save(&self, item: &Item) -> io::Result<()> {
        let json = serde_json::to_vec_pretty(item).map_err(io::Error::other)?;
        write_atomic(&self.meta().join(format!("{}.json", item.id)), &json)
    }

    pub fn get(&self, id: &str) -> io::Result<Item> {
        if !valid_id(id) {
            return Err(io::Error::new(io::ErrorKind::InvalidInput, "bad id"));
        }
        let data = fs::read(self.meta().join(format!("{id}.json")))?;
        serde_json::from_slice(&data).map_err(io::Error::other)
    }

    pub fn read_bytes(&self, id: &str) -> io::Result<Vec<u8>> {
        if !valid_id(id) {
            return Err(io::Error::new(io::ErrorKind::InvalidInput, "bad id"));
        }
        fs::read(self.photos().join(format!("{id}.bin")))
    }

    /// All items, oldest first. Unreadable records are skipped, not fatal.
    pub fn list(&self) -> io::Result<Vec<Item>> {
        let mut items = Vec::new();
        for entry in fs::read_dir(self.meta())? {
            let path = entry?.path();
            if path.extension().and_then(|e| e.to_str()) != Some("json") {
                continue;
            }
            if let Ok(data) = fs::read(&path) {
                if let Ok(item) = serde_json::from_slice::<Item>(&data) {
                    items.push(item);
                }
            }
        }
        items.sort_by(|a, b| a.created_at.cmp(&b.created_at).then(a.id.cmp(&b.id)));
        Ok(items)
    }

    /// Items that still need uploading.
    pub fn pending(&self) -> io::Result<Vec<Item>> {
        Ok(self.list()?.into_iter().filter(|i| i.state != State::Uploaded).collect())
    }

    pub fn mark_uploaded(&self, id: &str, server_id: &str) -> io::Result<()> {
        let mut item = self.get(id)?;
        item.state = State::Uploaded;
        item.attempts += 1;
        item.last_error = None;
        item.server_id = Some(server_id.to_string());
        self.save(&item)
    }

    pub fn mark_failed(&self, id: &str, error: &str) -> io::Result<()> {
        let mut item = self.get(id)?;
        item.state = State::Failed;
        item.attempts += 1;
        item.last_error = Some(error.to_string());
        self.save(&item)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir() -> PathBuf {
        std::env::temp_dir().join(format!("cables-outbox-test-{}", uuid::Uuid::new_v4()))
    }

    #[test]
    fn add_stores_bytes_and_record() {
        let dir = temp_dir();
        let outbox = Outbox::open(&dir).unwrap();
        let item = outbox.add(b"hello photo", "a.jpg", "image/jpeg").unwrap();
        assert_eq!(item.state, State::Queued);
        assert_eq!(item.size, 11);
        assert_eq!(outbox.read_bytes(&item.id).unwrap(), b"hello photo");
        assert_eq!(item.sha256, hex(&Sha256::digest(b"hello photo")));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn items_survive_reopen() {
        let dir = temp_dir();
        let id = {
            let outbox = Outbox::open(&dir).unwrap();
            outbox.add(b"one", "1.jpg", "image/jpeg").unwrap().id
        };
        // New instance on the same directory simulates an app restart.
        let outbox = Outbox::open(&dir).unwrap();
        let items = outbox.list().unwrap();
        assert_eq!(items.len(), 1);
        assert_eq!(items[0].id, id);
        assert_eq!(outbox.read_bytes(&id).unwrap(), b"one");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn recovery_removes_half_written_files_but_keeps_real_items() {
        let dir = temp_dir();
        let outbox = Outbox::open(&dir).unwrap();
        let keep = outbox.add(b"keep me", "k.jpg", "image/jpeg").unwrap();

        // Crash before rename: a stray temp file.
        fs::write(dir.join("photos").join("x.tmp"), b"partial").unwrap();
        // Crash after the photo was written but before its record: an orphan photo.
        let orphan = uuid::Uuid::new_v4().to_string();
        fs::write(dir.join("photos").join(format!("{orphan}.bin")), b"orphan").unwrap();

        let outbox = Outbox::open(&dir).unwrap();
        assert!(!dir.join("photos").join("x.tmp").exists());
        assert!(!dir.join("photos").join(format!("{orphan}.bin")).exists());
        let items = outbox.list().unwrap();
        assert_eq!(items.len(), 1);
        assert_eq!(items[0].id, keep.id);
        assert_eq!(outbox.read_bytes(&keep.id).unwrap(), b"keep me");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn failure_keeps_item_pending_and_upload_clears_it() {
        let dir = temp_dir();
        let outbox = Outbox::open(&dir).unwrap();
        let item = outbox.add(b"x", "x.jpg", "image/jpeg").unwrap();

        outbox.mark_failed(&item.id, "timeout").unwrap();
        let pending = outbox.pending().unwrap();
        assert_eq!(pending.len(), 1);
        assert_eq!(pending[0].state, State::Failed);
        assert_eq!(pending[0].attempts, 1);
        assert_eq!(pending[0].last_error.as_deref(), Some("timeout"));

        outbox.mark_uploaded(&item.id, "srv-1").unwrap();
        assert!(outbox.pending().unwrap().is_empty());
        let done = outbox.get(&item.id).unwrap();
        assert_eq!(done.state, State::Uploaded);
        assert_eq!(done.server_id.as_deref(), Some("srv-1"));
        // Bytes are kept after upload for now.
        assert_eq!(outbox.read_bytes(&item.id).unwrap(), b"x");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn rejects_empty_photo_and_bad_ids() {
        let dir = temp_dir();
        let outbox = Outbox::open(&dir).unwrap();
        assert!(outbox.add(b"", "e.jpg", "image/jpeg").is_err());
        assert!(outbox.read_bytes("../../etc/passwd").is_err());
        assert!(outbox.get("not-a-uuid").is_err());
        let _ = fs::remove_dir_all(&dir);
    }
}

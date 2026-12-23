use std::collections::{HashMap, HashSet};
use std::fs;
use std::io::Cursor;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use base64::Engine;
use image::imageops::FilterType;
use image::{DynamicImage, GenericImageView, ImageFormat, ImageReader, Limits};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::database::Database;
use crate::models::background::{parse_background_config_opt, BackgroundMode};
use crate::models::error::{AppError, AppResult};

pub const MAX_INPUT_IMAGE_BYTES: u64 = 15 * 1024 * 1024;
pub const MAX_SOURCE_IMAGE_DIM: u32 = 12_000;
pub const MAX_DECODED_IMAGE_BYTES: u64 = 128 * 1024 * 1024;
pub const MAX_STORED_IMAGE_DIM: u32 = 1920;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct BackgroundAsset {
    pub id: String,
    pub sha256: String,
    pub mime_type: String,
    pub width: u32,
    pub height: u32,
    pub byte_size: u64,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ManagedBackgroundAssetInfo {
    pub id: String,
    pub mime_type: String,
    pub width: u32,
    pub height: u32,
    pub byte_size: u64,
    pub created_at: i64,
    pub reference_count: usize,
    pub exists_on_disk: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ImportBackgroundImageResult {
    pub asset: BackgroundAsset,
    pub deduplicated: bool,
    pub data_url: String,
}

#[derive(Debug, Default)]
struct DraftRegistryState {
    active_by_window: HashMap<String, HashSet<String>>,
    uncommitted_by_window: HashMap<String, HashSet<String>>,
}

/// Shared cross-window registry of active and uncommitted background image drafts.
/// Prevents storage cleanup or cancelled imports from deleting assets still previewed
/// or edited in any open widget or Sticky Note window.
#[derive(Debug, Default)]
pub struct BackgroundDraftRegistry {
    state: Mutex<DraftRegistryState>,
}

impl BackgroundDraftRegistry {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn mark_imported(&self, window_label: &str, asset_id: &str, deduplicated: bool) {
        if let Ok(mut guard) = self.state.lock() {
            guard
                .active_by_window
                .entry(window_label.to_string())
                .or_default()
                .insert(asset_id.to_string());
            if !deduplicated {
                guard
                    .uncommitted_by_window
                    .entry(window_label.to_string())
                    .or_default()
                    .insert(asset_id.to_string());
            }
        }
    }

    /// Updates active drafts for `window_label` and returns any previously uncommitted
    /// asset IDs for this window that are no longer active.
    pub fn set_window_drafts(&self, window_label: &str, asset_ids: &[String]) -> Vec<String> {
        let next: HashSet<String> = asset_ids
            .iter()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .collect();
        let Ok(mut guard) = self.state.lock() else {
            return Vec::new();
        };
        if next.is_empty() {
            guard.active_by_window.remove(window_label);
        } else {
            guard
                .active_by_window
                .insert(window_label.to_string(), next.clone());
        }
        let mut abandoned = Vec::new();
        if let Some(uncommitted) = guard.uncommitted_by_window.get_mut(window_label) {
            uncommitted.retain(|id| {
                if next.contains(id) {
                    true
                } else {
                    abandoned.push(id.clone());
                    false
                }
            });
            if uncommitted.is_empty() {
                guard.uncommitted_by_window.remove(window_label);
            }
        }
        abandoned
    }

    /// Marks `committed_asset_id` as committed for `window_label` and returns any
    /// other abandoned uncommitted drafts from this window.
    pub fn commit_window_drafts(
        &self,
        window_label: &str,
        committed_asset_id: Option<&str>,
    ) -> Vec<String> {
        let Ok(mut guard) = self.state.lock() else {
            return Vec::new();
        };
        let mut abandoned = Vec::new();
        if let Some(uncommitted) = guard.uncommitted_by_window.remove(window_label) {
            for id in uncommitted {
                if committed_asset_id != Some(id.as_str()) {
                    abandoned.push(id);
                }
            }
        }
        guard.active_by_window.remove(window_label);
        abandoned
    }

    pub fn clear_window(&self, window_label: &str) -> Vec<String> {
        let Ok(mut guard) = self.state.lock() else {
            return Vec::new();
        };
        guard.active_by_window.remove(window_label);
        guard
            .uncommitted_by_window
            .remove(window_label)
            .map(|s| s.into_iter().collect())
            .unwrap_or_default()
    }

    pub fn all_active_draft_ids(&self) -> Vec<String> {
        let Ok(guard) = self.state.lock() else {
            return Vec::new();
        };
        let mut all = HashSet::new();
        for set in guard.active_by_window.values() {
            all.extend(set.iter().cloned());
        }
        for set in guard.uncommitted_by_window.values() {
            all.extend(set.iter().cloned());
        }
        all.into_iter().collect()
    }

    pub fn cleanup_abandoned_drafts(
        &self,
        db: &Database,
        bg_dir: &Path,
        candidate_ids: &[String],
    ) -> AppResult<usize> {
        if candidate_ids.is_empty() {
            return Ok(0);
        }
        let protected: HashSet<String> = self.all_active_draft_ids().into_iter().collect();
        let to_delete: Vec<(String, String)> = {
            let mut conn = db.lock()?;
            let tx = conn.transaction()?;
            let counts = collect_asset_reference_counts(&tx)?;
            let mut candidates = Vec::new();
            for raw_id in candidate_ids {
                let id = raw_id.trim();
                if id.is_empty()
                    || protected.contains(id)
                    || counts.get(id).copied().unwrap_or(0) > 0
                {
                    continue;
                }
                let mime_opt: Option<String> = tx
                    .query_row(
                        "SELECT mime_type FROM background_assets WHERE id = ?1",
                        [id],
                        |row| row.get(0),
                    )
                    .optional()?;
                if let Some(mime) = mime_opt {
                    tx.execute("DELETE FROM background_assets WHERE id = ?1", [id])?;
                    candidates.push((id.to_string(), mime));
                }
            }
            tx.commit()?;
            candidates
        };

        for (id, mime) in &to_delete {
            if let Ok(path) = asset_file_path(bg_dir, id, mime) {
                if path.is_file() {
                    let _ = fs::remove_file(path);
                }
            }
        }
        Ok(to_delete.len())
    }
}

fn now_unix_millis() -> AppResult<i64> {
    let duration = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|err| AppError::Validation(format!("System clock error: {err}")))?;
    Ok(duration.as_millis() as i64)
}

pub fn validate_asset_id(id: &str) -> AppResult<String> {
    let trimmed = id.trim();
    if trimmed.is_empty()
        || trimmed.len() > 64
        || !trimmed
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
    {
        return Err(AppError::Validation("Invalid background asset ID.".into()));
    }
    Ok(trimmed.to_string())
}

pub fn extension_for_mime(mime: &str) -> AppResult<&'static str> {
    match mime {
        "image/webp" => Ok("webp"),
        "image/png" => Ok("png"),
        "image/jpeg" => Ok("jpg"),
        _ => Err(AppError::Validation(format!(
            "Unsupported managed asset MIME type '{mime}'."
        ))),
    }
}

pub fn asset_file_path(bg_dir: &Path, id: &str, mime: &str) -> AppResult<PathBuf> {
    let valid_id = validate_asset_id(id)?;
    let ext = extension_for_mime(mime)?;
    Ok(bg_dir.join(format!("{valid_id}.{ext}")))
}

pub fn cleanup_stale_staging_files(bg_dir: &Path) {
    let Ok(entries) = fs::read_dir(bg_dir) else {
        return;
    };
    for entry in entries.flatten() {
        if let Some(name) = entry.file_name().to_str() {
            if name.starts_with(".tmp-") {
                let _ = fs::remove_file(entry.path());
            }
        }
    }
}

/// Parses EXIF Orientation tag (0x0112) from JPEG APP1 (`Exif\0\0`) or WebP `EXIF` chunk.
/// Returns 1 (normal) if absent or unreadable.
pub fn extract_exif_orientation(bytes: &[u8]) -> u16 {
    if bytes.len() >= 4 && bytes[0] == 0xFF && bytes[1] == 0xD8 {
        let mut pos = 2usize;
        while pos + 4 <= bytes.len() {
            if bytes[pos] != 0xFF {
                break;
            }
            let marker = bytes[pos + 1];
            pos += 2;
            if marker == 0xDA || marker == 0xD9 {
                break;
            }
            if pos + 2 > bytes.len() {
                break;
            }
            let seg_len = u16::from_be_bytes([bytes[pos], bytes[pos + 1]]) as usize;
            if seg_len < 2 || pos + seg_len > bytes.len() {
                break;
            }
            let seg_data = &bytes[pos + 2..pos + seg_len];
            if marker == 0xE1 && seg_data.starts_with(b"Exif\0\0") {
                if let Some(o) = parse_tiff_orientation(&seg_data[6..]) {
                    return o;
                }
            }
            pos += seg_len;
        }
    } else if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        let mut pos = 12usize;
        while pos + 8 <= bytes.len() {
            let chunk_id = &bytes[pos..pos + 4];
            let chunk_len = u32::from_le_bytes([
                bytes[pos + 4],
                bytes[pos + 5],
                bytes[pos + 6],
                bytes[pos + 7],
            ]) as usize;
            pos += 8;
            if pos + chunk_len > bytes.len() {
                break;
            }
            if chunk_id == b"EXIF" {
                let payload = if bytes[pos..pos + chunk_len].starts_with(b"Exif\0\0") {
                    &bytes[pos + 6..pos + chunk_len]
                } else {
                    &bytes[pos..pos + chunk_len]
                };
                if let Some(o) = parse_tiff_orientation(payload) {
                    return o;
                }
            }
            pos += chunk_len + (chunk_len % 2);
        }
    }
    1
}

fn parse_tiff_orientation(tiff: &[u8]) -> Option<u16> {
    if tiff.len() < 8 {
        return None;
    }
    let little = match &tiff[0..2] {
        b"II" => true,
        b"MM" => false,
        _ => return None,
    };
    let read_u16 = |off: usize| -> Option<u16> {
        let b = tiff.get(off..off + 2)?;
        Some(if little {
            u16::from_le_bytes([b[0], b[1]])
        } else {
            u16::from_be_bytes([b[0], b[1]])
        })
    };
    let read_u32 = |off: usize| -> Option<u32> {
        let b = tiff.get(off..off + 4)?;
        Some(if little {
            u32::from_le_bytes([b[0], b[1], b[2], b[3]])
        } else {
            u32::from_be_bytes([b[0], b[1], b[2], b[3]])
        })
    };
    if read_u16(2)? != 42 {
        return None;
    }
    let ifd_offset = read_u32(4)? as usize;
    let count = read_u16(ifd_offset)? as usize;
    for i in 0..count.min(128) {
        let entry = ifd_offset + 2 + i * 12;
        if read_u16(entry)? == 0x0112 {
            let val = read_u16(entry + 8)?;
            if (1..=8).contains(&val) {
                return Some(val);
            }
        }
    }
    None
}

fn apply_exif_orientation(img: DynamicImage, orientation: u16) -> DynamicImage {
    match orientation {
        2 => img.fliph(),
        3 => img.rotate180(),
        4 => img.flipv(),
        5 => img.rotate90().fliph(),
        6 => img.rotate90(),
        7 => img.rotate270().fliph(),
        8 => img.rotate270(),
        _ => img,
    }
}

fn image_has_transparency(img: &DynamicImage) -> bool {
    if !img.color().has_alpha() {
        return false;
    }
    let rgba = img.to_rgba8();
    rgba.pixels().any(|p| p.0[3] < 255)
}

pub struct NormalizedImage {
    pub bytes: Vec<u8>,
    pub sha256: String,
    pub mime_type: String,
    pub width: u32,
    pub height: u32,
}

/// Validates, decodes (with dimension & memory bounds), applies EXIF orientation,
/// downscales to <= 1920px, and re-encodes to clean WebP/PNG without metadata.
pub fn validate_and_normalize_image_bytes(raw: &[u8]) -> AppResult<NormalizedImage> {
    if raw.is_empty() {
        return Err(AppError::Validation("Image file is empty.".into()));
    }
    if raw.len() as u64 > MAX_INPUT_IMAGE_BYTES {
        return Err(AppError::Validation(
            "Image exceeds the 15 MB maximum file size.".into(),
        ));
    }

    let mut reader = ImageReader::new(Cursor::new(raw))
        .with_guessed_format()
        .map_err(|err| AppError::Validation(format!("Could not read image format: {err}")))?;

    let fmt = reader.format().ok_or_else(|| {
        AppError::Validation("Unsupported image format. Use PNG, JPG, JPEG, or WebP.".into())
    })?;
    if !matches!(
        fmt,
        ImageFormat::Png | ImageFormat::Jpeg | ImageFormat::WebP
    ) {
        return Err(AppError::Validation(
            "Unsupported image format. Use PNG, JPG, JPEG, or WebP.".into(),
        ));
    }

    let mut limits = Limits::default();
    limits.max_image_width = Some(MAX_SOURCE_IMAGE_DIM);
    limits.max_image_height = Some(MAX_SOURCE_IMAGE_DIM);
    limits.max_alloc = Some(MAX_DECODED_IMAGE_BYTES);
    reader.limits(limits);

    let (w, h) = reader.into_dimensions().map_err(|err| {
        AppError::Validation(format!("Invalid or oversized image dimensions: {err}"))
    })?;
    if w == 0 || h == 0 || w > MAX_SOURCE_IMAGE_DIM || h > MAX_SOURCE_IMAGE_DIM {
        return Err(AppError::Validation(format!(
            "Image dimensions {w}x{h} exceed allowed bounds (max {MAX_SOURCE_IMAGE_DIM}px)."
        )));
    }
    let decoded_est = u64::from(w) * u64::from(h) * 4;
    if decoded_est > MAX_DECODED_IMAGE_BYTES {
        return Err(AppError::Validation(
            "Image decoded memory footprint exceeds the 128 MB safety limit.".into(),
        ));
    }

    // Re-open with the validated format & limits to decode pixels.
    let mut decode_reader = ImageReader::new(Cursor::new(raw));
    decode_reader.set_format(fmt);
    let mut decode_limits = Limits::default();
    decode_limits.max_image_width = Some(MAX_SOURCE_IMAGE_DIM);
    decode_limits.max_image_height = Some(MAX_SOURCE_IMAGE_DIM);
    decode_limits.max_alloc = Some(MAX_DECODED_IMAGE_BYTES);
    decode_reader.limits(decode_limits);

    let mut img = decode_reader
        .decode()
        .map_err(|err| AppError::Validation(format!("Corrupt or unreadable image: {err}")))?;

    let orientation = extract_exif_orientation(raw);
    img = apply_exif_orientation(img, orientation);

    let (cw, ch) = img.dimensions();
    if cw.max(ch) > MAX_STORED_IMAGE_DIM {
        img = img.resize(
            MAX_STORED_IMAGE_DIM,
            MAX_STORED_IMAGE_DIM,
            FilterType::Lanczos3,
        );
    }

    let (out_w, out_h) = img.dimensions();
    let use_png = image_has_transparency(&img);
    let (out_fmt, mime_type) = if use_png {
        (ImageFormat::Png, "image/png".to_string())
    } else {
        (ImageFormat::WebP, "image/webp".to_string())
    };

    let mut encoded = Vec::new();
    img.write_to(&mut Cursor::new(&mut encoded), out_fmt)
        .map_err(|err| AppError::Io(std::io::Error::other(format!("Encode failed: {err}"))))?;

    let mut hasher = Sha256::new();
    hasher.update(&encoded);
    let sha256 = format!("{:x}", hasher.finalize());

    Ok(NormalizedImage {
        bytes: encoded,
        sha256,
        mime_type,
        width: out_w,
        height: out_h,
    })
}

pub fn encode_data_url(mime_type: &str, bytes: &[u8]) -> String {
    let b64 = base64::engine::general_purpose::STANDARD.encode(bytes);
    format!("data:{mime_type};base64,{b64}")
}

/// Persists normalized image bytes atomically with SHA-256 deduplication.
pub fn store_normalized_image(
    db: &Database,
    bg_dir: &Path,
    normalized: NormalizedImage,
) -> AppResult<ImportBackgroundImageResult> {
    fs::create_dir_all(bg_dir)?;
    cleanup_stale_staging_files(bg_dir);

    let existing: Option<BackgroundAsset> = {
        let conn = db.lock()?;
        conn.query_row(
            "SELECT id, sha256, mime_type, width, height, byte_size, created_at FROM background_assets WHERE sha256 = ?1 LIMIT 1",
            [&normalized.sha256],
            |row| {
                Ok(BackgroundAsset {
                    id: row.get(0)?,
                    sha256: row.get(1)?,
                    mime_type: row.get(2)?,
                    width: row.get::<_, i64>(3)? as u32,
                    height: row.get::<_, i64>(4)? as u32,
                    byte_size: row.get::<_, i64>(5)? as u64,
                    created_at: row.get(6)?,
                })
            },
        )
        .optional()?
    };

    if let Some(asset) = existing {
        let existing_path = asset_file_path(bg_dir, &asset.id, &asset.mime_type)?;
        if existing_path.is_file() {
            let data_url = encode_data_url(&asset.mime_type, &normalized.bytes);
            return Ok(ImportBackgroundImageResult {
                asset,
                deduplicated: true,
                data_url,
            });
        }
        // Existing DB record points to a missing file: restore the file atomically and reuse the ID.
        write_asset_file_atomic(bg_dir, &asset.id, &normalized.mime_type, &normalized.bytes)?;
        let data_url = encode_data_url(&normalized.mime_type, &normalized.bytes);
        return Ok(ImportBackgroundImageResult {
            asset,
            deduplicated: true,
            data_url,
        });
    }

    let id = Uuid::new_v4().to_string();
    let now = now_unix_millis()?;
    let byte_size = normalized.bytes.len() as u64;
    let final_path =
        write_asset_file_atomic(bg_dir, &id, &normalized.mime_type, &normalized.bytes)?;

    let asset = BackgroundAsset {
        id: id.clone(),
        sha256: normalized.sha256.clone(),
        mime_type: normalized.mime_type.clone(),
        width: normalized.width,
        height: normalized.height,
        byte_size,
        created_at: now,
    };

    let insert_res: AppResult<()> = (|| {
        let conn = db.lock()?;
        conn.execute(
            "INSERT INTO background_assets (id, sha256, mime_type, width, height, byte_size, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![
                asset.id,
                asset.sha256,
                asset.mime_type,
                i64::from(asset.width),
                i64::from(asset.height),
                asset.byte_size as i64,
                asset.created_at
            ],
        )?;
        Ok(())
    })();

    if let Err(err) = insert_res {
        let _ = fs::remove_file(final_path);
        return Err(err);
    }

    let data_url = encode_data_url(&asset.mime_type, &normalized.bytes);
    Ok(ImportBackgroundImageResult {
        asset,
        deduplicated: false,
        data_url,
    })
}

pub fn write_asset_file_atomic(
    bg_dir: &Path,
    id: &str,
    mime_type: &str,
    bytes: &[u8],
) -> AppResult<PathBuf> {
    fs::create_dir_all(bg_dir)?;
    let final_path = asset_file_path(bg_dir, id, mime_type)?;
    let tmp_path = bg_dir.join(format!(".tmp-{}", Uuid::new_v4()));
    if let Err(err) = fs::write(&tmp_path, bytes) {
        let _ = fs::remove_file(&tmp_path);
        return Err(AppError::Io(err));
    }
    if final_path.exists() {
        let _ = fs::remove_file(&final_path);
    }
    if let Err(err) = fs::rename(&tmp_path, &final_path) {
        let _ = fs::remove_file(&tmp_path);
        return Err(AppError::Io(err));
    }
    Ok(final_path)
}

pub fn import_background_image_from_path(
    db: &Database,
    bg_dir: &Path,
    source_path: &Path,
) -> AppResult<ImportBackgroundImageResult> {
    let meta = fs::metadata(source_path)
        .map_err(|err| AppError::Validation(format!("Could not access selected image: {err}")))?;
    if !meta.is_file() {
        return Err(AppError::Validation("Selected path is not a file.".into()));
    }
    if meta.len() > MAX_INPUT_IMAGE_BYTES {
        return Err(AppError::Validation(
            "Image exceeds the 15 MB maximum file size.".into(),
        ));
    }
    let raw = fs::read(source_path)?;
    let normalized = validate_and_normalize_image_bytes(&raw)?;
    store_normalized_image(db, bg_dir, normalized)
}

pub fn get_background_asset(db: &Database, id: &str) -> AppResult<Option<BackgroundAsset>> {
    let valid_id = validate_asset_id(id)?;
    let conn = db.lock()?;
    conn.query_row(
        "SELECT id, sha256, mime_type, width, height, byte_size, created_at FROM background_assets WHERE id = ?1",
        [&valid_id],
        |row| {
            Ok(BackgroundAsset {
                id: row.get(0)?,
                sha256: row.get(1)?,
                mime_type: row.get(2)?,
                width: row.get::<_, i64>(3)? as u32,
                height: row.get::<_, i64>(4)? as u32,
                byte_size: row.get::<_, i64>(5)? as u64,
                created_at: row.get(6)?,
            })
        },
    )
    .optional()
    .map_err(Into::into)
}

pub fn get_background_asset_data_url(db: &Database, bg_dir: &Path, id: &str) -> AppResult<String> {
    let asset = get_background_asset(db, id)?
        .ok_or_else(|| AppError::NotFound(format!("Background asset '{id}' not found.")))?;
    let path = asset_file_path(bg_dir, &asset.id, &asset.mime_type)?;
    if !path.is_file() {
        return Err(AppError::NotFound(format!(
            "Background image file for asset '{}' is missing.",
            asset.id
        )));
    }
    let bytes = fs::read(path)?;
    Ok(encode_data_url(&asset.mime_type, &bytes))
}

fn count_bg_ref(
    counts: &mut HashMap<String, usize>,
    bg: &crate::models::background::BackgroundConfig,
) {
    if bg.mode == BackgroundMode::Image {
        if let Some(id) = &bg.image_asset_id {
            if !id.trim().is_empty() {
                *counts.entry(id.clone()).or_insert(0) += 1;
            }
        }
    }
}

pub fn collect_asset_reference_counts(conn: &Connection) -> AppResult<HashMap<String, usize>> {
    let mut counts: HashMap<String, usize> = HashMap::new();
    let prefs = crate::services::preferences_service::get_preferences_conn(conn)?;
    if let Some(bg) = prefs.background_config {
        count_bg_ref(&mut counts, &bg);
    }

    for table in [
        "desktop_widgets",
        "sticky_notes",
        "appearance_presets",
        "favorite_appearances",
        "recent_appearances",
    ] {
        let sql = format!(
            "SELECT background_config_json FROM {table} WHERE background_config_json IS NOT NULL"
        );
        let mut stmt = conn.prepare(&sql)?;
        let rows = stmt.query_map([], |row| row.get::<_, Option<String>>(0))?;
        for row in rows {
            if let Some(bg) = parse_background_config_opt(row?) {
                count_bg_ref(&mut counts, &bg);
            }
        }
    }

    let mut ws_stmt = conn.prepare(
        "SELECT global_snapshot_json, widget_snapshots_json, note_snapshots_json FROM workspace_themes",
    )?;
    let ws_rows = ws_stmt.query_map([], |row| {
        Ok((
            row.get::<_, String>(0)?,
            row.get::<_, String>(1)?,
            row.get::<_, String>(2)?,
        ))
    })?;
    for row in ws_rows {
        let (global_raw, widgets_raw, notes_raw) = row?;
        if let Ok(global) =
            serde_json::from_str::<crate::models::theme_library::AppearanceSnapshot>(&global_raw)
        {
            count_bg_ref(&mut counts, &global.background_config);
        }
        if let Ok(widgets) = serde_json::from_str::<
            Vec<crate::models::theme_library::WorkspaceWidgetSnapshot>,
        >(&widgets_raw)
        {
            for w in widgets {
                if let Some(ref bg) = w.background_config {
                    count_bg_ref(&mut counts, bg);
                }
            }
        }
        if let Ok(notes) = serde_json::from_str::<
            Vec<crate::models::theme_library::WorkspaceNoteSnapshot>,
        >(&notes_raw)
        {
            for n in notes {
                if let Some(ref bg) = n.background_config {
                    count_bg_ref(&mut counts, bg);
                }
            }
        }
    }

    Ok(counts)
}

pub fn list_managed_background_assets(
    db: &Database,
    bg_dir: &Path,
) -> AppResult<Vec<ManagedBackgroundAssetInfo>> {
    let conn = db.lock()?;
    let counts = collect_asset_reference_counts(&conn)?;
    let mut stmt = conn.prepare(
        "SELECT id, mime_type, width, height, byte_size, created_at FROM background_assets ORDER BY created_at DESC, id ASC",
    )?;
    let rows = stmt.query_map([], |row| {
        Ok((
            row.get::<_, String>(0)?,
            row.get::<_, String>(1)?,
            row.get::<_, i64>(2)? as u32,
            row.get::<_, i64>(3)? as u32,
            row.get::<_, i64>(4)? as u64,
            row.get::<_, i64>(5)?,
        ))
    })?;
    let mut out = Vec::new();
    for row in rows {
        let (id, mime_type, width, height, byte_size, created_at) = row?;
        let exists_on_disk = asset_file_path(bg_dir, &id, &mime_type)
            .map(|p| p.is_file())
            .unwrap_or(false);
        let reference_count = counts.get(&id).copied().unwrap_or(0);
        out.push(ManagedBackgroundAssetInfo {
            id,
            mime_type,
            width,
            height,
            byte_size,
            created_at,
            reference_count,
            exists_on_disk,
        });
    }
    Ok(out)
}

pub fn delete_background_asset(
    db: &Database,
    bg_dir: &Path,
    id: &str,
    active_draft_asset_ids: &[String],
) -> AppResult<()> {
    let valid_id = validate_asset_id(id)?;
    if active_draft_asset_ids.iter().any(|d| d.trim() == valid_id) {
        return Err(AppError::Validation(
            "Cannot remove an image currently open in an active editing session.".into(),
        ));
    }

    let (mime_type, removed) = {
        let mut conn = db.lock()?;
        let tx = conn.transaction()?;
        let counts = collect_asset_reference_counts(&tx)?;
        if counts.get(&valid_id).copied().unwrap_or(0) > 0 {
            return Err(AppError::Validation(
                "Cannot remove an image that is still referenced by a widget, note, or global setting.".into(),
            ));
        }
        let mime: Option<String> = tx
            .query_row(
                "SELECT mime_type FROM background_assets WHERE id = ?1",
                [&valid_id],
                |row| row.get(0),
            )
            .optional()?;
        let Some(mime) = mime else {
            return Err(AppError::NotFound(format!(
                "Background asset '{valid_id}' not found."
            )));
        };
        tx.execute("DELETE FROM background_assets WHERE id = ?1", [&valid_id])?;
        tx.commit()?;
        (mime, true)
    };

    if removed {
        if let Ok(path) = asset_file_path(bg_dir, &valid_id, &mime_type) {
            if path.is_file() {
                let _ = fs::remove_file(path);
            }
        }
    }
    Ok(())
}

pub fn cleanup_unused_background_assets(
    db: &Database,
    bg_dir: &Path,
    active_draft_asset_ids: &[String],
) -> AppResult<usize> {
    let drafts: HashSet<String> = active_draft_asset_ids
        .iter()
        .map(|s| s.trim().to_string())
        .collect();

    let to_delete: Vec<(String, String)> = {
        let mut conn = db.lock()?;
        let tx = conn.transaction()?;
        let counts = collect_asset_reference_counts(&tx)?;
        let mut stmt = tx.prepare("SELECT id, mime_type FROM background_assets")?;
        let rows = stmt.query_map([], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
        })?;
        let mut candidates = Vec::new();
        for row in rows {
            let (id, mime) = row?;
            if counts.get(&id).copied().unwrap_or(0) == 0 && !drafts.contains(&id) {
                candidates.push((id, mime));
            }
        }
        drop(stmt);
        for (id, _) in &candidates {
            tx.execute("DELETE FROM background_assets WHERE id = ?1", [id])?;
        }
        tx.commit()?;
        candidates
    };

    for (id, mime) in &to_delete {
        if let Ok(path) = asset_file_path(bg_dir, id, mime) {
            if path.is_file() {
                let _ = fs::remove_file(path);
            }
        }
    }
    Ok(to_delete.len())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::background::BackgroundConfig;
    use crate::models::widget::CreateWidgetInput;
    use crate::services::widget_service;
    use image::{ImageBuffer, Rgb};
    use std::io::Cursor;

    struct TestTempDir(std::path::PathBuf);
    impl TestTempDir {
        fn new() -> Self {
            let p = std::env::temp_dir().join(format!("dewdrop-bg-test-{}", uuid::Uuid::new_v4()));
            std::fs::create_dir_all(&p).unwrap();
            Self(p)
        }
        fn path(&self) -> &Path {
            &self.0
        }
    }
    impl Drop for TestTempDir {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    fn make_png_bytes(width: u32, height: u32) -> Vec<u8> {
        let mut img = ImageBuffer::<Rgb<u8>, Vec<u8>>::new(width, height);
        for (x, y, pixel) in img.enumerate_pixels_mut() {
            let r = if x < width / 2 { 220 } else { 40 };
            let g = if y < height / 2 { 180 } else { 60 };
            *pixel = Rgb([r, g, 120]);
        }
        let mut buf = Cursor::new(Vec::new());
        img.write_to(&mut buf, image::ImageFormat::Png).unwrap();
        buf.into_inner()
    }

    fn make_jpeg_with_exif_orientation(width: u32, height: u32, orientation: u16) -> Vec<u8> {
        let mut img = ImageBuffer::<Rgb<u8>, Vec<u8>>::new(width, height);
        for (x, y, pixel) in img.enumerate_pixels_mut() {
            // Top-left quadrant bright red, bottom-right dark blue so rotation is observable
            if x < width / 2 && y < height / 2 {
                *pixel = Rgb([240, 30, 30]);
            } else {
                *pixel = Rgb([20, 40, 200]);
            }
        }
        let mut raw = Cursor::new(Vec::new());
        img.write_to(&mut raw, image::ImageFormat::Jpeg).unwrap();
        let jpeg = raw.into_inner();

        // Build minimal APP1 EXIF segment (big-endian TIFF with IFD0 Orientation tag 0x0112)
        let mut exif = Vec::new();
        exif.extend_from_slice(b"Exif\0\0");
        exif.extend_from_slice(b"MM\x00\x2A\x00\x00\x00\x08"); // TIFF header BE, IFD0 at 8
        exif.extend_from_slice(&1u16.to_be_bytes()); // 1 entry
        exif.extend_from_slice(&0x0112u16.to_be_bytes()); // Orientation tag
        exif.extend_from_slice(&3u16.to_be_bytes()); // SHORT
        exif.extend_from_slice(&1u32.to_be_bytes()); // count = 1
        exif.extend_from_slice(&orientation.to_be_bytes());
        exif.extend_from_slice(&0u16.to_be_bytes()); // padding
        exif.extend_from_slice(&0u32.to_be_bytes()); // next IFD = 0

        let app1_len = (exif.len() + 2) as u16;
        let mut out = Vec::with_capacity(jpeg.len() + exif.len() + 4);
        out.extend_from_slice(&jpeg[0..2]); // SOI 0xFF 0xD8
        out.extend_from_slice(&[0xFF, 0xE1]); // APP1
        out.extend_from_slice(&app1_len.to_be_bytes());
        out.extend_from_slice(&exif);
        out.extend_from_slice(&jpeg[2..]);
        out
    }

    #[test]
    fn rejects_corrupt_oversized_and_bad_magic_images() {
        assert!(validate_and_normalize_image_bytes(b"not an image").is_err());
        assert!(validate_and_normalize_image_bytes(&[0x89, b'P', b'N', b'G', 0, 0]).is_err());

        let too_big = vec![0u8; (MAX_INPUT_IMAGE_BYTES as usize) + 1];
        assert!(validate_and_normalize_image_bytes(&too_big).is_err());

        // Synthetic PNG header claiming 15000x15000 (exceeds MAX_SOURCE_IMAGE_DIM and MAX_DECODED_IMAGE_BYTES)
        let mut huge_png = vec![0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A];
        huge_png.extend_from_slice(&13u32.to_be_bytes());
        huge_png.extend_from_slice(b"IHDR");
        huge_png.extend_from_slice(&15_000u32.to_be_bytes());
        huge_png.extend_from_slice(&15_000u32.to_be_bytes());
        huge_png.extend_from_slice(&[8, 2, 0, 0, 0, 0, 0, 0, 0]);
        assert!(validate_and_normalize_image_bytes(&huge_png).is_err());
    }

    #[test]
    fn normalizes_exif_orientation_and_strips_metadata() {
        let jpeg_6 = make_jpeg_with_exif_orientation(40, 20, 6);
        assert_eq!(extract_exif_orientation(&jpeg_6), 6);
        let norm_6 = validate_and_normalize_image_bytes(&jpeg_6).unwrap();
        // 90 deg CW swaps 40x20 -> 20x40
        assert_eq!((norm_6.width, norm_6.height), (20, 40));
        // Re-encoded WebP/PNG has no EXIF orientation
        assert_eq!(extract_exif_orientation(&norm_6.bytes), 1);

        let jpeg_3 = make_jpeg_with_exif_orientation(40, 20, 3);
        assert_eq!(extract_exif_orientation(&jpeg_3), 3);
        let norm_3 = validate_and_normalize_image_bytes(&jpeg_3).unwrap();
        assert_eq!((norm_3.width, norm_3.height), (40, 20));
        assert_eq!(extract_exif_orientation(&norm_3.bytes), 1);
    }

    #[test]
    fn deduplicates_sha256_protects_shared_refs_and_cleans_orphans() {
        let db = Database::open_in_memory().unwrap();
        let temp = TestTempDir::new();
        let bg_dir = temp.path();

        let png1 = make_png_bytes(64, 48);
        let norm1 = validate_and_normalize_image_bytes(&png1).unwrap();
        let res1 = store_normalized_image(&db, bg_dir, norm1).unwrap();
        assert!(!res1.deduplicated);

        // Identical image deduplicates
        let norm1_dup = validate_and_normalize_image_bytes(&png1).unwrap();
        let res1_dup = store_normalized_image(&db, bg_dir, norm1_dup).unwrap();
        assert!(res1_dup.deduplicated);
        assert_eq!(res1_dup.asset.id, res1.asset.id);

        // Second distinct image
        let png2 = make_png_bytes(80, 40);
        let norm2 = validate_and_normalize_image_bytes(&png2).unwrap();
        let res2 = store_normalized_image(&db, bg_dir, norm2).unwrap();
        assert_ne!(res2.asset.id, res1.asset.id);

        // Attach asset 1 to a widget
        let bg = BackgroundConfig {
            mode: crate::models::background::BackgroundMode::Image,
            image_asset_id: Some(res1.asset.id.clone()),
            ..Default::default()
        };
        widget_service::create_widget(
            &db,
            CreateWidgetInput {
                name: "Image Widget".into(),
                background_config: Some(bg),
                ..Default::default()
            },
        )
        .unwrap();

        // Referenced asset cannot be deleted
        assert!(delete_background_asset(&db, bg_dir, &res1.asset.id, &[]).is_err());

        // Active draft asset cannot be deleted
        assert!(delete_background_asset(
            &db,
            bg_dir,
            &res2.asset.id,
            std::slice::from_ref(&res2.asset.id)
        )
        .is_err());

        // Cleanup skips referenced asset 1 and active-draft asset 2
        assert_eq!(
            cleanup_unused_background_assets(&db, bg_dir, std::slice::from_ref(&res2.asset.id))
                .unwrap(),
            0
        );

        // Cleanup deletes asset 2 once no longer an active draft, preserving asset 1
        assert_eq!(
            cleanup_unused_background_assets(&db, bg_dir, &[]).unwrap(),
            1
        );
        let remaining = list_managed_background_assets(&db, bg_dir).unwrap();
        assert_eq!(remaining.len(), 1);
        assert_eq!(remaining[0].id, res1.asset.id);
        assert_eq!(remaining[0].reference_count, 1);
        assert!(remaining[0].exists_on_disk);
    }

    #[test]
    fn draft_registry_cleans_cancelled_imports_and_protects_cross_window_and_dedup_assets() {
        let db = Database::open_in_memory().unwrap();
        let temp = TestTempDir::new();
        let bg_dir = temp.path();
        let registry = BackgroundDraftRegistry::new();

        // 1. Committed asset (referenced by a widget)
        let png_committed = make_png_bytes(48, 48);
        let committed = store_normalized_image(
            &db,
            bg_dir,
            validate_and_normalize_image_bytes(&png_committed).unwrap(),
        )
        .unwrap();
        widget_service::create_widget(
            &db,
            CreateWidgetInput {
                name: "Main".into(),
                background_config: Some(BackgroundConfig {
                    mode: BackgroundMode::Image,
                    image_asset_id: Some(committed.asset.id.clone()),
                    ..Default::default()
                }),
                ..Default::default()
            },
        )
        .unwrap();

        // 2. Uncommitted import in window "main" -> cancelled -> cleaned up
        let png_cancel = make_png_bytes(60, 40);
        let cancelled = store_normalized_image(
            &db,
            bg_dir,
            validate_and_normalize_image_bytes(&png_cancel).unwrap(),
        )
        .unwrap();
        registry.mark_imported("main", &cancelled.asset.id, cancelled.deduplicated);
        let abandoned = registry.set_window_drafts("main", &[]);
        assert_eq!(abandoned, vec![cancelled.asset.id.clone()]);
        assert_eq!(
            registry
                .cleanup_abandoned_drafts(&db, bg_dir, &abandoned)
                .unwrap(),
            1
        );
        assert!(get_background_asset_data_url(&db, bg_dir, &cancelled.asset.id).is_err());

        // 3. Deduplicated re-import of committed asset -> cancelled -> NEVER deleted
        let dedup = store_normalized_image(
            &db,
            bg_dir,
            validate_and_normalize_image_bytes(&png_committed).unwrap(),
        )
        .unwrap();
        assert!(dedup.deduplicated);
        registry.mark_imported("main", &dedup.asset.id, dedup.deduplicated);
        let abandoned_dedup = registry.set_window_drafts("main", &[]);
        assert!(abandoned_dedup.is_empty());
        assert!(get_background_asset_data_url(&db, bg_dir, &committed.asset.id).is_ok());

        // 4. Cross-window protection: window "widget-2" previews an asset while "main" runs cleanup
        let png_w2 = make_png_bytes(72, 48);
        let w2_draft = store_normalized_image(
            &db,
            bg_dir,
            validate_and_normalize_image_bytes(&png_w2).unwrap(),
        )
        .unwrap();
        registry.mark_imported("widget-2", &w2_draft.asset.id, w2_draft.deduplicated);
        let all_active = registry.all_active_draft_ids();
        assert_eq!(
            cleanup_unused_background_assets(&db, bg_dir, &all_active).unwrap(),
            0
        );
        assert!(delete_background_asset(&db, bg_dir, &w2_draft.asset.id, &all_active).is_err());

        // Once "widget-2" closes, its uncommitted draft is cleaned up safely
        let closed = registry.clear_window("widget-2");
        assert_eq!(
            registry
                .cleanup_abandoned_drafts(&db, bg_dir, &closed)
                .unwrap(),
            1
        );
        assert!(get_background_asset_data_url(&db, bg_dir, &w2_draft.asset.id).is_err());

        // 5. Replacing an uncommitted draft and committing the second cleans only the first
        let d1 = store_normalized_image(
            &db,
            bg_dir,
            validate_and_normalize_image_bytes(&make_png_bytes(50, 50)).unwrap(),
        )
        .unwrap();
        let d2 = store_normalized_image(
            &db,
            bg_dir,
            validate_and_normalize_image_bytes(&make_png_bytes(54, 54)).unwrap(),
        )
        .unwrap();
        registry.mark_imported("main", &d1.asset.id, false);
        registry.mark_imported("main", &d2.asset.id, false);
        let replaced = registry.commit_window_drafts("main", Some(&d2.asset.id));
        assert_eq!(replaced, vec![d1.asset.id.clone()]);
        assert_eq!(
            registry
                .cleanup_abandoned_drafts(&db, bg_dir, &replaced)
                .unwrap(),
            1
        );
        assert!(get_background_asset_data_url(&db, bg_dir, &d1.asset.id).is_err());
        assert!(get_background_asset_data_url(&db, bg_dir, &d2.asset.id).is_ok());
    }
}

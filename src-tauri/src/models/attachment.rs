use serde::{Deserialize, Serialize};

pub const MAX_ATTACHMENT_URL_BYTES: usize = 2048;
pub const MAX_ATTACHMENT_PATH_BYTES: usize = 4096;
pub const MAX_ATTACHMENT_TITLE_CHARS: usize = 120;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum AttachmentKind {
    Url,
    File,
    Folder,
}

impl AttachmentKind {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Url => "url",
            Self::File => "file",
            Self::Folder => "folder",
        }
    }

    pub fn parse(raw: &str) -> Option<Self> {
        match raw.trim().to_ascii_lowercase().as_str() {
            "url" => Some(Self::Url),
            "file" => Some(Self::File),
            "folder" => Some(Self::Folder),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TaskAttachment {
    pub id: String,
    pub task_id: String,
    pub kind: AttachmentKind,
    pub title: String,
    pub target: String,
    pub position: i64,
    pub created_at: i64,
    pub updated_at: i64,
    #[serde(default = "default_exists")]
    pub exists: bool,
    #[serde(default)]
    pub unsafe_to_open: bool,
}

fn default_exists() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct TaskAttachmentCount {
    pub task_id: String,
    pub count: i64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateAttachmentInput {
    pub task_id: String,
    pub kind: AttachmentKind,
    pub title: Option<String>,
    pub target: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateAttachmentInput {
    pub id: String,
    pub title: Option<String>,
    pub target: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReorderAttachmentsInput {
    pub task_id: String,
    pub ordered_ids: Vec<String>,
}

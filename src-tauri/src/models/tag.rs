use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub enum TagColor {
    #[default]
    Sage,
    Ocean,
    Lavender,
    Rose,
    Amber,
    Sky,
    Slate,
    Coral,
}

impl TagColor {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Sage => "sage",
            Self::Ocean => "ocean",
            Self::Lavender => "lavender",
            Self::Rose => "rose",
            Self::Amber => "amber",
            Self::Sky => "sky",
            Self::Slate => "slate",
            Self::Coral => "coral",
        }
    }

    pub fn from_db(raw: &str) -> Self {
        match raw {
            "ocean" => Self::Ocean,
            "lavender" => Self::Lavender,
            "rose" => Self::Rose,
            "amber" => Self::Amber,
            "sky" => Self::Sky,
            "slate" => Self::Slate,
            "coral" => Self::Coral,
            _ => Self::Sage,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Tag {
    pub id: String,
    pub name: String,
    pub color: TagColor,
    #[serde(default)]
    pub usage_count: i64,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct TaskTagLink {
    pub task_id: String,
    pub tag_id: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateTagInput {
    pub name: String,
    pub color: Option<TagColor>,
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct UpdateTagInput {
    pub id: String,
    pub name: Option<String>,
    pub color: Option<TagColor>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SetTaskTagsInput {
    pub task_id: String,
    pub tag_ids: Vec<String>,
}

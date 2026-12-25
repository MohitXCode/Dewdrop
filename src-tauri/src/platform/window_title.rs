use tauri::AppHandle;

use crate::database::Database;
use crate::models::widget::DesktopWidget;
use crate::services::list_service;

const MAX_TITLE_SUBJECT_CHARS: usize = 60;

pub fn app_display_name_for_identifier(identifier: &str) -> &'static str {
    if identifier.ends_with(".qa") {
        "Dewdrop (QA)"
    } else if identifier.ends_with(".dev") {
        "Dewdrop (Dev)"
    } else {
        "Dewdrop"
    }
}

pub fn app_display_name(app: &AppHandle) -> &'static str {
    app_display_name_for_identifier(&app.config().identifier)
}

pub fn format_window_title_with_app(subject: Option<&str>, app_name: &str) -> String {
    let cleaned: String = subject
        .unwrap_or("")
        .chars()
        .filter(|c| !c.is_control())
        .collect::<String>()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");

    if cleaned.is_empty() {
        return app_name.to_string();
    }

    let truncated = if cleaned.chars().count() > MAX_TITLE_SUBJECT_CHARS {
        let head: String = cleaned.chars().take(MAX_TITLE_SUBJECT_CHARS - 1).collect();
        format!("{head}…")
    } else {
        cleaned
    };

    format!("{truncated} — {app_name}")
}

pub fn format_window_title(app: &AppHandle, subject: Option<&str>) -> String {
    format_window_title_with_app(subject, app_display_name(app))
}

pub fn resolve_widget_title(
    app: &AppHandle,
    db: Option<&Database>,
    widget: &DesktopWidget,
) -> String {
    let list_name = db.and_then(|d| {
        let target_id = widget.list_id.as_deref()?;
        list_service::list_lists(d)
            .ok()?
            .into_iter()
            .find(|l| l.id == target_id)
            .map(|l| l.name)
    });
    let subject = list_name.as_deref().unwrap_or(widget.name.as_str());
    format_window_title(app, Some(subject))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolves_app_identity_for_prod_dev_and_qa() {
        assert_eq!(
            app_display_name_for_identifier("app.dewdrop.desktop"),
            "Dewdrop"
        );
        assert_eq!(
            app_display_name_for_identifier("app.dewdrop.desktop.dev"),
            "Dewdrop (Dev)"
        );
        assert_eq!(
            app_display_name_for_identifier("app.dewdrop.desktop.qa"),
            "Dewdrop (QA)"
        );
    }

    #[test]
    fn formats_descriptive_titles_and_sanitizes_control_chars() {
        assert_eq!(
            format_window_title_with_app(Some("Inbox"), "Dewdrop"),
            "Inbox — Dewdrop"
        );
        assert_eq!(
            format_window_title_with_app(Some("Work"), "Dewdrop (QA)"),
            "Work — Dewdrop (QA)"
        );
        assert_eq!(
            format_window_title_with_app(Some("Today\n\r"), "Dewdrop"),
            "Today — Dewdrop"
        );
        assert_eq!(
            format_window_title_with_app(Some("   \t  "), "Dewdrop"),
            "Dewdrop"
        );
        assert_eq!(format_window_title_with_app(None, "Dewdrop"), "Dewdrop");
    }
}

#!/usr/bin/env python3
"""Synthetic fixture seeder for the isolated Dewdrop QA database (app.dewdrop.desktop.qa).

Safety invariant: refuses to run unless the target database path is inside
`app.dewdrop.desktop.qa`. Never touches production `app.dewdrop.desktop`.
"""

import argparse
import hashlib
import json
import os
import shutil
import sqlite3
import struct
import sys
import time
import zlib
from pathlib import Path

QA_IDENTIFIER = "app.dewdrop.desktop.qa"


def resolve_qa_paths() -> tuple[Path, Path, Path]:
    appdata = os.environ.get("APPDATA")
    if not appdata:
        raise RuntimeError("APPDATA environment variable is required on Windows.")
    qa_dir = Path(appdata) / QA_IDENTIFIER
    db_path = qa_dir / "dewdrop.db"
    bg_dir = qa_dir / "backgrounds"
    if QA_IDENTIFIER not in str(db_path):
        raise RuntimeError(f"Refusing to access non-QA database path: {db_path}")
    return qa_dir, db_path, bg_dir


def make_png_bytes(width: int, height: int, seed: int) -> bytes:
    def chunk(tag: bytes, data: bytes) -> bytes:
        return (
            struct.pack(">I", len(data))
            + tag
            + data
            + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    raw_rows = bytearray()
    r_base = (seed * 53 + 70) % 256
    g_base = (seed * 97 + 122) % 256
    b_base = (seed * 31 + 107) % 256
    row_pixels = bytes([r_base, g_base, b_base] * width)
    for y in range(height):
        raw_rows.append(0)
        if y % 64 == 0:
            raw_rows.extend(bytes([(r_base + y) % 256, g_base, b_base] * width))
        else:
            raw_rows.extend(row_pixels)
    idat = zlib.compress(bytes(raw_rows), level=1)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", idat) + chunk(b"IEND", b"")


def reset_qa_db(template_db: Path, qa_dir: Path, db_path: Path, bg_dir: Path) -> None:
    qa_dir.mkdir(parents=True, exist_ok=True)
    if bg_dir.exists():
        shutil.rmtree(bg_dir)
    for ext in ("", "-wal", "-shm"):
        p = Path(str(db_path) + ext)
        if p.exists():
            p.unlink()
    shutil.copy2(template_db, db_path)


def register_bg_asset(conn: sqlite3.Connection, bg_dir: Path, idx: int, now: int) -> str:
    bg_dir.mkdir(parents=True, exist_ok=True)
    png = make_png_bytes(1920, 1080, idx)
    sha = hashlib.sha256(png).hexdigest()
    asset_id = f"bench-asset-{idx}"
    (bg_dir / f"{asset_id}.png").write_bytes(png)
    conn.execute(
        """
        INSERT OR REPLACE INTO background_assets
            (id, sha256, mime_type, width, height, byte_size, created_at)
        VALUES (?, ?, 'image/png', 1920, 1080, ?, ?)
        """,
        (asset_id, sha, len(png), now),
    )
    return asset_id


def bg_json_for_asset(asset_id: str) -> str:
    return json.dumps(
        {
            "mode": "image",
            "imageAssetId": asset_id,
            "imageFit": "cover",
            "imagePosX": 50,
            "imagePosY": 50,
            "imageZoom": 1.0,
            "imageBrightness": 1.0,
            "imageContrast": 1.0,
            "imageSaturation": 1.0,
            "imageBlurPx": 0,
            "imageTint": None,
            "imageTintOpacity": 0.0,
            "readabilityOverlay": 0.25,
            "autoReadability": True,
            "opacity": 0.94,
        }
    )


def seed_tasks(conn: sqlite3.Connection, count: int, now: int) -> None:
    rows = [
        (
            f"bench-t-{i}",
            "default",
            f"Benchmark task {i} — performance check",
            1 if i % 5 == 0 else 0,
            "high" if i % 10 == 0 else "none",
            None,
            None,
            None,
            None,
            i,
            now + i,
            now + i,
        )
        for i in range(count)
    ]
    conn.executemany(
        """
        INSERT INTO tasks (
            id, list_id, title, completed, priority, due_date, reminder_at,
            reminder_fired_at, recurrence_rule, position, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        rows,
    )


def seed_widgets(
    conn: sqlite3.Connection, total: int, visible_count: int, now: int, asset_ids=None
) -> None:
    main_bg = bg_json_for_asset(asset_ids[0]) if asset_ids else None
    conn.execute(
        "UPDATE desktop_widgets SET visible = ?, background_config_json = ?, updated_at = ? WHERE window_label = 'main'",
        (1 if visible_count >= 1 else 0, main_bg, now),
    )
    for idx in range(1, total):
        is_vis = 1 if idx < visible_count else 0
        bg = bg_json_for_asset(asset_ids[idx % len(asset_ids)]) if asset_ids else None
        conn.execute(
            """
            INSERT INTO desktop_widgets (
                id, window_label, name, list_id, pos_x, pos_y, logical_width, logical_height,
                always_on_top, visible, restore_on_startup, theme_override, accent_override,
                opacity_override, show_completed, sort_order, created_at, updated_at,
                window_mode, click_through, background_config_json
            ) VALUES (
                ?, ?, ?, 'default', ?, ?, 320, 420,
                0, ?, 1, NULL, NULL,
                NULL, 1, ?, ?, ?,
                'normal', 0, ?
            )
            """,
            (
                f"bench-w-{idx}",
                f"widget-{idx}",
                f"Widget {idx}",
                80 + (idx % 5) * 330,
                60 + (idx // 5) * 440,
                is_vis,
                idx,
                now,
                now,
                bg,
            ),
        )


def seed_notes(conn: sqlite3.Connection, count: int, now: int, asset_ids=None) -> None:
    doc = json.dumps(
        {
            "version": 1,
            "blocks": [
                {
                    "id": "b1",
                    "type": "paragraph",
                    "spans": [{"text": "Benchmark sticky note content for memory measurement."}],
                }
            ],
        }
    )
    for idx in range(count):
        bg = bg_json_for_asset(asset_ids[idx % len(asset_ids)]) if asset_ids else None
        conn.execute(
            """
            INSERT INTO sticky_notes (
                id, window_label, title, content_json, content_text, content_format_version,
                color_preset, theme_override, font_size, opacity, always_on_top,
                window_mode, click_through, pos_x, pos_y, logical_width, logical_height,
                visible, restore_on_startup, archived, deleted_at, revision,
                created_at, updated_at, background_config_json
            ) VALUES (
                ?, ?, ?, ?, ?, 1,
                'butter', NULL, 'medium', 0.95, 0,
                'normal', 0, ?, ?, 280, 300,
                1, 1, 0, NULL, 1,
                ?, ?, ?
            )
            """,
            (
                f"bench-note-{idx}",
                f"note-{idx}",
                f"Note {idx}",
                doc,
                "Benchmark sticky note content for memory measurement.",
                100 + idx * 300,
                500,
                now,
                now,
                bg,
            ),
        )


def seed_presets(conn: sqlite3.Connection, count: int, now: int) -> None:
    cfg = json.dumps({"mode": "solid", "solidColor": "#467A6B", "opacity": 0.92})
    rows = [
        (
            f"bench-preset-{idx}",
            f"Preset {idx}",
            None,
            None,
            "custom",
            "dark",
            "sage",
            None,
            0.92,
            cfg,
            0,
            now + idx,
            now + idx,
        )
        for idx in range(count)
    ]
    conn.executemany(
        """
        INSERT INTO appearance_presets (
            id, name, description, author, source, theme, accent_color,
            custom_accent_hex, opacity, background_config_json, is_favorite,
            created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        rows,
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Seed isolated Dewdrop QA database for benchmarks.")
    parser.add_argument("--template", required=True, type=Path, help="Path to clean 015 template DB")
    parser.add_argument("--scenario", required=True, help="Scenario A..M, combined, or custom")
    parser.add_argument("--tasks", type=int, default=0, help="Task count when scenario=custom")
    parser.add_argument("--widgets", type=int, default=1, help="Widget count when scenario=custom")
    parser.add_argument("--notes", type=int, default=0, help="Note count when scenario=custom")
    args = parser.parse_args()

    qa_dir, db_path, bg_dir = resolve_qa_paths()
    reset_qa_db(args.template, qa_dir, db_path, bg_dir)
    now = int(time.time() * 1000)

    conn = sqlite3.connect(str(db_path))
    conn.execute("PRAGMA foreign_keys = ON")

    s = args.scenario
    if s == "A":
        seed_widgets(conn, 1, 1, now)
    elif s == "B":
        seed_tasks(conn, 100, now)
        seed_widgets(conn, 1, 1, now)
    elif s == "C":
        seed_tasks(conn, 1000, now)
        seed_widgets(conn, 1, 1, now)
    elif s == "D":
        seed_tasks(conn, 5000, now)
        seed_widgets(conn, 1, 1, now)
    elif s == "E":
        seed_tasks(conn, 200, now)
        seed_widgets(conn, 5, 5, now)
    elif s == "F":
        seed_tasks(conn, 200, now)
        seed_widgets(conn, 10, 10, now)
    elif s == "G":
        seed_tasks(conn, 50, now)
        seed_widgets(conn, 1, 1, now)
        seed_notes(conn, 5, now)
    elif s == "H":
        seed_tasks(conn, 200, now)
        a0 = register_bg_asset(conn, bg_dir, 0, now)
        seed_widgets(conn, 5, 5, now, [a0])
    elif s == "I":
        seed_tasks(conn, 200, now)
        assets = [register_bg_asset(conn, bg_dir, i, now) for i in range(5)]
        seed_widgets(conn, 5, 5, now, assets)
    elif s == "J":
        seed_tasks(conn, 200, now)
        seed_widgets(conn, 5, 5, now)
        seed_notes(conn, 5, now)
    elif s == "K":
        seed_tasks(conn, 200, now)
        seed_widgets(conn, 5, 1, now)
    elif s == "L":
        seed_tasks(conn, 200, now)
        seed_widgets(conn, 1, 0, now)
    elif s == "M":
        seed_tasks(conn, 100, now)
        seed_widgets(conn, 1, 1, now)
        seed_presets(conn, 250, now)
    elif s == "combined":
        seed_tasks(conn, 1000, now)
        conn.execute("UPDATE tasks SET reminder_at = ? WHERE id = 'bench-t-0'", (now + 7_200_000,))
        assets = [register_bg_asset(conn, bg_dir, i, now) for i in range(3)]
        seed_widgets(conn, 5, 5, now, assets)
        seed_notes(conn, 3, now, assets)
        conn.execute(
            """
            INSERT INTO focus_sessions (
                id, task_id, task_title_snapshot, session_type, planned_duration_ms,
                actual_focused_ms, paused_duration_ms, cycle_position, status,
                started_at, ended_at, last_state_change_at, updated_at
            ) VALUES (
                'bench-focus-1', 'bench-t-0', 'Benchmark task 0', 'focus', 1500000,
                0, 0, 1, 'running', ?, NULL, ?, ?
            )
            """,
            (now, now, now),
        )
    elif s == "custom":
        seed_tasks(conn, args.tasks, now)
        seed_widgets(conn, max(1, args.widgets), max(1, args.widgets), now)
        if args.notes > 0:
            seed_notes(conn, args.notes, now)
    else:
        raise ValueError(f"Unknown scenario: {s}")

    conn.commit()
    conn.close()


if __name__ == "__main__":
    main()

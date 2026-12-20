"""Verify embedded Windows PE RT_ICON resources match src-tauri/icons/icon.ico."""

from __future__ import annotations

import hashlib
import struct
import sys
from pathlib import Path


def load_ico_frames(ico_path: Path) -> dict[tuple[int, int], bytes]:
    data = ico_path.read_bytes()
    _, ico_type, count = struct.unpack_from("<HHH", data, 0)
    if ico_type != 1 or count == 0:
        raise ValueError(f"Invalid ICO file: {ico_path}")

    frames: dict[tuple[int, int], bytes] = {}
    for i in range(count):
        w, h, _, _, _, _, size, offset = struct.unpack_from("<BBBBHHII", data, 6 + i * 16)
        dims = (w or 256, h or 256)
        frames[dims] = data[offset : offset + size]
    return frames


def extract_pe_icons(exe_path: Path) -> dict[tuple[int, int], bytes]:
    data = exe_path.read_bytes()
    pe_off = struct.unpack_from("<I", data, 0x3C)[0]
    if data[pe_off : pe_off + 4] != b"PE\x00\x00":
        raise ValueError(f"Not a valid PE binary: {exe_path}")

    num_sec = struct.unpack_from("<H", data, pe_off + 6)[0]
    opt_sz = struct.unpack_from("<H", data, pe_off + 20)[0]
    opt_off = pe_off + 24
    magic = struct.unpack_from("<H", data, opt_off)[0]
    dd_off = opt_off + (112 if magic == 0x20B else 96)
    rsrc_rva, _ = struct.unpack_from("<II", data, dd_off + 2 * 8)
    if rsrc_rva == 0:
        raise ValueError(f"No .rsrc section in {exe_path}")

    sec_off = opt_off + opt_sz
    sections: list[tuple[int, int, int]] = []
    for i in range(num_sec):
        s = sec_off + i * 40
        vsz, va, rsz, ra = struct.unpack_from("<IIII", data, s + 8)
        sections.append((va, max(vsz, rsz), ra))

    def rva_to_off(rva: int) -> int:
        for va, sz, ra in sections:
            if va <= rva < va + sz:
                return ra + (rva - va)
        raise ValueError(f"Unmapped RVA {rva:#x} in {exe_path}")

    rsrc_base = rva_to_off(rsrc_rva)

    def parse_dir(off: int) -> list[tuple[int, int]]:
        named, id_cnt = struct.unpack_from("<HH", data, off + 12)
        return [
            struct.unpack_from("<II", data, off + 16 + i * 8)
            for i in range(named + id_cnt)
        ]

    icons: dict[tuple[int, int], bytes] = {}
    for rtype, off1 in parse_dir(rsrc_base):
        if rtype != 3:  # RT_ICON
            continue
        for _, off2 in parse_dir(rsrc_base + (off1 & 0x7FFFFFFF)):
            for _, off3 in parse_dir(rsrc_base + (off2 & 0x7FFFFFFF)):
                data_rva, size, _, _ = struct.unpack_from(
                    "<IIII", data, rsrc_base + (off3 & 0x7FFFFFFF)
                )
                raw_off = rva_to_off(data_rva)
                raw = data[raw_off : raw_off + size]
                if raw[:8] == b"\x89PNG\r\n\x1a\n":
                    w, h = struct.unpack_from(">II", raw, 16)
                elif len(raw) >= 12:
                    w = struct.unpack_from("<i", raw, 4)[0]
                    h = struct.unpack_from("<i", raw, 8)[0] // 2
                else:
                    continue
                icons[(w, h)] = raw
    return icons


def verify_binary(exe_path: Path, expected_frames: dict[tuple[int, int], bytes]) -> None:
    actual = extract_pe_icons(exe_path)
    missing = sorted(set(expected_frames) - set(actual))
    if missing:
        raise AssertionError(
            f"{exe_path} is missing expected Dewdrop icon sizes {missing}. Found: {sorted(actual)}"
        )

    for dims, exp_raw in sorted(expected_frames.items()):
        act_raw = actual[dims]
        if exp_raw[:8] == b"\x89PNG\r\n\x1a\n" and act_raw != exp_raw:
            exp_hash = hashlib.sha256(exp_raw).hexdigest()[:12]
            act_hash = hashlib.sha256(act_raw).hexdigest()[:12]
            raise AssertionError(
                f"{exe_path} icon mismatch at {dims[0]}x{dims[1]}: expected {exp_hash}, got {act_hash}"
            )

    print(
        f"OK: {exe_path.name} embeds all {len(expected_frames)} Dewdrop icon sizes "
        f"({', '.join(f'{w}x{h}' for w, h in sorted(expected_frames))})"
    )


def main() -> int:
    if len(sys.argv) < 3:
        print("Usage: verify-windows-branding.py <icon.ico> <pe-file> [<pe-file> ...]")
        return 2

    ico_path = Path(sys.argv[1])
    expected = load_ico_frames(ico_path)
    for target in sys.argv[2:]:
        verify_binary(Path(target), expected)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

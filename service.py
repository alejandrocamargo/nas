"""
Filesystem service layer — no FastAPI imports.

All public functions raise standard Python exceptions:
  KeyError        → route not found
  PermissionError → path traversal or OS permission denied
  FileNotFoundError / NotADirectoryError / IsADirectoryError → as named
  OSError         → write failure
"""

from __future__ import annotations

import math
import mimetypes
import os
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, AsyncGenerator, Callable, Optional, Tuple

import aiofiles

from config import SHARED_FOLDERS

# ---------------------------------------------------------------------------
# Formatting helpers
# ---------------------------------------------------------------------------

_SIZE_UNITS = ("B", "KB", "MB", "GB", "TB")


def human_size(num_bytes: int) -> str:
    if num_bytes == 0:
        return "0 B"
    exp = min(int(math.log(num_bytes, 1024)), len(_SIZE_UNITS) - 1)
    return f"{num_bytes / (1024 ** exp):.1f} {_SIZE_UNITS[exp]}"


def human_modified(ts: float) -> str:
    return datetime.fromtimestamp(ts, tz=timezone.utc).astimezone().strftime("%Y-%m-%d %H:%M")


# ---------------------------------------------------------------------------
# Path resolution
# ---------------------------------------------------------------------------

def resolve_path(route: str, subpath: str) -> Path:
    """
    Resolve route + subpath to a safe, absolute filesystem path.

    Raises:
        KeyError:        route is not in SHARED_FOLDERS
        PermissionError: subpath attempts directory traversal
    """
    folder = SHARED_FOLDERS.get(route)
    if folder is None:
        raise KeyError(f"Shared folder '{route}' not found")

    base: Path = folder["path"]

    clean = "/".join(
        part for part in subpath.replace("\\", "/").split("/") if part not in ("", ".")
    )

    if ".." in clean.split("/"):
        raise PermissionError("Path traversal not allowed")

    target = (base / clean).resolve()

    try:
        target.relative_to(base)
    except ValueError:
        raise PermissionError("Path traversal not allowed")

    return target


# ---------------------------------------------------------------------------
# Directory listing
# ---------------------------------------------------------------------------

def _file_info(entry: os.DirEntry) -> Optional[dict[str, Any]]:
    try:
        st = entry.stat()
    except OSError:
        return None

    mime, _ = mimetypes.guess_type(entry.name)
    return {
        "name": entry.name,
        "size": st.st_size,
        "size_human": human_size(st.st_size),
        "modified": st.st_mtime,
        "modified_human": human_modified(st.st_mtime),
        "mime": mime or "application/octet-stream",
        "is_dir": entry.is_dir(follow_symlinks=False),
    }


def list_directory(path: Path) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """
    Return (dirs, files) for *path*, each sorted by name.

    Raises:
        PermissionError: OS denies access
    """
    dirs: list[dict] = []
    files: list[dict] = []

    with os.scandir(path) as it:
        for entry in it:
            if entry.name.startswith("."):
                continue
            info = _file_info(entry)
            if info is None:
                continue
            (dirs if info["is_dir"] else files).append(info)

    dirs.sort(key=lambda x: x["name"].lower())
    files.sort(key=lambda x: x["name"].lower())
    return dirs, files


# ---------------------------------------------------------------------------
# File streaming
# ---------------------------------------------------------------------------

CHUNK_SIZE = 1024 * 1024  # 1 MB


async def file_streamer(path: Path, start: int, end: int) -> AsyncGenerator[bytes, None]:
    async with aiofiles.open(path, "rb") as fh:
        await fh.seek(start)
        remaining = end - start + 1
        while remaining > 0:
            chunk = await fh.read(min(CHUNK_SIZE, remaining))
            if not chunk:
                break
            remaining -= len(chunk)
            yield chunk


def parse_range_header(
    range_header: str, file_size: int
) -> Optional[Tuple[int, int]]:
    """
    Parse a ``Range: bytes=...`` header.

    Returns (start, end) clamped to [0, file_size-1], or None if unparseable.
    """
    match = re.fullmatch(r"bytes=(\d*)-(\d*)", range_header.strip())
    if not match:
        return None

    raw_start, raw_end = match.group(1), match.group(2)

    if raw_start == "" and raw_end != "":
        suffix = int(raw_end)
        start = max(file_size - suffix, 0)
        end = file_size - 1
    else:
        start = int(raw_start) if raw_start else 0
        end = int(raw_end) if raw_end else file_size - 1

    start = max(0, min(start, file_size - 1))
    end = max(start, min(end, file_size - 1))
    return start, end


# ---------------------------------------------------------------------------
# File upload
# ---------------------------------------------------------------------------

async def save_file(
    target_dir: Path,
    filename: str,
    read_fn: Callable[..., Any],
) -> str:
    """
    Stream *read_fn* into *target_dir*/*filename*.

    Returns the sanitised filename written to disk.

    Raises:
        ValueError: filename is empty or hidden (starts with '.')
        OSError:    write failure
    """
    safe_name = Path(filename).name
    if not safe_name or safe_name.startswith("."):
        raise ValueError(f"Invalid filename: {filename!r}")

    dest = target_dir / safe_name
    async with aiofiles.open(dest, "wb") as fh:
        while True:
            chunk = await read_fn(CHUNK_SIZE)
            if not chunk:
                break
            await fh.write(chunk)

    return safe_name

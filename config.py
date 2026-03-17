"""
Configuration loading and shared constants.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

import yaml

CONFIG_PATH = Path(__file__).parent / "config.yaml"


def load_config() -> dict[str, Any]:
    with open(CONFIG_PATH, "r", encoding="utf-8") as fh:
        return yaml.safe_load(fh)


CONFIG: dict[str, Any] = load_config()

APP_NAME: str = CONFIG.get("app_name", "NAS")
HOST: str = CONFIG.get("host", "0.0.0.0")
PORT: int = int(CONFIG.get("port", 8000))

SHARED_FOLDERS: dict[str, dict[str, Any]] = {}

for _entry in CONFIG.get("shared_folders", []):
    _route = _entry.get("route", "").strip("/")
    if not _route:
        continue
    _resolved = Path(_entry["path"]).resolve()
    SHARED_FOLDERS[_route] = {
        "name": _entry.get("name", _route),
        "path": _resolved,
        "route": _route,
    }

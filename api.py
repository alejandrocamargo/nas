"""
API router — all /api/* and /files/* endpoints.
"""

from __future__ import annotations

import mimetypes
from pathlib import Path

from typing import List

from fastapi import APIRouter, File, HTTPException, Query, Request, UploadFile
from fastapi.responses import JSONResponse, Response, StreamingResponse

import service
from config import SHARED_FOLDERS

router = APIRouter()


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _http_error(exc: Exception) -> HTTPException:
    """Map service-layer exceptions to HTTPException."""
    if isinstance(exc, KeyError):
        return HTTPException(status_code=404, detail=str(exc))
    if isinstance(exc, PermissionError):
        return HTTPException(status_code=403, detail=str(exc))
    if isinstance(exc, (FileNotFoundError, NotADirectoryError)):
        return HTTPException(status_code=404, detail=str(exc))
    if isinstance(exc, IsADirectoryError):
        return HTTPException(status_code=400, detail="Path is a directory")
    if isinstance(exc, ValueError):
        return HTTPException(status_code=400, detail=str(exc))
    return HTTPException(status_code=500, detail=str(exc))


def _resolve(route: str, subpath: str) -> Path:
    try:
        return service.resolve_path(route, subpath)
    except (KeyError, PermissionError) as exc:
        raise _http_error(exc) from exc


# ---------------------------------------------------------------------------
# Folder listing
# ---------------------------------------------------------------------------

@router.get("/api/folders")
async def api_folders() -> JSONResponse:
    folders = [{"name": v["name"], "route": k} for k, v in SHARED_FOLDERS.items()]
    return JSONResponse({"folders": folders})


# ---------------------------------------------------------------------------
# Directory listing
# ---------------------------------------------------------------------------

@router.get("/api/list")
async def api_list(
    route: str = Query(...),
    subpath: str = Query(default=""),
) -> JSONResponse:
    target = _resolve(route, subpath)

    if not target.exists():
        raise HTTPException(status_code=404, detail="Path not found")
    if not target.is_dir():
        raise HTTPException(status_code=400, detail="Not a directory")

    try:
        dirs, files = service.list_directory(target)
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc

    return JSONResponse({"folders": dirs, "files": files})


# ---------------------------------------------------------------------------
# File serving with Range support
# ---------------------------------------------------------------------------

@router.get("/files/{route}/{subpath:path}")
async def serve_file(
    route: str,
    subpath: str,
    request: Request,
    download: int = Query(default=0),
) -> Response:
    target = _resolve(route, subpath)

    if not target.exists():
        raise HTTPException(status_code=404, detail="File not found")
    if target.is_dir():
        raise HTTPException(status_code=400, detail="Path is a directory")

    file_size = target.stat().st_size
    mime, _ = mimetypes.guess_type(target.name)
    mime = mime or "application/octet-stream"

    if download:
        return StreamingResponse(
            service.file_streamer(target, 0, file_size - 1),
            media_type=mime,
            headers={
                "Content-Disposition": f'attachment; filename="{target.name}"',
                "Content-Length": str(file_size),
            },
        )

    range_header = request.headers.get("range")
    if range_header:
        parsed = service.parse_range_header(range_header, file_size)
        if parsed:
            start, end = parsed
            return StreamingResponse(
                service.file_streamer(target, start, end),
                status_code=206,
                media_type=mime,
                headers={
                    "Content-Range": f"bytes {start}-{end}/{file_size}",
                    "Content-Length": str(end - start + 1),
                    "Accept-Ranges": "bytes",
                    "Content-Disposition": f'inline; filename="{target.name}"',
                },
            )

    return StreamingResponse(
        service.file_streamer(target, 0, file_size - 1),
        media_type=mime,
        headers={
            "Content-Length": str(file_size),
            "Accept-Ranges": "bytes",
            "Content-Disposition": f'inline; filename="{target.name}"',
        },
    )


# ---------------------------------------------------------------------------
# File upload
# ---------------------------------------------------------------------------

@router.post("/api/upload")
async def api_upload(
    route: str = Query(...),
    subpath: str = Query(default=""),
    files: List[UploadFile] = File(...),
) -> JSONResponse:
    target_dir = _resolve(route, subpath)

    if not target_dir.exists():
        raise HTTPException(status_code=404, detail="Path not found")
    if not target_dir.is_dir():
        raise HTTPException(status_code=400, detail="Target is not a directory")

    uploaded: list[str] = []
    for upload in files:
        try:
            name = await service.save_file(target_dir, upload.filename or "", upload.read)
            uploaded.append(name)
        except (ValueError, OSError) as exc:
            raise _http_error(exc) from exc

    return JSONResponse({"uploaded": uploaded})

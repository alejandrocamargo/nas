"""
NAS - Lightweight self-hosted Python file sharing web server.
"""

from __future__ import annotations

from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates

from api import router
from config import APP_NAME, HOST, PORT, SHARED_FOLDERS

# ---------------------------------------------------------------------------
# App setup
# ---------------------------------------------------------------------------

BASE_DIR = Path(__file__).parent

app = FastAPI(title=APP_NAME, docs_url=None, redoc_url=None)
app.mount("/static", StaticFiles(directory=str(BASE_DIR / "static")), name="static")

templates = Jinja2Templates(directory=str(BASE_DIR / "templates"))

app.include_router(router)

# ---------------------------------------------------------------------------
# SPA shell routes
# ---------------------------------------------------------------------------

def _template_context(request: Request) -> dict:
    folders = [{"name": v["name"], "route": k} for k, v in SHARED_FOLDERS.items()]
    return {"request": request, "folders": folders, "app_name": APP_NAME}


@app.get("/", response_class=HTMLResponse)
async def index(request: Request) -> HTMLResponse:
    return templates.TemplateResponse("index.html", _template_context(request))


@app.get("/browse/{full_path:path}", response_class=HTMLResponse)
async def browse_spa(request: Request, full_path: str) -> HTMLResponse:
    """Catch-all SPA route so browser refreshes work on nested paths."""
    return templates.TemplateResponse("index.html", _template_context(request))


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------

if __name__ == "__main__":
    import uvicorn

    uvicorn.run("app:app", host=HOST, port=PORT, reload=False)

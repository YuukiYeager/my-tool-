"""Vercel Serverless Function entrypoint for MyTool FastAPI app."""

from __future__ import annotations

from app.main import app as fastapi_app


async def app(scope, receive, send):
    """Normalize Vercel rewrite path when root '/' arrives as '/api/index(.py)'."""
    if scope.get("type") == "http" and scope.get("path") in ("/api/index", "/api/index.py"):
        scope = dict(scope, path="/", raw_path=b"/")
    await fastapi_app(scope, receive, send)

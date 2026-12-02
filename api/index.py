"""Vercel Serverless Function entrypoint for MyTool FastAPI app."""

from app.main import app

__all__ = ["app"]

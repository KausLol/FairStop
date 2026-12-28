"""Vercel Python serverless entrypoint for the FairStop FastAPI backend."""

from backend.api import app, catalog, rank

app.router.redirect_slashes = False
app.add_api_route("/api/catalog", catalog, methods=["GET"])
app.add_api_route("/api/rank", rank, methods=["POST"])

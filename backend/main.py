"""
Hit-predictor API.
- GET  /lookup?q=<spotify url|uri|id>   ReccoBeats audio-features + track meta
- POST /predict                         run the trained XGBoost classifier
- GET  /                                serve the static frontend
"""
import asyncio
import re
from pathlib import Path

import joblib
import httpx
import pandas as pd
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

ROOT = Path(__file__).resolve().parent
FRONTEND = ROOT.parent / "frontend"
MODEL_PATH = ROOT / "model.pkl"

RECCO = "https://api.reccobeats.com/v1"
SPOTIFY_ID_RE = re.compile(r"([0-9A-Za-z]{22})")

FEATURE_KEYS = (
    "danceability", "energy", "loudness", "speechiness",
    "acousticness", "instrumentalness", "liveness", "valence", "tempo",
)


class Features(BaseModel):
    danceability: float
    energy: float
    loudness: float
    speechiness: float
    acousticness: float
    instrumentalness: float
    liveness: float
    valence: float
    tempo: float
    year: int


app = FastAPI(title="hit/miss")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

_bundle = None


def get_model():
    global _bundle
    if _bundle is None:
        if not MODEL_PATH.exists():
            raise HTTPException(
                status_code=503,
                detail="model.pkl not found. Run `python train.py` in backend/ first.",
            )
        _bundle = joblib.load(MODEL_PATH)
    return _bundle


@app.post("/predict")
def predict(features: Features):
    bundle = get_model()
    model, cols = bundle["model"], bundle["features"]
    row = pd.DataFrame([[getattr(features, c) for c in cols]], columns=cols)
    proba = float(model.predict_proba(row)[0][1])
    return {"probability": proba, "is_hit": proba >= 0.5}


def extract_spotify_id(q: str) -> str | None:
    """Accept a Spotify URL, URI, or raw 22-char base62 id."""
    q = q.strip()
    if not q:
        return None
    if "spotify:track:" in q:
        q = q.split("spotify:track:", 1)[1]
    if "open.spotify.com" in q:
        m = re.search(r"/track/([0-9A-Za-z]{22})", q)
        if m:
            return m.group(1)
    m = SPOTIFY_ID_RE.fullmatch(q)
    if m:
        return m.group(1)
    m = SPOTIFY_ID_RE.search(q)
    return m.group(1) if m else None


@app.get("/lookup")
async def lookup(q: str):
    sid = extract_spotify_id(q)
    if not sid:
        raise HTTPException(
            status_code=400,
            detail="paste a spotify track link or id (22-char)",
        )
    async with httpx.AsyncClient(timeout=12.0) as client:
        try:
            meta_r, feat_r = await asyncio.gather(
                client.get(f"{RECCO}/track", params={"ids": sid}),
                client.get(f"{RECCO}/audio-features", params={"ids": sid}),
            )
        except httpx.HTTPError as e:
            raise HTTPException(status_code=502, detail=f"reccobeats unreachable: {e}")

    if meta_r.status_code != 200 or feat_r.status_code != 200:
        raise HTTPException(status_code=404, detail="track not found on reccobeats")

    meta_items = (meta_r.json() or {}).get("content") or []
    feat_items = (feat_r.json() or {}).get("content") or []
    if not meta_items or not feat_items:
        raise HTTPException(status_code=404, detail="track not found")

    meta, feat = meta_items[0], feat_items[0]
    features = {k: float(feat[k]) for k in FEATURE_KEYS if k in feat and feat[k] is not None}
    artists = [a.get("name") for a in (meta.get("artists") or []) if a.get("name")]
    return {
        "results": [{
            "id": sid,
            "name": meta.get("trackTitle"),
            "artists": artists,
            "year": None,  # reccobeats doesn't return release year
            "features": features,
        }]
    }


if FRONTEND.exists():
    app.mount("/", StaticFiles(directory=str(FRONTEND), html=True), name="static")

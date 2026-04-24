# hit / miss

A minimalist web app that predicts whether a song will chart, using an
XGBoost classifier trained on audio features (danceability, energy, tempo,
year, etc.).

## Stack

- **backend** — FastAPI + XGBoost, with a `/lookup` endpoint that pulls
  audio features from ReccoBeats (free, no-auth Spotify-compatible API)
- **frontend** — single static page (HTML + CSS + JS, no build step)

## Setup

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate            # windows
# source .venv/bin/activate       # mac/linux
pip install -r requirements.txt
```

Place `songs_normalize.csv` (the Kaggle hit-songs dataset) inside `backend/`
and train the model:

```bash
python train.py       # writes model.pkl
```

## Run

```bash
uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

Open <http://127.0.0.1:8000> — the frontend is served by the same process.

## How it works

1. Paste a Spotify track link (or 22-char ID) and press Enter →
   frontend calls `/lookup?q=...` → backend hits
   `api.reccobeats.com/v1/track` + `/v1/audio-features` → returns 0–1 scale
   features matching how the model was trained.
2. Sliders auto-fill. Adjust the year manually (ReccoBeats doesn't return
   release date).
3. Click **predict** → backend runs `model.predict_proba` → frontend
   animates the probability into a giant editorial numeral.

Prefer to skip the lookup? Just dial the sliders manually and predict.

### Why not Tunebat?
Tunebat's JSON endpoint is behind Cloudflare's bot challenge and returns
403 to any server-side request without a real browser session.

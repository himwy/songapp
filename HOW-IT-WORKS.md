# How it works

**COM3107 — Machine Learning Techniques & Applications**
**Project:** Hit-song classifier with a web interface.

This document explains how every part of the project fits together: the
dataset, the model, the API, the lookup service, and the UI.

---

## 1. The problem

Given the audio features of a song, predict whether it will be a "hit" —
defined as having a Spotify popularity score of **≥ 70** (out of 100).

This is a binary classification problem:
- **class 1** — hit (`popularity >= 70`)
- **class 0** — miss (`popularity < 70`)

---

## 2. Dataset

**File:** `backend/songs_normalize.csv` (Kaggle — "Top Hits Spotify from
2000–2019").

Each row is one song, with metadata (title, artist, year) and Spotify's
engineered audio features. We keep ten columns as model inputs:

| Feature            | Range     | Meaning                                 |
| ------------------ | --------- | --------------------------------------- |
| `danceability`     | 0 – 1     | How suitable a track is for dancing     |
| `energy`           | 0 – 1     | Perceived intensity and activity        |
| `loudness`         | dB (≈ −30 – 0) | Average loudness across the track |
| `speechiness`      | 0 – 1     | Presence of spoken word                 |
| `acousticness`     | 0 – 1     | Confidence the track is acoustic        |
| `instrumentalness` | 0 – 1     | Likelihood the track has no vocals      |
| `liveness`         | 0 – 1     | Presence of a live audience             |
| `valence`          | 0 – 1     | Musical positivity / mood               |
| `tempo`            | bpm       | Beats per minute                        |
| `year`             | integer   | Release year                            |

The target `is_hit` is derived from the dataset's own `popularity` column
using the threshold constant `HIT_THRESHOLD = 70` in `train.py`.

---

## 3. Model

**Algorithm:** `XGBClassifier` (gradient-boosted decision trees) from the
`xgboost` package.

**Why XGBoost?**
- Handles mixed-scale numeric features (0–1 ratios alongside raw tempo
  and year) without manual scaling.
- Captures non-linear interactions — "high energy *and* high valence" may
  behave very differently from either alone.
- Strong out-of-the-box performance; minimal tuning needed for a
  course-scale dataset.

**Training pipeline (`backend/train.py`):**

1. Load the CSV with `pandas`.
2. Derive `is_hit` as `(popularity >= 70).astype(int)`.
3. `train_test_split` with `test_size=0.2`, `random_state=42` — 80/20
   split, deterministic.
4. Fit `XGBClassifier(n_estimators=100, random_state=42,
   eval_metric="logloss")`.
5. Report **test accuracy**.
6. Save the trained model and the feature-column order into `model.pkl`
   with `joblib.dump({"model": model, "features": FEATURE_COLS}, …)`.

**Observed accuracy:** ~66% on the held-out test set. The class balance
is imbalanced (most songs are *not* hits even in a hits-dominated
dataset), so accuracy alone is an imperfect metric — probability scores
give a better sense of confidence than the binary label.

---

## 4. Backend API

**Framework:** FastAPI, served by `uvicorn` on
`http://127.0.0.1:8000`.

**File:** `backend/main.py`.

### Endpoints

#### `POST /predict`
Accepts a JSON body matching the `Features` pydantic model (all 10
features, typed). Builds a one-row `pandas.DataFrame` in the exact
column order the model was trained on (read back from `model.pkl`).
Calls `model.predict_proba(row)` and returns:

```json
{ "probability": 0.42, "is_hit": false }
```

Where `is_hit` is simply `probability >= 0.5`.

#### `GET /lookup?q=<spotify-url|id>`
Parses a Spotify track URL, URI, or raw 22-character ID out of the query
string. Fires two parallel requests with `asyncio.gather`:

- `GET https://api.reccobeats.com/v1/track?ids=<id>` — metadata
  (title, artists, popularity, href).
- `GET https://api.reccobeats.com/v1/audio-features?ids=<id>` —
  audio features (same 0–1 scale as Spotify).

Returns a normalized response:
```json
{ "results": [ { "id": "...", "name": "...", "artists": [...],
                 "year": null, "features": { ... } } ] }
```

#### `GET /`
Serves the static frontend (`frontend/index.html`).

### Model loading
`model.pkl` is loaded **lazily** on the first `/predict` call and cached
in a module-level variable. This keeps `uvicorn --reload` fast. If the
file is missing, the endpoint returns a 503 asking you to run
`python train.py` first.

### CORS
`allow_origins=["*"]` for local development. Tighten before deploying.

---

## 5. Why ReccoBeats (and not Tunebat or Spotify)?

We originally planned to use **Tunebat's** JSON API. It's undocumented
but widely used — however, `api.tunebat.com` now sits behind Cloudflare's
bot challenge, which returns **HTTP 403 "Just a moment…"** to any
server-side request without a real browser session. We verified this
against our own Python client.

**Spotify's** `audio-features` endpoint was deprecated for new API
consumers in late 2024.

**ReccoBeats** (`api.reccobeats.com`) is a free, no-auth service that
returns Spotify-compatible audio features keyed by Spotify track ID.
The tradeoff is there's no free-text search — you must supply a Spotify
ID — which is why the UI asks for a pasted link instead of a song name.

---

## 6. Frontend

**Stack:** plain HTML + CSS + JavaScript. No build step, no framework.

**Files:**
- `frontend/index.html` — markup (two stages: idle and result).
- `frontend/styles.css` — type, layout, animation.
- `frontend/app.js` — state, event handlers, fetches.

### Design language
Editorial-minimalist. Inspired by print magazines:
- **Type:** *Fraunces* (variable serif) paired with *JetBrains Mono*
  for numerics and labels.
- **Palette:** cream paper (`#f3efe6`) / ink (`#0e0e0c`) / one accent
  (`#e44d26`).
- **Texture:** a pure-CSS SVG film-grain overlay for depth.
- **Layout:** single narrow column (max 680px), hairline rules instead
  of boxes, generous vertical rhythm.
- **Hero moment:** the prediction result — a huge italic Fraunces
  numeral that counts up from 0 to the predicted percentage.

### State flow
1. **Idle stage** — input, loaded-track chip (when populated), ten range
   sliders, predict / reset buttons.
2. **Lookup** — paste a Spotify link → `fetch('/lookup?q=…')` → sliders
   auto-fill → a subtle "loaded" chip appears with the track title and
   artists.
3. **Predict** — on click, gather slider values into a JSON body → POST
   `/predict` → animate the returned probability into the result view.
4. **Result stage** — giant numeral, "HIT" or "MISS" verdict (colored
   accent for hit), one-line subject describing the outcome, a "try
   another" button returning to idle.

### Why sliders (and not locked inputs)?
Two reasons. First, a user can still predict **manually** when they
don't have a Spotify link, which matters because the lookup can fail
(network, track not in ReccoBeats' index, invalid ID). Second,
tweaking a feature after loading a real track and re-predicting is a
pedagogically useful exercise — it makes the model's decision boundary
*felt* rather than abstract.

### Why no free-text search?
See §5. The model's input schema (0–1 audio features) requires either
a pre-computed catalog or direct access to Spotify's audio engine;
neither is available to a server without auth, and scraping Tunebat is
now blocked by Cloudflare.

---

## 7. End-to-end data flow

```
┌────────────┐   paste link   ┌───────────────┐   GET /lookup
│  Browser   │──────────────▶ │  FastAPI      │──────────────▶ ReccoBeats
│ (app.js)   │◀────────────── │  main.py      │◀────────────── (track + AF)
└────────────┘   features     └───────────────┘
      │ sliders auto-fill
      │ user clicks "predict"
      ▼
┌────────────┐  POST /predict ┌───────────────┐
│  Browser   │──────────────▶ │  FastAPI      │
│            │◀────────────── │  XGBoost .pkl │
└────────────┘   probability  └───────────────┘
      │
      ▼
  big italic 72%, verdict "HIT"
```

---

## 8. Running it

```bash
cd backend
pip install -r requirements.txt
python train.py                 # writes model.pkl (needs songs_normalize.csv)
python -m uvicorn main:app --reload --port 8000
```

Then open <http://127.0.0.1:8000>.

---

## 9. Limits & honest caveats

- **Accuracy (~66%)** is above random but well below production quality.
  The dataset is small and already biased toward hits.
- **Class imbalance** — an *accuracy* score hides per-class
  performance. A next step would be precision/recall/F1 per class and a
  confusion matrix.
- **Threshold** — the hit definition (popularity ≥ 70) is a blunt
  cutoff. Treating popularity as a regression target would be more
  informative.
- **Temporal drift** — the training set is 2000–2019. A 2025 track may
  sit in feature space the model has never seen.
- **Lookup coverage** — ReccoBeats has broad but not total Spotify
  coverage; a 404 from `/lookup` just means manual entry is required.

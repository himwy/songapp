const API = location.port === "8000" ? "" : "http://127.0.0.1:8000";

const FEATURES = [
  { key: "danceability",    label: "Danceability",   hint: "0 — 1",    min: 0,    max: 1,    step: 0.01, default: 0.70 },
  { key: "energy",          label: "Energy",         hint: "0 — 1",    min: 0,    max: 1,    step: 0.01, default: 0.72 },
  { key: "loudness",        label: "Loudness",       hint: "dB",       min: -30,  max: 0,    step: 0.1,  default: -6.0 },
  { key: "speechiness",     label: "Speechiness",    hint: "0 — 1",    min: 0,    max: 1,    step: 0.01, default: 0.08 },
  { key: "acousticness",    label: "Acousticness",   hint: "0 — 1",    min: 0,    max: 1,    step: 0.01, default: 0.20 },
  { key: "instrumentalness",label: "Instrumentalness",hint:"0 — 1",    min: 0,    max: 1,    step: 0.01, default: 0.00 },
  { key: "liveness",        label: "Liveness",       hint: "0 — 1",    min: 0,    max: 1,    step: 0.01, default: 0.15 },
  { key: "valence",         label: "Valence",        hint: "mood",     min: 0,    max: 1,    step: 0.01, default: 0.55 },
  { key: "tempo",           label: "Tempo",          hint: "bpm",      min: 40,   max: 220,  step: 1,    default: 118  },
  { key: "year",            label: "Year",           hint: "released", min: 1960, max: 2030, step: 1,    default: 2020 },
];

const $ = (s) => document.querySelector(s);
const stageIdle   = $("#stage-idle");
const stageResult = $("#stage-result");
const slidersEl   = $("#sliders");
const loadedEl    = $("#loaded");
const qEl         = $("#q");
const hintEl      = $("#search-hint");
const statusEl    = $("#status");

let selectedSubject = null;

function fmt(key, v) {
  if (key === "year" || key === "tempo") return String(Math.round(v));
  if (key === "loudness") return v.toFixed(1);
  return Number(v).toFixed(2);
}

function buildSliders() {
  slidersEl.innerHTML = "";
  FEATURES.forEach(f => {
    const row = document.createElement("div");
    row.className = "row";
    row.innerHTML = `
      <div class="lbl">${f.label}<em>${f.hint}</em></div>
      <input type="range" min="${f.min}" max="${f.max}" step="${f.step}" value="${f.default}" data-key="${f.key}" />
      <div class="val" data-val="${f.key}">${fmt(f.key, f.default)}</div>
    `;
    slidersEl.appendChild(row);
    const input = row.querySelector("input");
    const val = row.querySelector(".val");
    input.addEventListener("input", () => {
      val.textContent = fmt(f.key, parseFloat(input.value));
    });
  });
}

function readFeatures() {
  const out = {};
  slidersEl.querySelectorAll("input[type=range]").forEach(el => {
    const k = el.dataset.key;
    out[k] = k === "year" || k === "tempo" ? parseInt(el.value, 10) : parseFloat(el.value);
  });
  return out;
}

function applyFeatures(features) {
  slidersEl.querySelectorAll("input[type=range]").forEach(el => {
    const k = el.dataset.key;
    if (features[k] != null) {
      el.value = features[k];
      const val = slidersEl.querySelector(`[data-val="${k}"]`);
      if (val) val.textContent = fmt(k, parseFloat(el.value));
    }
  });
}

function setStatus(text, active = false) {
  statusEl.textContent = text;
  statusEl.classList.toggle("active", active);
}

/* ---------- spotify lookup ---------- */
const SPOTIFY_PAT = /[0-9A-Za-z]{22}/;

qEl.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    runLookup(qEl.value);
  }
});
qEl.addEventListener("paste", () => {
  setTimeout(() => {
    const v = qEl.value.trim();
    if (SPOTIFY_PAT.test(v)) runLookup(v);
  }, 0);
});

async function runLookup(q) {
  q = q.trim();
  if (!q) return;
  setStatus("lookup", true);
  hintEl.textContent = "loading…";
  try {
    const r = await fetch(`${API}/lookup?q=${encodeURIComponent(q)}`);
    if (!r.ok) {
      const j = await r.json().catch(() => ({ detail: "lookup failed" }));
      hintEl.textContent = j.detail || "not found";
      loadedEl.classList.add("hidden");
      return;
    }
    const j = await r.json();
    const it = (j.results || [])[0];
    if (!it) {
      hintEl.textContent = "not found";
      loadedEl.classList.add("hidden");
      return;
    }
    applyFeatures(it.features || {});
    selectedSubject = { name: it.name, artists: (it.artists || []).join(", ") };
    renderLoaded(it);
    hintEl.textContent = "loaded ✓";
    setTimeout(() => { hintEl.textContent = ""; }, 1600);
  } catch (e) {
    hintEl.textContent = "network error";
  } finally {
    setStatus("ready");
  }
}

function renderLoaded(it) {
  const artists = (it.artists || []).join(", ");
  loadedEl.innerHTML = `
    <span class="tag">loaded</span>
    <div class="title">${escapeHtml(it.name || "—")}<em>${escapeHtml(artists)}</em></div>
    <button class="drop" aria-label="clear">clear ×</button>
  `;
  loadedEl.classList.remove("hidden");
  loadedEl.querySelector(".drop").addEventListener("click", () => {
    loadedEl.classList.add("hidden");
    loadedEl.innerHTML = "";
    qEl.value = "";
    selectedSubject = null;
  });
}

function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;",
  }[c]));
}

/* ---------- predict ---------- */
$("#predict-btn").addEventListener("click", doPredict);
$("#reset-btn").addEventListener("click", () => {
  FEATURES.forEach(f => {
    const el = slidersEl.querySelector(`input[data-key="${f.key}"]`);
    el.value = f.default;
    el.dispatchEvent(new Event("input"));
  });
  qEl.value = "";
  loadedEl.classList.add("hidden");
  loadedEl.innerHTML = "";
  hintEl.textContent = "";
  selectedSubject = null;
});
$("#again-btn").addEventListener("click", () => {
  stageResult.classList.add("hidden");
  stageIdle.classList.remove("hidden");
  stageIdle.style.animation = "none";
  requestAnimationFrame(() => { stageIdle.style.animation = ""; });
});

async function doPredict() {
  setStatus("predicting", true);
  const features = readFeatures();
  try {
    const r = await fetch(`${API}/predict`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(features),
    });
    if (!r.ok) {
      const j = await r.json().catch(() => ({ detail: "error" }));
      alert(j.detail || "prediction failed");
      setStatus("error");
      return;
    }
    const { probability, is_hit } = await r.json();
    showResult(probability, is_hit);
  } catch (e) {
    alert("network error — is the backend running?");
    setStatus("error");
  } finally {
    setStatus("ready");
  }
}

function showResult(p, isHit) {
  const pct = Math.round(p * 100);
  stageIdle.classList.add("hidden");
  stageResult.classList.remove("hidden");

  const num = $("#result-num");
  animateNumber(num, 0, pct, 900);

  $("#result-verdict").textContent = isHit ? "HIT" : "MISS";
  $("#result-verdict").style.color = isHit ? "var(--accent)" : "var(--ink)";
  $("#result-eyebrow").textContent = isHit ? "verdict — chartable" : "verdict — skippable";

  let sub;
  if (selectedSubject) {
    sub = `<b>${escapeHtml(selectedSubject.name)}</b> <span>by ${escapeHtml(selectedSubject.artists)}</span> has a ${pct}% chance of crossing the popularity threshold.`;
  } else {
    sub = `Based on the features you entered, this track has a ${pct}% chance of crossing the popularity threshold.`;
  }
  $("#result-subject").innerHTML = sub;
}

function animateNumber(el, from, to, duration) {
  const start = performance.now();
  el.classList.add("counting");
  function tick(now) {
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    const v = Math.round(from + (to - from) * eased);
    el.textContent = String(v).padStart(2, "0");
    if (t < 1) requestAnimationFrame(tick);
    else el.classList.remove("counting");
  }
  requestAnimationFrame(tick);
}

/* ---------- init ---------- */
buildSliders();
setStatus("ready");

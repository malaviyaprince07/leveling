<p align="center">
  <img src="docs/assets/levelup-readme-hero.svg" alt="Leveling — Offline-First AI Gym Companion" width="100%" />
</p>

<h1 align="center">Leveling</h1>

<p align="center">
  <strong>An offline-first, privacy-first gym, nutrition, and habit companion powered by GymTrainerAi.</strong>
</p>

<p align="center">
  <img alt="Offline First" src="https://img.shields.io/badge/Offline--First-Pyodide%20%2B%20SQLite-111827?style=flat-square" />
  <img alt="Frontend" src="https://img.shields.io/badge/UI-React%2018%20%2B%20Vite%20%2B%20Tailwind-1f2937?style=flat-square" />
  <img alt="Mobile" src="https://img.shields.io/badge/Mobile-Capacitor%20Android%20%2F%20iOS-0f766e?style=flat-square" />
  <img alt="Python Core" src="https://img.shields.io/badge/Core-Python%203.10%2B%20%2B%20FastAPI-1d4ed8?style=flat-square" />
  <img alt="License" src="https://img.shields.io/badge/License-MIT-15803d?style=flat-square" />
</p>

---

## Highlights

- **Offline-first by default:** Workouts, habits, food logs, body measurements, and coaching logic all run directly on the device — zero account or cloud prompt sharing required.
- **Built for real gym sessions:**
  - Live **Rest Timer** (`60s` / `90s` / `120s` + vibration feedback)
  - Automatic **Screen Wake Lock** during active workouts
  - One-tap **Repeat Last Workout** pre-filled with your previous weights
  - **Weekly consistency, weighted volume, and PR / best-lift** summary on Home
  - **30-day weight trend SVG chart** (adults only, lightweight, zero extra chart libraries)
- **Indian-diet-friendly nutrition tracking:** Quick-add **water (`+250 ml`)** and **protein (`+20 g`, adults only)** right from Home, plus diet-compatible lookups (`veg`, `vegan`, `nonveg` — dal, roti, paneer, soy chunks, tofu, eggs, chicken, fish).
- **IndexedDB media storage:** Progress photos live in `IndexedDB` (`src/lib/photoStore.js`) instead of `localStorage`, preventing browser `~5–10 MB` quota errors.
- **GymTrainerAi coaching engine:**
  - **24 exercises** with specific beginner form cues (bench press, deadlift, squat, rows, lat pulldown, plank, lunges, etc.)
  - Pre-owned trainer answers for warm-ups, rest intervals, progressive overload, DOMS/soreness, hydration, fat loss, muscle building, splits, deloads, and missed workouts
  - **3-layer local memory & diet-safe retrieval** (`coach_memory.py`)
  - **Safe action validator** (`coach_actions.py`) for structured `Apply / Edit / Dismiss` plan suggestions
  - **Optional on-device local language model** (LiteRT int4 on Android `~347 MB`, ONNX WebGPU on web `~570 MB`) — **0 MB extra** when using the default offline coach
- **Conservative safety rules:** Teen (`<18`) calorie/macro/creatine restrictions, red-flag symptom emergency fallbacks, diet compatibility checks, and prompt-injection routing.
- **Mobile-first across devices:** Safe-area insets (notches & home bars), `100dvh` layouts, `16px` mobile inputs to avoid iOS zoom, centered tablet/desktop containers, and `levelup-shell-v2` service worker with network-first `/pyodide/` caching.

---

## Architecture

```mermaid
flowchart TD
    UI["React 18 + Vite + Tailwind (Mobile-first PWA / Capacitor)"]
    UI --> PY["Pyodide Runtime + Python Core (levelup_core)"]
    UI --> IDB["IndexedDB Photo Store (src/lib/photoStore.js)"]
    UI --> OPT["Optional On-Device Model (LiteRT / WebGPU)"]

    subgraph Core["Python Core (Offline & FastAPI)"]
      DB["SQLite Repository + Legacy Migrations"]
      COACH["GymTrainerAi Coach + 24 Exercise Cues"]
      MEM["3-Layer Memory & Diet-Safe RAG"]
      ACT["Safe Action Validator (Apply / Edit / Dismiss)"]
      POL["Safety, Teen (<18), & Notification Policies"]
    end

    PY --> Core
```

| Layer | Path | Purpose |
| :--- | :--- | :--- |
| **UI & Pages** | `src/pages/` | Home (`Dashboard`), Train (`Gym`), Fuel (`Nutrition`), Coach (`ChatRoom`), Profile, Settings, Onboarding |
| **Photo Store** | `src/lib/photoStore.js` | Zero-dependency IndexedDB blob storage for progress photos |
| **Python Core** | `python/levelup_core/` | Coach logic, 3-layer memory, action validator, nutrition/training math, catalogs, SQLite repository |
| **ML Pipeline** | `python/ml/` | Dataset schema, leakage validator, QLoRA fine-tuning (`train_qlora.py`), Base vs. Fine-tuned eval (`evaluate_model.py`), Colab notebook |
| **Android / iOS** | `android/`, `ios/` | Capacitor native wrappers |
| **APK Builder** | `.github/workflows/android-apk.yml` | Automated cloud debug APK build on GitHub Actions |

---

## Quick Start

### Web / PWA (Local)

Requirements: **Node.js 20+** and **pnpm 10+**.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Build production bundle (`dist/`):

```sh
pnpm build
pnpm preview
```

> **Bundle size note:** `node_modules` (~707 MB) is dev-only and never shipped. The production `dist/` folder is **~40 MB** (~1.5 MB app JS/CSS + Pyodide WASM + ONNX web runtime). The optional local neural model is separate (`~347 MB` Android / `~570 MB` Web).

### Optional Local Python API

```sh
python3 -m venv python/.venv
source python/.venv/bin/activate
python -m pip install -e "./python[dev]"
pnpm dev:python
```

### Android APK

- **Automatic cloud build (recommended):** Go to the **Actions** tab on GitHub → select **Build Android APK** → download the `leveling-debug-apk` artifact.
- **Local build** *(requires Java JDK 17+ and Android SDK)*:

```sh
pnpm android:apk
```

---

## Testing & Verification

```sh
# Python unit tests (47 tests: safety, memory, actions, DB migrations, API routes)
PYTHONPATH=python python3 -m pytest python/tests -q

# Coach policy regression evaluation (11 cases / 40 checks)
PYTHONPATH=python python3 python/evaluate_coach.py

# Frontend unit tests
pnpm test

# Production build
pnpm build
```

---

## Fine-Tuning Your Own Model (`python/ml/`)

The app ships with a complete, reproducible QLoRA fine-tuning and evaluation pipeline under `python/ml/`:

- `python/ml/data/schema.json` — JSON Schema for `train` / `val` / held-out `eval` splits
- `python/ml/data/seed_examples.jsonl` — 20 validated starter records (expand to 1,000–3,000 before production training)
- `python/ml/validate_dataset.py` — Schema, split, leakage, and SHA-256 validator
- `python/ml/train_qlora.py` — QLoRA fine-tuning script with optional `--merge`
- `python/ml/evaluate_model.py` — Real-model evaluation and `--compare` Base vs. Fine-tuned Markdown report
- `python/ml/train_gymtrainer_ai_colab.ipynb` — 1-click Google Colab (free T4 GPU) training notebook

---

## Model Transparency & Attribution

- The default offline coach is **deterministic Python logic** (`0 MB` extra download).
- Optional on-device generative inference uses a quantized derivative of **`Qwen/Qwen3-0.6B`** (**Apache 2.0**). This project does **not** claim to have pretrained a foundation model from scratch.
- **All chat prompts stay on the user's device.**
- See [`CLOUD_LAUNCH_PLAN.md`](CLOUD_LAUNCH_PLAN.md) before enabling any future cloud accounts or remote AI.

---

## Current Limits

- Login is a **local profile prototype**, not server-side authentication.
- Photo-assisted food logging is manual (no vision model).
- Educational fitness guidance only — not medical, dietetic, or diagnostic care.

---

## License

Licensed under the [MIT License](LICENSE). Optional base model weights remain subject to their upstream Apache 2.0 license.

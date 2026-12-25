<p align="center">
  <img src="docs/assets/levelup-readme-hero.svg" alt="Leveling — Offline-First AI Gym Companion" width="100%" />
</p>

<h1 align="center">Leveling</h1>

<p align="center">
  <strong>A 100% free, offline-first gym, nutrition, and habit companion powered by GymTrainerAi &amp; Supabase.</strong>
</p>

<p align="center">
  <a href="https://github.com/malaviyaprince07/leveling/releases/download/v1.0.3/app-debug.apk">
    <img alt="Download APK v1.0.3" src="https://img.shields.io/badge/Download-Android%20APK%20v1.0.3%20(104.7%20MB)-15803d?style=for-the-badge&logo=android&logoColor=white" />
  </a>
</p>

<p align="center">
  <img alt="Offline First" src="https://img.shields.io/badge/Offline--First-Pyodide%20%2B%20SQLite-111827?style=flat-square" />
  <img alt="Cloud Sync" src="https://img.shields.io/badge/Auth%20%26%20Sync-Supabase%20PostgreSQL%20%2B%20RLS-3ecf8e?style=flat-square" />
  <img alt="Frontend" src="https://img.shields.io/badge/UI-React%2018%20%2B%20Vite%20%2B%20Tailwind-1f2937?style=flat-square" />
  <img alt="Tests" src="https://img.shields.io/badge/Tests-47%20pytest%20%7C%2048%20vitest%20passing-15803d?style=flat-square" />
  <img alt="License" src="https://img.shields.io/badge/License-MIT-1d4ed8?style=flat-square" />
</p>

---

## Highlights

- **100% Free — No Paywalls, No Ads:** Every feature is unlocked for every user out of the box.
- **Offline-First + Free Cloud Sync:** Works completely offline in airplane mode using local SQLite (via Pyodide) + IndexedDB. When connected, **Supabase Auth & PostgreSQL (with Row-Level Security)** syncs user accounts, `profiles`, `workouts`, `food_logs`, and `body_stats`.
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
  - **Optional on-device local language model** downloaded on demand (`~347 MB` Android / `~570 MB` Web) — **0 MB extra** with the default offline coach
- **Conservative safety rules:** Teen (`<18`) calorie/macro/creatine restrictions, red-flag symptom emergency fallbacks, diet compatibility checks, and prompt-injection routing.
- **Mobile-first across devices:** Safe-area insets (notches & home bars), `100dvh` layouts, `16px` mobile inputs to avoid iOS zoom, centered tablet/desktop containers, and `levelup-shell-v2` service worker with network-first `/pyodide/` caching.

---

## Architecture

```mermaid
flowchart TD
    UI["React 18 + Vite + Tailwind (Mobile-first PWA / Capacitor)"]
    UI --> PY["Pyodide Runtime + Python Core (levelup_core)"]
    UI --> IDB["IndexedDB Photo Store (src/lib/photoStore.js)"]
    UI --> SB["Supabase Auth + PostgreSQL (RLS Cloud Sync)"]
    UI --> OPT["Optional On-Device Model (On-Demand Download)"]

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
| **UI & Pages** | `src/pages/` | Home (`Dashboard`), Train (`Gym`), Fuel (`Nutrition`), Coach (`ChatRoom`), Login, Profile, Settings, Onboarding |
| **Cloud Auth & Sync** | `src/lib/supabase.js`, `src/lib/cloudSync.js`, `supabase/schema.sql` | Supabase Auth + offline-first sync for `profiles`, `workouts`, `food_logs`, `body_stats` with RLS |
| **Photo Store** | `src/lib/photoStore.js` | Zero-dependency IndexedDB blob storage for progress photos |
| **Python Core** | `python/levelup_core/` | Coach logic, 3-layer memory, action validator, nutrition/training math, catalogs, SQLite repository |
| **ML Pipeline** | `python/ml/` | Dataset schema, leakage validator, QLoRA fine-tuning, Base vs. Fine-tuned eval, Colab T4 notebook |
| **Android / iOS** | `android/`, `ios/` | Capacitor native wrappers |
| **CI/CD** | `.github/workflows/android-apk.yml` | Automated cloud APK build (plus signed Play Store `.aab` job when keystore secrets are configured) |

---

## Download & Quick Start

### Install Android APK (Latest: `v1.0.3`)
- **Direct download (`104.67 MB`):** [`app-debug.apk`](https://github.com/malaviyaprince07/leveling/releases/download/v1.0.3/app-debug.apk)
- **All releases:** [GitHub Releases](https://github.com/malaviyaprince07/leveling/releases/tag/v1.0.3)

### Run Web / PWA Locally

Requirements: **Node.js 20+** and **pnpm 10+**.

```sh
pnpm install --frozen-lockfile
cp .env.example .env   # optional: add your Supabase URL + publishable key
pnpm dev
```

Build production bundle (`dist/`):

```sh
pnpm build
pnpm preview
```

### Enable Supabase Cloud Auth & Sync (Free Tier)
1. Create a free project at [supabase.com](https://supabase.com).
2. Run [`supabase/schema.sql`](supabase/schema.sql) inside **SQL Editor → New query**.
3. Copy your **Project URL** and **Publishable / `anon` key** into `.env` (never commit `.env` or any `secret` / `service_role` key):
   ```env
   VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
   VITE_SUPABASE_ANON_KEY=YOUR_PUBLISHABLE_KEY
   ```

---

## Testing & Stress-Test Results

```sh
PYTHONPATH=python python3 -m pytest python/tests -q   # 47/47 passed
PYTHONPATH=python python3 python/evaluate_coach.py     # 11/11 cases, 40/40 checks
pnpm test                                              # 48/48 passed (8 test files)
pnpm build                                             # clean production bundle
```

| Local Stress Benchmark | Result |
| :--- | :--- |
| **1,000 workout writes** (SQLite/repo) | `3.1 ms` avg write (`1,000/1,000` stored) |
| **365 body-stat writes** | `0.86 ms` avg write |
| **500 mixed Coach + Memory + Action calls** | `0` errors · `0` safety failures · `0.97 ms` avg · `1.34 ms` p95 · `1,027 req/s` |
| **Supabase RLS security test** | Unauthenticated write to `food_logs` blocked (`permission denied`) |

---

## Fine-Tuning Your Own Model (`python/ml/`)

- `python/ml/data/schema.json` — JSON Schema for `train` / `val` / held-out `eval` splits
- `python/ml/data/seed_examples.jsonl` — 20 validated starter records (expand to 1,000–3,000 before production training)
- `python/ml/validate_dataset.py` — Schema, split, leakage, and SHA-256 validator
- `python/ml/train_qlora.py` — QLoRA fine-tuning script with optional `--merge`
- `python/ml/evaluate_model.py` — Real-model evaluation and `--compare` Base vs. Fine-tuned table
- `python/ml/train_gymtrainer_ai_colab.ipynb` — 1-click Google Colab (free T4 GPU) training notebook

---

## Model Transparency & Attribution

- The default offline coach is **deterministic Python logic** (`0 MB` extra download).
- Optional on-device generative inference uses a quantized derivative of **`Qwen/Qwen3-0.6B`** (**Apache 2.0**). This project does **not** claim to have pretrained a foundation model from scratch.
- **All chat prompts stay on the user's device.**

---

## Current Limits & Play Store Next Steps

- Current GitHub release is an unsigned **debug APK** (`v1.0.3`). To submit to Google Play, add the 4 release keystore secrets (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`) so the workflow outputs a signed **`app-release.aab`**, complete Play Store Data Safety / Health Apps forms, and run your 14-day closed test.
- Photo-assisted food logging is manual (no vision model).
- Educational fitness guidance only — not medical, dietetic, or diagnostic care.

---

## License

Licensed under the [MIT License](LICENSE). Optional base model weights remain subject to their upstream Apache 2.0 license.

# Lookout20

A quiet desktop companion for the **20-20-20 rule**: every 20 minutes of screen time, your pet gently wakes up, chimes, and asks you to look at something 20 feet away for 20 seconds.

Built with Electron + TypeScript + React. Windows, macOS, and Linux. No account, no cloud. Optional camera awareness runs **100% on-device** using MediaPipe — no frame is ever saved, recorded, or uploaded.

---

## Features

- **Timestamp-accurate 20-20-20 timer**: `WORKING → ALERT → BREAK_COUNTDOWN → HAPPY → WORKING`, resilient to laptop sleep/wake.
- **Corner-aware transparent pet overlay**: frameless, always-on-top, non-focus-stealing, click-through outside interactive elements, draggable across displays, with an accessible hover/right-click action dock.
- **Four expressive built-in pets**: **Mochi** (cat), **Biscuit** (dog), **Bloop** (blob), and **Bolt** (robot) with functional gaze/blink expressions and motion presets.
- **Custom avatars & packs**: PNG, JPG, WebP, GIF, APNG, SVG, single-image import, or pack folders with `avatar.json` and per-state artwork.
- **Minimal Preferences & first-run onboarding**: 3-step setup guide, rhythm presets (`20-20-20 Classic`, `Deep Focus`, `Gentle`), live pet/bubble preview stage, message editor with `{name}`, `{streak}`, and `{seconds}` placeholders, and shareable daily streak cards.
- **Optional on-device camera awareness (off by default)**:
  - Bundled **MediaPipe `FaceLandmarker`** (WASM + `face_landmarker.task` served offline via `lookout20-model://`, zero runtime network calls).
  - **Presence auto-pause**: pauses work when you step away past your threshold and auto-resumes when you return.
  - **3D head-pose + eye-gaze break verification**: detects looking away *above or past* the monitor, holds the countdown briefly while you stay focused on the screen, and fails open if camera access is unavailable.
  - **Blink-rate monitoring**: tracks blinks per minute via `eyeBlinkLeft`/`eyeBlinkRight` blendshapes and sends a gentle slow-blink nudge during deep focus stretches.
  - **Neutral-posture calibration**: live SVG reticle in Settings → *Camera* to calibrate your natural head angle.

---

## Quick start

```bash
npm install
npm run fetch:models   # optional: re-download MediaPipe model & copy WASM runtime
npm run dev            # Electron + Vite with hot reload
```

Other scripts:

```bash
npm run build          # compile main, preload, and all renderer windows
npm start              # preview the production build
npm run typecheck      # strict TypeScript for node + web
npm test               # vitest unit tests
npm run icons          # regenerate build/icon.png, build/icon.ico, resources/tray.png
npm run dist           # build installers for the current OS (electron-builder)
```

Installers are written to `release/`: NSIS (Windows), DMG (macOS), AppImage + `.deb` (Linux). Public test builds are unsigned (Windows SmartScreen / macOS Gatekeeper may show a first-run prompt until code signing is configured).

Smoke verification commands:

```powershell
$env:LOOKOUT20_SMOKE="1"; npx electron-vite preview      # full app + MediaPipe load check
$env:LOOKOUT20_SMOKE="pause"; npx electron-vite preview  # synthetic away -> pause -> resume sim
$env:LOOKOUT20_SMOKE="nudge"; npx electron-vite preview  # synthetic break hold -> nudge -> release sim
```

---

## Architecture

```text
src/
  main/                 Electron main process
    index.ts            windows, tray, IPC, positioning, protocol handlers
    timer.ts            pure timestamp-driven state machine (unit tested)
    store.ts            debounced, atomic JSON settings store
    avatars.ts          pack validation + custom avatar storage
  preload/
    index.ts            typed contextBridge API (contextIsolation on)
    vision.ts           hidden vision window bridge
  renderer/
    pet/                transparent corner pet overlay (React)
    settings/           minimal preferences shell, onboarding, camera calibration, share card
    vision/             hidden MediaPipe FaceLandmarker window
    shared/             SVG pets, thin SVG icons, motion CSS, Web Audio chimes
  shared/               types, defaults, built-in messages, IPC channels
scripts/                fetch-vision-models.mjs, generate-icons.mjs
resources/models/       bundled MediaPipe task & WASM runtime
tests/                  unit tests for TimerEngine, SettingsStore, and AvatarManager
examples/sunny-pack/    sample custom avatar pack
```

---

## Privacy promise

- Camera awareness is **off by default** and only starts after you opt in.
- When enabled, frames live strictly in memory inside a hidden window with no network access (`connect-src 'self' lookout20-model: blob: data:`). Nothing is ever written to disk, recorded, or uploaded.
- Settings, custom avatars, and daily break stats stay locally in your OS app-data directory. No accounts, analytics, or telemetry.

---

## Avatar packs

A pack is a folder containing `avatar.json` and image files (see [`examples/sunny-pack`](examples/sunny-pack)).

- Supported formats: PNG, JPG/JPEG, WebP, GIF/APNG, SVG (max 5 MB per file, max 60 images / 25 MB per pack).
- Files are validated against path traversal and served as `<img>` assets via `lookout20-avatar://`, never executed.

---

## Contributing & Testing

Contributions, bug reports, and public testing feedback are welcome! Please open an issue or pull request against `main` (`npm run typecheck`, `npm test`, and `npm run build` must pass in CI).

## License & Brand Notice

- **License**: Licensed under the **GNU General Public License v3.0 or later (`GPL-3.0-or-later`)** — see [LICENSE](LICENSE). If you copy, modify, or distribute Lookout20 or derivative works, your distributed source code must remain open source under GPLv3.
- **Brand**: The `Lookout20` name and brand assets identify the official project. Forks or modified builds should choose a distinct name and must not imply official endorsement.

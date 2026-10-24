# BlinkBuddy

A cute desktop companion for the **20-20-20 rule**: every 20 minutes of screen time, your pet wakes up, chimes, and asks you to look at something 20 feet away for 20 seconds.

Built with Electron + TypeScript + React. Windows, macOS, and Linux. No account, no cloud. Presence detection (V2) processes the camera **entirely on-device** — no frame is ever saved, recorded, or uploaded.

---

## What’s implemented (MVP + V2 camera, PRD build order steps 1–5)

- **Tray-first timer app** with a timestamp-accurate 20-20-20 state machine.
- **Corner pet window**: frameless, transparent, always-on-top, no taskbar icon, never steals focus, and ignores mouse clicks everywhere except on the pet and its buttons.
- **Speech bubbles** with editable, per-avatar messages and `{name}`, `{streak}`, `{seconds}` placeholders.
- **20 second countdown** with a progress ring, big seconds counter, snooze, skip, restart, and a happy finish animation.
- **System tray** menu: status, start break, pause/resume, snooze 5 min, skip, settings, reset timer, quit.
- **Settings window**: work interval, break length, auto-start, chime + volume, avatar choice, corner, launch at startup, message editing, stats and a shareable “I took N eye breaks today” PNG card.
- **Four built-in pets** (Mochi the cat, Biscuit the dog, Bloop the blob, Bolt the robot) drawn as SVG with state-specific faces and CSS motion presets.
- **Custom avatars**: PNG, JPG, WebP, GIF, APNG, SVG; single-image import (auto-applied to all states), avatar-pack folders with `avatar.json`, per-state images, drag-and-drop import, and safe file validation.
- **Daily stats**: breaks today, day streak, all-time breaks, persisted locally.
- **V2 camera presence (see the [camera section](#v2-camera-presence--break-verification) below)**: on-device face detection in a hidden window, look-away auto-pause with auto-resume during work, and breaks that wait for you — while detection says you're still at the screen, the countdown freezes, the pet nudges you to look away, and it only resumes once you actually do.
- **Tests**: 27 unit tests covering timer/state-machine accuracy, pause/resume, snooze, sleep/wake recovery, streaks, break extension, settings sanitisation, and avatar import / path-traversal protection.

Not in this build (V3 from the PRD): blink tracking, smart fullscreen pause, roaming mode, unlockable skins.

---

## Quick start

```bash
npm install
npm run fetch:models   # one-time: download face-detection weights for offline use
npm run dev            # Electron + Vite with hot reload
```

Other scripts:

```bash
npm run build      # compile main, preload and both renderer pages
npm start          # preview the production build
npm run typecheck  # strict TypeScript for node + web
npm test           # vitest unit tests
npm run icons      # regenerate build/icon.png, build/icon.ico, resources/tray.png
npm run fetch:models  # re-download the bundled face-api weights into resources/models
npm run dist       # build installers for the current OS (electron-builder)
```

Installers are written to `release/`. Targets: NSIS (Windows), DMG (macOS), AppImage + deb (Linux). Code signing / notarisation is **not** configured; set `CSC_LINK`, `CSC_KEY_PASSWORD`, and Apple credentials in CI for a public release.

A smoke check is available for CI/debugging:

```powershell
cmd /c "set BLINKBUDDY_SMOKE=break&& npx electron-vite preview > smoke.txt 2>&1"
```

It uses a disposable temp profile, opens all three windows (pet, settings, vision), loads the bundled models, starts the camera, inspects the rendered DOM, runs a full 20 second break with real vision reports, logs the state transitions, saves screenshots to the OS temp folder, and self-quits. Omit `break` to skip the long countdown.

Two camera-free simulation variants are also available for CI: `BLINKBUDDY_SMOKE=pause` drives synthetic reports through an away→pause→return→resume cycle, and `BLINKBUDDY_SMOKE=nudge` verifies the stay-on-screen break hold (freeze → nudge → look away → resume).

---

## Architecture

```
src/
  main/                 Electron main process (no UI)
    index.ts            windows, tray, IPC, positioning, lifecycle
    timer.ts            pure timestamp-driven state machine (unit tested)
    store.ts            debounced, atomic JSON settings store
    avatars.ts          pack validation + custom avatar storage
  preload/index.ts      typed contextBridge API (contextIsolation on)
  preload/vision.ts     hidden vision window bridge
  renderer/
    pet/                transparent corner pet window (React)
    settings/           settings window (React)
    vision/             hidden presence-detection window (face-api.js)
    shared/             built-in SVG pets, motion CSS, Web Audio chimes
  shared/               types, defaults, built-in messages, IPC channel names
scripts/                fetch-vision-models.mjs, icon generator
resources/models/       bundled face-api weights (npm run fetch:models)
tests/                  timer + avatar/settings tests
examples/sunny-pack/    copy-pasteable custom avatar pack
```

### State machine

```
WORKING -> ALERT -> BREAK_COUNTDOWN -> HAPPY -> WORKING
                 \-> SNOOZED -> ALERT
PAUSED (can wrap any phase; deadlines shift by the pause duration)
```

Every deadline is an absolute epoch timestamp, never an interval counter. A machine that sleeps for three hours wakes up in `ALERT` (or catches up through `HAPPY` into a fresh `WORKING` interval). The renderer also interpolates the remaining time from the latest snapshot so the countdown looks smooth at 10 fps without extra IPC.

`ALERT` waits for the user unless **auto-start countdown** is on, in which case the 20 second break starts immediately after the alert chime.

### Windows and mouse behaviour

- Pet: 320×360, transparent, `focusable: false`, `skipTaskbar`, `showInactive()`, always-on-top at `screen-saver` level, visible on all workspaces.
- Click-through: starts with `setIgnoreMouseEvents(true, { forward: true })`. The renderer observes forwarded `mousemove`, hit-tests the pet/buttons with `elementFromPoint`, and toggles click-through only while the pointer is over an interactive element. The rest of the screen — including the transparent parts of the pet window — stays fully clickable.
- Drag the pet anywhere; its position is saved per display and re-clamped when monitors change. The corner picker snaps it back.
- The settings window is a normal, focusable window opened from the tray or the pet’s action menu.

### Storage

Plain `settings.json` in the OS app-data folder (`app.getPath('userData')`):

- work/break/auto-start, sound/volume, avatar id, corner, launch-at-startup
- edited messages per avatar
- pet position and stats
- camera/presence preferences (V2)

Writes are debounced 250 ms and written atomically (temp file + rename) so a crash cannot corrupt your settings.

---

## Avatar packs

A pack is a folder with an `avatar.json` and image files. See [`examples/sunny-pack`](examples/sunny-pack) for a complete SVG example.

```json
{
  "name": "Sunny",
  "states": {
    "idle": "idle.svg",
    "alert": "alert.svg",
    "counting": "counting.svg",
    "happy": "happy.svg",
    "sleeping": "sleeping.svg"
  },
  "fallback": "idle.svg",
  "motion": {
    "idle": "breathe",
    "alert": "bounce",
    "counting": "wiggle",
    "happy": "dance",
    "sleeping": "tilt"
  },
  "messages": {
    "alert": ["Eyes up! Look 20 feet away."],
    "counting": ["{seconds} seconds left!"],
    "happy": ["Nice! Your eyes say thanks."],
    "snooze": ["I'll nudge you in 5 minutes."],
    "idle": ["Don't forget to blink!"]
  }
}
```

- Supported state images: PNG, JPG/JPEG, WebP, GIF/APNG (animated play natively), SVG.
- Motion presets: `breathe`, `bounce`, `wiggle`, `dance`, `shake`, `tilt`.
- A single imported image is copied into its own generated pack and used for every state; the built-in motion keeps a static image feeling alive.
- Import from **Settings → Your pet → Add image / Import pack**, or drag an image (or pack folder) onto the pet card.
- `{name}`, `{streak}`, and `{seconds}` are replaced when a bubble is shown.

### Safety

- Max 5 MB per image, max 60 images and 25 MB per pack.
- Only the allow-listed image extensions are accepted; files are served through a custom `blinkbuddy-avatar://` protocol and loaded as `<img>`, never executed.
- `avatar.json` references are resolved inside the pack directory only; traversal attempts are rejected. Packs that fail validation are deleted on import.
- Removing an avatar deletes only its folder under the app’s `avatars` directory.

---

## V2 camera: presence & break verification

BlinkBuddy can watch for you at the screen to make the 20-20-20 loop smarter. It is **on by default** and can be switched off entirely in Settings → *Camera & Presence*.

**How it works**

- A dedicated, always-hidden browser window (`backgroundThrottling` off) captures a small 320×240 stream and runs face detection with face-api.js (Tiny Face Detector + 68-point landmarks) every 1.5 s.
- The face-api weights are bundled locally (`resources/models/face-api`) and served through the `blinkbuddy-model://` privileged protocol, so detection works fully offline — the vision page never contacts a CDN.
- Only small boolean events (`facePresent`, `lookingAway`) cross the IPC bridge. Main reads them into the timer; nothing else leaves the window.

**Privacy**

- Frames live only in memory. Nothing is saved, recorded, or uploaded — there is no recording path at all and no network access from the vision page (strict CSP).
- Turn the camera off in Settings anytime. The preference persists; the hidden window is closed immediately.

**Timer behaviour (fail-open, SafeEyes-style)**

- *Working phase*: if presence is required and you’re not at the screen for `awayThresholdSeconds` (default 20 s), the timer auto-pauses and resumes automatically the moment detection sees you back at the screen (or fails open if detection goes stale).
- *Break phase*: the break waits with you — while detection says you're still at the screen, the countdown **freezes** (`TimerEngine.holdBreak`), the pet shows a sticky "look far away" bubble with frozen digits and, after a 5 s grace, nudges every 10 s with a short two-tap sound. The moment you look away (or detection goes stale — unknown never holds anyone), the countdown resumes from the frozen value. A stay-at-screen hold is budgeted by **Max hold while you stay on screen** (`breakExtendSeconds`, default 40 s): after that the break just ends, so it can never hold you hostage.
- *Unknown is treated as present*: if the camera is denied, blocked by the OS, offline, busy, or reports stop arriving for 15 s, detection is considered unavailable and the timer **never freezes** — work keeps running and breaks stay normal.

**Platform notes**

- macOS: camera access via `systemPreferences.askForMediaAccess` with automatic prompt.
- Windows: the OS privacy setting (Settings → Privacy → Camera) can block access to the app entirely; the fail-open rule keeps the timer running either way.

---

## Privacy promise

- The camera, when enabled, is used **only** for on-device presence detection: a face-detector model runs on a small video stream that is never written to disk, never recorded, and never uploaded.
- Detection model weights are downloaded once by a build script and served locally; the vision window has no network access.
- Settings and stats stay in a local JSON file. No accounts, analytics, telemetry, or network calls.
- Chimes are synthesized on-device with the Web Audio API.

---

## Testing and CI

```bash
npm run typecheck
npm test
```

Covered:

- exact alert timing, auto-start, countdown accuracy (≤1 s), snooze, pause/resume, skip
- sleep/wake catch-up across multiple deadlines
- streak and daily-break accounting
- settings clamping, persistence, and stable stats identity
- avatar import, pack import, file-size/type validation, path-traversal rejection, custom removal

`.github/workflows/build.yml` runs typecheck + tests on Ubuntu and builds unsigned installers on macOS, Windows, and Linux, uploading artifacts. Manual QA still needs the PRD matrix (Intel/Apple Silicon Mac, Windows 10/11, Ubuntu X11/Wayland).

### Acceptance criteria status

| Criterion | Status |
| --- | --- |
| Drag in a PNG and see it as the pet within 5 seconds | ✅ import auto-selects the new avatar; no restart |
| A single static image still looks animated | ✅ six CSS motion presets applied per state |
| Message edits appear in the next bubble without restart | ✅ saved to main and rebroadcast immediately |
| Countdown accurate within 1 second | ✅ timestamp deadline + unit test |
| Timer correct after laptop sleep/wake | ✅ catch-up logic + unit test |
| Pet never blocks clicks underneath | ✅ click-through unless pointer is over pet/buttons |
| V2 camera pipeline works end-to-end | ✅ smoke run: local weights → camera stream → reports → timer |

---

## Known limitations / next steps

- **Wayland transparency**: transparent always-on-top windows can misbehave on some Wayland compositors. The PRD’s solid-background fallback is not implemented yet.
- **Fullscreen apps**: always-on-top behaviour varies per OS; smart fullscreen detection is not implemented yet (SafeEyes-style fullscreen pause is future work).
- **Notifications**: shown on alert when auto-start is on and the OS supports them; permission handling differs on macOS.
- **Code signing**: installers are unsigned (SmartScreen/Gatekeeper warnings until certificates are added).
- **Per-display pet position**: the app saves one global position and clamps it to the nearest display; a full per-display map is a nice follow-up.
- Blink tracking, roaming mode, and stats charts are future work.

---

## License

MIT. See [LICENSE](LICENSE).

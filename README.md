# BlinkBuddy

A cute desktop companion for the **20-20-20 rule**: every 20 minutes of screen time, your pet wakes up, chimes, and asks you to look at something 20 feet away for 20 seconds.

Built with Electron + TypeScript + React. Windows, macOS, and Linux. No account, no cloud, no camera in v1.

---

## What’s implemented (MVP, PRD build order steps 1–4)

- **Tray-first timer app** with a timestamp-accurate 20-20-20 state machine.
- **Corner pet window**: frameless, transparent, always-on-top, no taskbar icon, never steals focus, and ignores mouse clicks everywhere except on the pet and its buttons.
- **Speech bubbles** with editable, per-avatar messages and `{name}`, `{streak}`, `{seconds}` placeholders.
- **20 second countdown** with a progress ring, big seconds counter, snooze, skip, restart, and a happy finish animation.
- **System tray** menu: status, start break, pause/resume, snooze 5 min, skip, settings, reset timer, quit.
- **Settings window**: work interval, break length, auto-start, chime + volume, avatar choice, corner, launch at startup, message editing, stats and a shareable “I took N eye breaks today” PNG card.
- **Four built-in pets** (Mochi the cat, Biscuit the dog, Bloop the blob, Bolt the robot) drawn as SVG with state-specific faces and CSS motion presets.
- **Custom avatars**: PNG, JPG, WebP, GIF, APNG, SVG; single-image import (auto-applied to all states), avatar-pack folders with `avatar.json`, per-state images, drag-and-drop import, and safe file validation.
- **Daily stats**: breaks today, day streak, all-time breaks, persisted locally.
- **Tests**: 24 unit tests covering timer/state-machine accuracy, pause/resume, snooze, sleep/wake recovery, streaks, settings sanitisation, and avatar import / path-traversal protection.

Not in this build (V2/V3 from the PRD): webcam presence detection, blink tracking, break verification, smart fullscreen pause, roaming mode, unlockable skins, and webcam privacy onboarding. The privacy copy already explains that the camera is absent.

---

## Quick start

```bash
npm install
npm run dev        # Electron + Vite with hot reload
```

Other scripts:

```bash
npm run build      # compile main, preload and both renderer pages
npm start          # preview the production build
npm run typecheck  # strict TypeScript for node + web
npm test           # vitest unit tests
npm run icons      # regenerate build/icon.png, build/icon.ico, resources/tray.png
npm run dist       # build installers for the current OS (electron-builder)
```

Installers are written to `release/`. Targets: NSIS (Windows), DMG (macOS), AppImage + deb (Linux). Code signing / notarisation is **not** configured; set `CSC_LINK`, `CSC_KEY_PASSWORD`, and Apple credentials in CI for a public release.

A smoke check is available for CI/debugging:

```powershell
$env:BLINKBUDDY_SMOKE='break'; npx electron .
```

It opens both windows, inspects the rendered DOM, runs a full 20 second break, logs the state transitions, saves screenshots to the OS temp folder, and quits. Omit `break` to skip the long countdown.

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
  renderer/
    pet/                transparent corner pet window (React)
    settings/           settings window (React)
    shared/             built-in SVG pets, motion CSS, Web Audio chimes
  shared/               types, defaults, built-in messages, IPC channel names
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

## Privacy promise

- **No camera in v1.** There is no webcam code in this build, so nothing can be recorded.
- Settings and stats stay in a local JSON file. No accounts, analytics, telemetry, or network calls.
- Chimes are synthesized on-device with the Web Audio API.
- When V2 adds on-device presence detection, the camera will be off by default, will process a low-resolution frame every 2–3 seconds locally, and will never save, record, or upload a frame.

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

---

## Known limitations / next steps

- **Wayland transparency**: transparent always-on-top windows can misbehave on some Wayland compositors. The PRD’s solid-background fallback is not implemented yet.
- **Fullscreen apps**: always-on-top behaviour varies per OS; the v2 smart-pause/fullscreen detector is intentionally absent.
- **Notifications**: shown on alert when auto-start is on and the OS supports them; permission handling differs on macOS.
- **Code signing**: installers are unsigned (SmartScreen/Gatekeeper warnings until certificates are added).
- **Per-display pet position**: the app saves one global position and clamps it to the nearest display; a full per-display map is a nice follow-up.
- Camera-based features, roaming mode, and stats charts are future work.

---

## License

MIT. See [LICENSE](LICENSE).

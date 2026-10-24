# BlinkBuddy: PRD and Tech Spec

Working name. Version 1.0 draft for agents.

## 1. Goal

A cross-platform desktop app (Mac, Windows, Linux) that makes the 20-20-20 eye break fun. Every 20 minutes of screen time, a cute customizable avatar wakes up in a screen corner, plays a chime, and asks the user to look at something 20 feet away for 20 seconds.

## 2. Target user

Anyone who works at a computer for hours and forgets to rest their eyes.

## 3. Core features (MVP)

1. **Timer:** 20 minute work interval, then a 20 second break. Both are configurable.
2. **Corner pet avatar:** A small avatar (about 120x120 px) sits in a screen corner in a tiny transparent, always-on-top window.
3. **Speech bubbles:** The avatar shows short text messages next to it.
4. **Break countdown:** A 20 second countdown with a happy finish message.
5. **System tray:** Pause, resume, skip break, start break now, settings, quit.
6. **Settings:** Work interval, break length, chime on or off, volume, avatar choice, corner, launch at startup.

## 4. Avatar display

- **Corner pet (default):** Idles quietly (sleeping or blinking). When a break is due, it wakes up, plays a chime, and shows a bubble like "Look 20 feet away for 20 seconds!". After the break it does a happy animation and goes back to idle.
- **Roaming mode (V2, optional):** The avatar walks around the screen during the reminder, then returns to the corner.
- Corner is configurable (any of the 4). Default: bottom right.
- The pet is draggable and the app remembers its position.
- The window stays small so the rest of the screen is fully usable.
- Click on the pet to start the break, snooze 5 minutes, or skip.
- Avatar states: idle, alert, counting, happy, sleeping.

## 5. Custom avatars

- **Formats:** PNG, JPG, WebP, GIF (animated), SVG. Optional: sprite sheets and Lottie JSON.
- **Add your own:** Settings > Avatars > Add your own. Pick a file or drag it in. The app copies it into its own avatars folder.
- **Auto-fit:** Resize to the pet window, keep aspect ratio and transparency.
- **Per-state images (optional):** A different image for each state. If only one image is set, use it for all states and add built-in motion (bounce, wiggle, shake, sleepy tilt, breathe, dance) so it still feels alive.
- **Avatar pack:** A folder with `avatar.json` plus images. Easy to share.
- **Built-in avatars:** Ship 3 to 5 defaults (cat, dog, blob, robot).
- **Safety:** Max 5 MB per file, validate file type, load as images only, never execute anything from a pack.

## 6. Speech bubbles

- Messages are grouped by state: alert, counting, happy, snooze, idle chatter.
- Each avatar ships with default messages. Users can edit, add, or remove them in settings.
- Pick a random message each time.
- Placeholders supported: `{name}`, `{streak}`, `{seconds}`.
- Bubble auto-hides after a few seconds, except during the countdown.
- Examples:
  - Alert: "Eyes up! Look 20 feet away for 20 seconds."
  - Counting: "{seconds} seconds left. You got this!"
  - Happy: "Nice! Your eyes say thanks."
  - Idle: "Don't forget to blink!"

## 7. 20 second break timer

- **Auto flow:** When the 20 minute work timer ends, the alert plays. The user clicks the avatar (or "Start break") to begin the 20 second countdown. Setting: start automatically.
- **Manual start:** Start a 20 second break any time from the tray or by clicking the avatar.
- **Countdown display:** Big number in the bubble or a ring around the avatar. Soft chime at the end.
- **Controls:** Skip, snooze 5 minutes, restart.
- **Finish:** Happy animation, reward message, streak goes up.

## 8. Fun layer

- Different chimes for alert and break complete. Users can mute, pick sounds, or add their own mp3, wav, or ogg.
- Avatar reactions: wakes up, stretches, bounces, waves, happy dance.
- Daily streak and break counter in the bubble or tray.
- Random surprise lines and rare special animations.
- Share card: an image like "I took 8 eye breaks today" the user can post.

## 9. V2 features (webcam)

1. **Presence detection:** Count work time only when a face is in front of the screen. If the user leaves for 20+ seconds, reset the timer (counts as a break).
2. **Break verification:** Check the user looked away during the break. If not, extend the break once, gently.
3. **Blink reminder:** Track blink rate and nudge via the avatar if it drops too low.
4. **Smart pause:** Do not interrupt during fullscreen video calls or presentations.
5. **Roaming mode:** Avatar walks around the screen.

## 10. V3 ideas

- Unlockable skins and avatar sharing
- Stats screen with weekly trends
- Shareable streak cards

## 11. Privacy rules (must follow)

- All video processing happens on the device.
- Never save, record, or upload any frame.
- No network calls from the vision code.
- Webcam is off by default. The user turns it on from a first-run screen with a clear explanation.
- Grab one low resolution frame (about 320x240) every 2 to 3 seconds.
- Say the privacy promise clearly in the app and the README.

## 12. Tech spec

### Stack

- **Framework:** Electron + TypeScript (chosen over Tauri because webcam and transparent windows behave more consistently on Linux; can revisit after MVP)
- **UI:** React + Vite (or plain TypeScript for a lighter build)
- **Animation:** CSS or Canvas for built-in motion, Lottie for animated packs, GIF, APNG, and WebP played natively
- **Audio:** HTML5 Audio for chimes
- **Face tracking (V2):** MediaPipe Face Landmarker (WASM), running in a hidden window
- **Storage:** JSON settings in the OS app data folder (electron-store)
- **Packaging:** electron-builder (dmg, exe or msi, AppImage and deb)
- **Auto start:** `app.setLoginItemSettings` on Mac and Windows, a `.desktop` file on Linux

### Processes and windows

- **Main process:** timer engine, state machine, tray, settings, notifications
- **Pet window:** small, frameless, transparent, always-on-top, no taskbar icon
- **Settings window:** normal window opened from the tray
- **Vision window (V2):** hidden, runs webcam and MediaPipe, sends only small events to main ("face present", "blink", "looking away")

### State machine (main process)

`WORKING -> ALERT -> BREAK_COUNTDOWN -> HAPPY -> WORKING`

Extra states: `PAUSED`, `AWAY`, `SNOOZED`.

The timer uses timestamps, not counting setInterval ticks, so it stays accurate after sleep or lag.

### Avatar pack format

```json
{
  "name": "Mochi",
  "states": {
    "idle": "idle.png",
    "alert": "alert.gif",
    "counting": "count.png",
    "happy": "happy.png",
    "sleeping": "sleep.png"
  },
  "fallback": "idle.png",
  "motion": { "idle": "breathe", "alert": "bounce", "happy": "dance" },
  "messages": {
    "alert": ["Eyes up! Look 20 feet away."],
    "counting": ["{seconds} seconds left!"],
    "happy": ["Nice! Your eyes say thanks."],
    "idle": ["Don't forget to blink!"]
  }
}
```

### Key implementation notes

- **Click-through:** `setIgnoreMouseEvents(true, { forward: true })`, and turn it off only when the mouse is over the pet or bubble.
- **No focus stealing:** `showInactive()` and `focusable: false`.
- **Multi-monitor:** remember pet position per display and handle display changes.
- **Fullscreen detection (smart pause):** needs per-OS code (Win32 API, macOS NSWorkspace, X11). Keep optional and in V2.
- **Webcam:** one low-res frame every 2 to 3 seconds, no recording, no network calls. Pause vision during breaks and when the app is paused.

## 13. Non-functional requirements

- Idle CPU under 3 percent, memory under 200 MB
- Overlay never blocks mouse clicks or steals keyboard focus
- Works on macOS 12+, Windows 10+, Ubuntu 22.04+ (X11 first, Wayland tested)
- Installer for each OS

## 14. Build order

1. Tray app, timer, state machine, and settings
2. Corner pet window with built-in avatars, bubble, and chime
3. 20 second countdown, controls, and happy state
4. Custom avatar upload, per-state images, and editable messages
5. Webcam presence detection
6. Break verification and blink tracking
7. Smart pause and roaming mode
8. Packaging, installers, and CI for all 3 OS

Confirm steps 1 to 4 work on all three operating systems before touching the webcam.

## 15. Acceptance criteria

- A user can drag in a PNG and see it as their pet within 5 seconds.
- A single static image still looks animated through built-in motion.
- Editing a message in settings shows up in the next bubble without a restart.
- The 20 second countdown is accurate to within 1 second.
- The timer stays correct after the laptop sleeps and wakes.
- The pet never blocks clicks on windows underneath it.

## 16. Testing

- Manual test matrix: macOS (Intel and Apple Silicon), Windows 10 and 11, Ubuntu on X11 and Wayland
- Unit tests for the timer and state machine
- CI builds for all 3 OS using GitHub Actions

## 17. Success metrics

- Users complete at least 70 percent of triggered breaks
- App runs all day with no slowness or battery complaints
- Users keep it installed after 2 weeks

## 18. Risks and fixes

- **Transparent windows on Linux Wayland can fail.** Fall back to a solid-background pet window.
- **macOS needs camera permission text, signing, and notarization** before others can install it easily.
- **Windows SmartScreen warning** appears until the app is signed.
- **Always-on-top over fullscreen apps** behaves differently on each OS. Test early.
- **Webcam trust.** Make the privacy promise visible in the app and README.

## 19. Open questions

- Public release or friends-only first? (Public needs paid code signing.)
- Final app name and avatar art style.
- Free app, or paid skins later?

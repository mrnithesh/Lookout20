import type { VisionSettings, VisionState } from '@shared/types'

interface CameraTabProps {
  vision: VisionSettings
  status: VisionState | null
  onSave: (next: Partial<VisionSettings>) => void
  onRequestPermission: () => void
  ToggleRow: (props: {
    label: string
    hint?: string
    checked: boolean
    disabled?: boolean
    onChange: (checked: boolean) => void
  }) => JSX.Element
  SliderRow: (props: {
    label: string
    value: number
    min: number
    max: number
    suffix: string
    disabled?: boolean
    onCommit: (value: number) => void
  }) => JSX.Element
}

function PosturePreview({
  vision,
  status,
  onSave
}: {
  vision: VisionSettings
  status: VisionState | null
  onSave: (next: Partial<VisionSettings>) => void
}): JSX.Element {
  const active = vision.enabled && vision.privacyAccepted
  const relYaw = status ? Math.round((status.yawDeg - vision.yawOffset) * 10) / 10 : 0
  const relPitch = status ? Math.round((status.pitchDeg - vision.pitchOffset) * 10) / 10 : 0
  const dotX = Math.max(-24, Math.min(24, relYaw * 0.8))
  const dotY = Math.max(-18, Math.min(18, -relPitch * 0.8))

  let headline = 'Camera is off'
  let tone = 'muted'
  if (active) {
    if (status?.error) {
      headline = status.error
      tone = 'warn'
    } else if (status?.hasPermission === false) {
      headline = 'Camera permission is needed'
      tone = 'warn'
    } else if (!status?.available) {
      headline = 'Starting camera...'
      tone = 'muted'
    } else if (!status.facePresent) {
      headline = 'No face detected'
      tone = 'muted'
    } else if (status.lookingAway) {
      headline = status.gazeAway ? 'Eyes looking away from screen' : 'Head turned away from screen'
      tone = 'warn'
    } else {
      headline = 'Looking at screen'
      tone = 'ok'
    }
  }

  return (
    <div className="posture-box">
      <div className="posture-reticle" aria-hidden="true">
        <svg viewBox="0 0 88 68" className="reticle-svg">
          <rect x="6" y="6" width="76" height="56" rx="10" className="reticle-frame" />
          <line x1="44" y1="12" x2="44" y2="56" className="reticle-axis" />
          <line x1="12" y1="34" x2="76" y2="34" className="reticle-axis" />
          {active && status?.facePresent ? (
            <circle
              cx={44 + dotX}
              cy={34 + dotY}
              r="7"
              className={status.lookingAway ? 'reticle-dot away' : 'reticle-dot ok'}
            />
          ) : (
            <circle cx="44" cy="34" r="5" className="reticle-dot idle" />
          )}
        </svg>
      </div>

      <div className="posture-metrics">
        <div className={`posture-state tone-${tone}`}>{headline}</div>
        <div className="posture-stats">
          <span>
            Yaw <strong>{active && status?.facePresent ? `${relYaw > 0 ? '+' : ''}${relYaw}°` : '--'}</strong>
          </span>
          <span>
            Pitch <strong>{active && status?.facePresent ? `${relPitch > 0 ? '+' : ''}${relPitch}°` : '--'}</strong>
          </span>
          <span>
            Blinks <strong>{active && status?.available ? `${status.blinksPerMin}/min` : '--'}</strong>
          </span>
        </div>
      </div>

      <div className="posture-actions">
        <button
          type="button"
          className="btn-secondary"
          disabled={!active || !status?.facePresent}
          title="Look naturally at your screen and click to set your neutral head angle"
          onClick={() => {
            if (!status) return
            onSave({ yawOffset: Math.round(status.yawDeg * 10) / 10, pitchOffset: Math.round(status.pitchDeg * 10) / 10 })
          }}
        >
          Calibrate center
        </button>
        {vision.yawOffset !== 0 || vision.pitchOffset !== 0 ? (
          <button
            type="button"
            className="btn-link"
            onClick={() => onSave({ yawOffset: 0, pitchOffset: 0 })}
          >
            Reset
          </button>
        ) : null}
      </div>
    </div>
  )
}

export function CameraTab({
  vision,
  status,
  onSave,
  onRequestPermission,
  ToggleRow,
  SliderRow
}: CameraTabProps): JSX.Element {
  const active = vision.enabled && vision.privacyAccepted

  return (
    <div className="tab-panel">
      <div className="panel-head">
        <div>
          <h2>Camera awareness</h2>
          <p>Optional on-device detection. Video stays in memory and is never saved, recorded, or uploaded.</p>
        </div>
      </div>

      <div className="section-block">
        <ToggleRow
          label="Enable camera awareness"
          hint="Uses MediaPipe locally in a hidden window. Off by default."
          checked={active}
          onChange={(enabled) => {
            if (enabled && !vision.privacyAccepted) {
              onSave({ privacyAccepted: true, enabled: true })
            } else {
              onSave({ enabled })
            }
          }}
        />
        {active && (status?.hasPermission === false || status?.error) ? (
          <div className="inline-notice">
            <span>{status.error ?? 'Camera permission is required to enable detection.'}</span>
            <button type="button" className="btn-secondary" onClick={onRequestPermission}>
              Grant camera access
            </button>
          </div>
        ) : null}
      </div>

      <PosturePreview vision={vision} status={status} onSave={onSave} />

      <div className="section-block">
        <ToggleRow
          label="Pause work timer when away"
          hint="Automatically pauses work when no face is at the screen, and resumes when you return."
          checked={vision.requireFaceForWork}
          disabled={!active}
          onChange={(requireFaceForWork) => onSave({ requireFaceForWork })}
        />
        {vision.requireFaceForWork ? (
          <SliderRow
            label="Away threshold"
            value={vision.awayThresholdSeconds}
            min={5}
            max={120}
            suffix="sec"
            disabled={!active}
            onCommit={(awayThresholdSeconds) => onSave({ awayThresholdSeconds })}
          />
        ) : null}
      </div>

      <div className="section-block">
        <ToggleRow
          label="Wait for look-away during breaks"
          hint="Holds the break countdown while you are looking at the screen, then resumes once you look away."
          checked={vision.verifyBreak}
          disabled={!active}
          onChange={(verifyBreak) => onSave({ verifyBreak })}
        />
        {vision.verifyBreak ? (
          <>
            <ToggleRow
              label="Gentle nudge while holding"
              hint="Shows a brief reminder if you stay focused on the monitor during a break."
              checked={vision.nudgeDuringBreak}
              disabled={!active}
              onChange={(nudgeDuringBreak) => onSave({ nudgeDuringBreak })}
            />
            <SliderRow
              label="Max hold time"
              value={vision.breakExtendSeconds}
              min={5}
              max={90}
              suffix="sec"
              disabled={!active}
              onCommit={(breakExtendSeconds) => onSave({ breakExtendSeconds })}
            />
          </>
        ) : null}
      </div>

      <div className="section-block">
        <ToggleRow
          label="Blink-rate reminder"
          hint="Nudges quietly when your blink rate drops during long focus stretches."
          checked={vision.blinkReminder}
          disabled={!active}
          onChange={(blinkReminder) => onSave({ blinkReminder })}
        />
        {vision.blinkReminder ? (
          <SliderRow
            label="Minimum blink rate"
            value={vision.minBlinksPerMinute}
            min={3}
            max={16}
            suffix="/ min"
            disabled={!active}
            onCommit={(minBlinksPerMinute) => onSave({ minBlinksPerMinute })}
          />
        ) : null}
        <ToggleRow
          label="Battery saver mode"
          hint="Uses slower polling when idle or steady to keep CPU usage minimal."
          checked={vision.batterySave}
          disabled={!active}
          onChange={(batterySave) => onSave({ batterySave })}
        />
      </div>
    </div>
  )
}

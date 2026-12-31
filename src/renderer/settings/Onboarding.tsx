import { useState } from 'react'
import type { AvatarPack, Corner, Settings } from '@shared/types'
import { BuiltinAvatar } from '@renderer/shared/BuiltinAvatar'
import { DitherWave } from '@renderer/shared/DitherWave'
import { IconCamera, IconEye, IconSpark } from '@renderer/shared/Icons'

interface OnboardingProps {
  settings: Settings
  avatars: AvatarPack[]
  onSave: (patch: Partial<Settings>) => Promise<void>
  onRequestCamera: () => Promise<void>
  onComplete: () => Promise<void>
}

const RHYTHMS = [
  { id: 'classic', label: 'Classic 20-20-20', desc: 'Every 20 min, rest 20 sec', workMinutes: 20, breakSeconds: 20 },
  { id: 'focus', label: 'Deep focus', desc: 'Every 40 min, rest 30 sec', workMinutes: 40, breakSeconds: 30 },
  { id: 'gentle', label: 'Gentle pace', desc: 'Every 15 min, rest 20 sec', workMinutes: 15, breakSeconds: 20 }
]

const CORNERS: { value: Corner; label: string }[] = [
  { value: 'top-left', label: 'Top left' },
  { value: 'top-right', label: 'Top right' },
  { value: 'bottom-left', label: 'Bottom left' },
  { value: 'bottom-right', label: 'Bottom right' }
]

export function Onboarding({
  settings,
  avatars,
  onSave,
  onRequestCamera,
  onComplete
}: OnboardingProps): JSX.Element {
  const [step, setStep] = useState<1 | 2 | 3>(1)
  const [cameraChoice, setCameraChoice] = useState<boolean>(settings.vision.enabled && settings.vision.privacyAccepted)

  const builtins = avatars.filter((a) => a.builtin)
  const selected = avatars.find((a) => a.id === settings.avatarId) ?? builtins[0]

  const finish = async (): Promise<void> => {
    if (cameraChoice) {
      await onSave({
        onboardingCompleted: true,
        vision: { ...settings.vision, privacyAccepted: true, enabled: true }
      })
      await onRequestCamera()
    } else {
      await onSave({
        onboardingCompleted: true,
        vision: { ...settings.vision, enabled: false }
      })
    }
    await onComplete()
  }

  return (
    <div className="onboarding-shell">
      <div className="onboarding-backdrop-wave" aria-hidden="true">
        <DitherWave width={480} height={180} step={6} variant="corner" />
      </div>
      <div className="onboarding-card">
        <div className="onboarding-top">
          <div className="onboarding-steps" role="tablist" aria-label="Setup steps">
            <button type="button" className={`step-pill ${step === 1 ? 'active' : step > 1 ? 'done' : ''}`} onClick={() => setStep(1)}>
              <IconSpark size={13} />
              <span>Companion</span>
            </button>
            <button type="button" className={`step-pill ${step === 2 ? 'active' : step > 2 ? 'done' : ''}`} onClick={() => setStep(2)}>
              <IconEye size={13} />
              <span>Rhythm</span>
            </button>
            <button type="button" className={`step-pill ${step === 3 ? 'active' : ''}`} onClick={() => setStep(3)}>
              <IconCamera size={13} />
              <span>Camera</span>
            </button>
          </div>
          <button type="button" className="btn-link" onClick={() => void onComplete()}>
            Skip setup
          </button>
        </div>

        {step === 1 ? (
          <div className="onboarding-body">
            <h1>Meet your eye-break buddy</h1>
            <p className="onboarding-sub">
              Lookout20 sits quietly in a corner of your screen and nudges you to rest your eyes on schedule. You can
              upload your own image or avatar pack later too.
            </p>
            <div className="onboard-pets">
              {builtins.map((pack) => (
                <button
                  key={pack.id}
                  type="button"
                  className={`onboard-pet ${pack.id === settings.avatarId ? 'selected' : ''}`}
                  onClick={() => void onSave({ avatarId: pack.id })}
                >
                  <div className="onboard-pet-art">
                    <BuiltinAvatar id={pack.id} state={pack.id === settings.avatarId ? 'happy' : 'idle'} />
                  </div>
                  <strong>{pack.name}</strong>
                  <span>{pack.messages.alert[0]}</span>
                </button>
              ))}
            </div>
            {selected ? (
              <div className="onboard-quote">
                <strong>{selected.name}:</strong> “{selected.messages.idle[0]}”
              </div>
            ) : null}
          </div>
        ) : null}

        {step === 2 ? (
          <div className="onboarding-body">
            <h1>Pick your break rhythm</h1>
            <p className="onboarding-sub">
              Every 20 minutes, looking at something 20 feet away for 20 seconds relaxes your eye focus muscles.
            </p>
            <div className="rhythm-grid">
              {RHYTHMS.map((r) => {
                const active = settings.workMinutes === r.workMinutes && settings.breakSeconds === r.breakSeconds
                return (
                  <button
                    key={r.id}
                    type="button"
                    className={`rhythm-card ${active ? 'selected' : ''}`}
                    onClick={() => void onSave({ workMinutes: r.workMinutes, breakSeconds: r.breakSeconds })}
                  >
                    <strong>{r.label}</strong>
                    <span>{r.desc}</span>
                  </button>
                )
              })}
            </div>

            <div className="onboard-split">
              <div>
                <div className="subhead-compact">Screen corner</div>
                <div className="mini-screen">
                  {CORNERS.map((c) => (
                    <button
                      key={c.value}
                      type="button"
                      title={c.label}
                      className={`mini-corner pos-${c.value} ${settings.corner === c.value ? 'active' : ''}`}
                      onClick={() => void onSave({ corner: c.value, petPosition: null })}
                    >
                      <span className="mini-dot" />
                      <span>{c.label}</span>
                    </button>
                  ))}
                </div>
              </div>
              <div className="onboard-toggles">
                <div className="subhead-compact">Quick options</div>
                <label className="mini-check">
                  <input
                    type="checkbox"
                    checked={settings.soundEnabled}
                    onChange={(e) => void onSave({ soundEnabled: e.target.checked })}
                  />
                  <span>Play gentle chimes</span>
                </label>
                <label className="mini-check">
                  <input
                    type="checkbox"
                    checked={settings.autoStartBreak}
                    onChange={(e) => void onSave({ autoStartBreak: e.target.checked })}
                  />
                  <span>Auto-start 20s countdown</span>
                </label>
                <label className="mini-check">
                  <input
                    type="checkbox"
                    checked={settings.launchAtStartup}
                    onChange={(e) => void onSave({ launchAtStartup: e.target.checked })}
                  />
                  <span>Start quietly on login</span>
                </label>
              </div>
            </div>
          </div>
        ) : null}

        {step === 3 ? (
          <div className="onboarding-body">
            <h1>Optional camera awareness</h1>
            <p className="onboarding-sub">
              Lookout20 can optionally use your webcam locally via MediaPipe to pause when you step away, verify you
              look away during breaks, and remind you if your blink rate drops.
            </p>
            <div className="privacy-box">
              <div><strong>100% on-device:</strong> Frames stay in memory and are never saved, recorded, or uploaded.</div>
              <div><strong>Off by default:</strong> You can toggle or calibrate it anytime in the Camera tab.</div>
            </div>
            <div className="camera-choice-grid">
              <button
                type="button"
                className={`choice-card ${!cameraChoice ? 'selected' : ''}`}
                onClick={() => setCameraChoice(false)}
              >
                <strong>Keep camera off</strong>
                <span>Use pure timer-based 20-20-20 reminders.</span>
              </button>
              <button
                type="button"
                className={`choice-card ${cameraChoice ? 'selected' : ''}`}
                onClick={() => setCameraChoice(true)}
              >
                <strong>Enable camera awareness</strong>
                <span>Auto-pause when away, verify look-away, and track blinks.</span>
              </button>
            </div>
          </div>
        ) : null}

        <div className="onboarding-foot">
          {step > 1 ? (
            <button type="button" className="btn-secondary" onClick={() => setStep((s) => (s === 3 ? 2 : 1))}>
              Back
            </button>
          ) : (
            <span />
          )}
          {step < 3 ? (
            <button type="button" className="btn-primary onboard-next" onClick={() => setStep((s) => (s === 1 ? 2 : 3))}>
              Continue
            </button>
          ) : (
            <button type="button" className="btn-primary onboard-next" onClick={() => void finish()}>
              Start Lookout20
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

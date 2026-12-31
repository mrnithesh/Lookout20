import { useId } from 'react'
import type { AvatarState } from '@shared/types'

interface Props {
  id: string
  state: AvatarState
  className?: string
  nudgeKind?: 'blink' | 'redirect' | null
}

interface EyesProps {
  state: AvatarState
  nudgeKind?: 'blink' | 'redirect' | null
  color?: string
  cxLeft?: number
  cxRight?: number
  cy?: number
  scale?: number
  blink?: boolean
}

function Eyes({
  state,
  nudgeKind = null,
  color = '#2b211b',
  cxLeft = 48,
  cxRight = 72,
  cy = 52,
  scale = 1,
  blink = true
}: EyesProps): JSX.Element {
  if (state === 'happy') {
    return (
      <g stroke={color} strokeWidth={3} strokeLinecap="round" fill="none">
        <path d={`M${cxLeft - 5.5} ${cy + 1.5} Q${cxLeft} ${cy - 6} ${cxLeft + 5.5} ${cy + 1.5}`} />
        <path d={`M${cxRight - 5.5} ${cy + 1.5} Q${cxRight} ${cy - 6} ${cxRight + 5.5} ${cy + 1.5}`} />
      </g>
    )
  }
  if (state === 'sleeping') {
    return (
      <g stroke={color} strokeWidth={2.8} strokeLinecap="round" fill="none">
        <path d={`M${cxLeft - 5.5} ${cy} Q${cxLeft} ${cy + 4.5} ${cxLeft + 5.5} ${cy}`} />
        <path d={`M${cxRight - 5.5} ${cy} Q${cxRight} ${cy + 4.5} ${cxRight + 5.5} ${cy}`} />
      </g>
    )
  }

  const isCounting = state === 'counting'
  const isAlert = state === 'alert'
  const isRedirect = nudgeKind === 'redirect'
  const isSlowBlink = nudgeKind === 'blink'

  const rx = (isAlert ? 5 : 4.2) * scale
  const ry = (isAlert ? 6.4 : 5.4) * scale
  // Model 20-20-20 behavior: eyes look up & off-center when counting or reminding to look away
  const gazeX = isCounting || isRedirect ? 1.8 : 0
  const gazeY = isCounting || isRedirect ? -2.4 : isAlert ? -1.1 : 0
  const eyeClass = isSlowBlink ? 'slow-blink-eye' : blink ? 'blink-eye' : undefined

  return (
    <g className={eyeClass}>
      <ellipse cx={cxLeft} cy={cy} rx={rx} ry={ry} fill="#ffffff" opacity={isCounting || isRedirect ? 0.92 : 0} />
      <ellipse cx={cxRight} cy={cy} rx={rx} ry={ry} fill="#ffffff" opacity={isCounting || isRedirect ? 0.92 : 0} />
      <ellipse
        cx={cxLeft + gazeX * 0.55}
        cy={cy + gazeY * 0.55}
        rx={rx * (isCounting || isRedirect ? 0.72 : 1)}
        ry={ry * (isCounting || isRedirect ? 0.72 : 1)}
        fill={color}
      />
      <ellipse
        cx={cxRight + gazeX * 0.55}
        cy={cy + gazeY * 0.55}
        rx={rx * (isCounting || isRedirect ? 0.72 : 1)}
        ry={ry * (isCounting || isRedirect ? 0.72 : 1)}
        fill={color}
      />
      <circle cx={cxLeft + gazeX * 0.65 + 1.3} cy={cy + gazeY * 0.65 - 1.7} r={1.35 * scale} fill="#ffffff" opacity={0.9} />
      <circle cx={cxRight + gazeX * 0.65 + 1.3} cy={cy + gazeY * 0.65 - 1.7} r={1.35 * scale} fill="#ffffff" opacity={0.9} />
    </g>
  )
}

function Zzz(): JSX.Element {
  return (
    <g className="zzz" fill="#16263f" opacity="0.65" fontFamily="system-ui, sans-serif" fontWeight={700}>
      <text x="90" y="34" fontSize="12">z</text>
      <text x="98" y="25" fontSize="9.5">z</text>
      <text x="104" y="18" fontSize="7.5">z</text>
    </g>
  )
}

function HorizonCue(): JSX.Element {
  return (
    <g className="horizon-cue" fill="none" stroke="#b04e31" strokeWidth="1.9" strokeLinecap="round">
      <path d="M97 22 L103 16 M103 16 H98.5 M103 16 V20.5" />
    </g>
  )
}

function Cat({ state, nudgeKind }: { state: AvatarState; nudgeKind?: 'blink' | 'redirect' | null }): JSX.Element {
  const uid = useId().replace(/:/g, '')
  const bodyGrad = `${uid}-cat-body`
  const headGrad = `${uid}-cat-head`
  const tailClass = state === 'happy' ? 'pet-tail-wag' : 'pet-tail-sway'

  return (
    <>
      <defs>
        <linearGradient id={headGrad} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fde6c8" />
          <stop offset="100%" stopColor="#f2be85" />
        </linearGradient>
        <linearGradient id={bodyGrad} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#f5c994" />
          <stop offset="100%" stopColor="#e5a765" />
        </linearGradient>
      </defs>

      {/* Curving tail */}
      <path
        d="M84 96 C104 95 109 78 100 68"
        stroke="#e8ab6a"
        strokeWidth="8"
        strokeLinecap="round"
        fill="none"
        className={tailClass}
      />

      {/* Sitting body */}
      <ellipse cx="60" cy="89" rx="26" ry="20" fill={`url(#${bodyGrad})`} />
      <ellipse cx="60" cy="91" rx="14" ry="13" fill="#fff4e6" opacity="0.85" />

      {/* Ears */}
      <path d="M26 42 L31 15 L50 30 Z" fill="#f0b77b" stroke="#e09f5c" strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M94 42 L89 15 L70 30 Z" fill="#f0b77b" stroke="#e09f5c" strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M32 37 L34.5 23 L45 31.5 Z" fill="#f7b2b7" />
      <path d="M88 37 L85.5 23 L75 31.5 Z" fill="#f7b2b7" />

      {/* Head */}
      <ellipse cx="60" cy="54" rx="34" ry="29" fill={`url(#${headGrad})`} />
      <ellipse cx="60" cy="64" rx="19" ry="13" fill="#fff4e6" opacity="0.8" />

      {/* Forehead tabby stripes */}
      <path d="M53 29 V35 M60 28 V36 M67 29 V35" stroke="#d99552" strokeWidth="2.4" strokeLinecap="round" />

      <Eyes state={state} nudgeKind={nudgeKind} cxLeft={47} cxRight={73} cy={52} />

      {/* Blush */}
      <ellipse cx="37" cy="61" rx="5" ry="2.8" fill="#f6a6ad" opacity="0.55" />
      <ellipse cx="83" cy="61" rx="5" ry="2.8" fill="#f6a6ad" opacity="0.55" />

      {/* Nose & mouth */}
      <path d="M57.2 59 L62.8 59 L60 62.6 Z" fill="#df6e78" />
      {state === 'happy' ? (
        <path d="M53 64.5 Q60 73 67 64.5" stroke="#85563f" strokeWidth="2.2" fill="#f796a0" strokeLinecap="round" />
      ) : (
        <g stroke="#85563f" strokeWidth="1.9" fill="none" strokeLinecap="round">
          <path d="M54 64.5 Q57 67.5 60 64" />
          <path d="M60 64 Q63 67.5 66 64.5" />
        </g>
      )}

      {/* Whiskers */}
      <g stroke="#d8a26a" strokeWidth="1.4" strokeLinecap="round" opacity="0.85">
        <path d="M27 56 L15 53 M27 61 L15 62" />
        <path d="M93 56 L105 53 M93 61 L105 62" />
      </g>

      {/* Paws */}
      <ellipse cx="47" cy="105" rx="8" ry="5" fill="#fde9d0" />
      <ellipse cx="73" cy="105" rx="8" ry="5" fill="#fde9d0" />

      {state === 'alert' ? (
        <g fill="#b04e31">
          <circle cx="21" cy="24" r="2.2" />
          <path d="M21 15 V20" stroke="#b04e31" strokeWidth="2.2" strokeLinecap="round" />
        </g>
      ) : null}
      {state === 'counting' || nudgeKind === 'redirect' ? <HorizonCue /> : null}
      {state === 'sleeping' ? <Zzz /> : null}
    </>
  )
}

function Dog({ state, nudgeKind }: { state: AvatarState; nudgeKind?: 'blink' | 'redirect' | null }): JSX.Element {
  const uid = useId().replace(/:/g, '')
  const headGrad = `${uid}-dog-head`
  const bodyGrad = `${uid}-dog-body`
  const tailClass = state === 'happy' ? 'pet-tail-wag' : 'pet-tail-sway'

  return (
    <>
      <defs>
        <linearGradient id={headGrad} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ecc28f" />
          <stop offset="100%" stopColor="#d4985a" />
        </linearGradient>
        <linearGradient id={bodyGrad} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#dfa469" />
          <stop offset="100%" stopColor="#c58547" />
        </linearGradient>
      </defs>

      {/* Tail */}
      <path
        d="M84 94 C99 90 104 78 98 69"
        stroke="#c58547"
        strokeWidth="7.5"
        strokeLinecap="round"
        fill="none"
        className={tailClass}
      />

      {/* Body + Collar */}
      <ellipse cx="60" cy="89" rx="25" ry="20" fill={`url(#${bodyGrad})`} />
      <ellipse cx="60" cy="91" rx="14" ry="13" fill="#f9e9d2" opacity="0.9" />
      <path d="M40 77 Q60 83 80 77" stroke="#16263f" strokeWidth="5.5" strokeLinecap="round" fill="none" />
      <circle cx="60" cy="83.5" r="3.6" fill="#cb8748" />

      {/* Floppy ears */}
      <ellipse
        cx="26"
        cy={state === 'alert' ? 49 : 54}
        rx="10"
        ry="19"
        fill="#a36034"
        transform={`rotate(${state === 'alert' ? 22 : 12} 26 54)`}
      />
      <ellipse
        cx="94"
        cy={state === 'alert' ? 49 : 54}
        rx="10"
        ry="19"
        fill="#a36034"
        transform={`rotate(${state === 'alert' ? -22 : -12} 94 54)`}
      />

      {/* Head & muzzle */}
      <ellipse cx="60" cy="52" rx="32" ry="28" fill={`url(#${headGrad})`} />
      <ellipse cx="60" cy="61" rx="20" ry="14" fill="#f9e9d2" />

      {/* Expressive eyebrows */}
      <path d="M42 40 Q47 37 52 40" stroke="#9e6032" strokeWidth="2.4" strokeLinecap="round" fill="none" />
      <path d="M68 40 Q73 37 78 40" stroke="#9e6032" strokeWidth="2.4" strokeLinecap="round" fill="none" />

      <Eyes state={state} nudgeKind={nudgeKind} cxLeft={47} cxRight={73} cy={50} />

      {/* Nose & happy tongue */}
      <ellipse cx="60" cy="59" rx="6" ry="4.4" fill="#32231d" />
      <ellipse cx="58.2" cy="57.6" rx="1.8" ry="1.1" fill="#ffffff" opacity="0.55" />
      {state === 'happy' ? (
        <>
          <path d="M53 65 Q60 72 67 65" stroke="#47332b" strokeWidth="2" fill="none" strokeLinecap="round" />
          <path d="M56.5 67.5 Q60 76 63.5 67.5 Z" fill="#f48b94" />
        </>
      ) : (
        <g stroke="#47332b" strokeWidth="1.9" fill="none" strokeLinecap="round">
          <path d="M60 63.5 V66.5" />
          <path d="M54.5 66.5 Q57.2 69 60 66.5 Q62.8 69 65.5 66.5" />
        </g>
      )}

      {/* Paws */}
      <ellipse cx="47" cy="105" rx="8" ry="5" fill="#f9e9d2" />
      <ellipse cx="73" cy="105" rx="8" ry="5" fill="#f9e9d2" />

      {state === 'counting' || nudgeKind === 'redirect' ? <HorizonCue /> : null}
      {state === 'sleeping' ? <Zzz /> : null}
    </>
  )
}

function Blob({ state, nudgeKind }: { state: AvatarState; nudgeKind?: 'blink' | 'redirect' | null }): JSX.Element {
  const uid = useId().replace(/:/g, '')
  const grad = `${uid}-blob`

  return (
    <>
      <defs>
        <linearGradient id={grad} x1="0.15" y1="0" x2="0.85" y2="1">
          <stop offset="0%" stopColor="#e2aa70" />
          <stop offset="100%" stopColor="#cb8748" />
        </linearGradient>
      </defs>

      {/* Little sprout */}
      <g className={state === 'happy' || state === 'counting' ? 'pet-sprout-bob' : undefined}>
        <path d="M60 28 Q60 17 65 13" stroke="#16263f" strokeWidth="2.6" strokeLinecap="round" fill="none" />
        <ellipse cx="69" cy="14" rx="6.5" ry="3.8" fill="#b04e31" transform="rotate(-22 69 14)" />
        <ellipse cx="55" cy="16" rx="5.2" ry="3.2" fill="#cb8748" transform="rotate(24 55 16)" />
      </g>

      {/* Squishy droplet body */}
      <path
        d="M60 26 C90 26 102 52 100 76 C98 98 81 107 60 107 C39 107 22 98 20 76 C18 52 30 26 60 26 Z"
        fill={`url(#${grad})`}
      />

      {/* Specular sheen */}
      <ellipse cx="41" cy="45" rx="9" ry="5.5" fill="#f6e7d2" opacity="0.34" transform="rotate(-26 41 45)" />

      <Eyes state={state} nudgeKind={nudgeKind} color="#16263f" cxLeft={46} cxRight={74} cy={64} scale={1.1} />

      {/* Cheeks */}
      <ellipse cx="35" cy="74" rx="5.5" ry="3" fill="#b04e31" opacity="0.28" />
      <ellipse cx="85" cy="74" rx="5.5" ry="3" fill="#b04e31" opacity="0.28" />

      {state === 'happy' ? (
        <path d="M51 77 Q60 88 69 77 Q60 81 51 77 Z" fill="#16263f" />
      ) : state === 'alert' ? (
        <ellipse cx="60" cy="80" rx="4.2" ry="5" fill="#16263f" />
      ) : (
        <path d="M53.5 78 Q60 83 66.5 78" stroke="#16263f" strokeWidth="2.4" fill="none" strokeLinecap="round" />
      )}

      {state === 'counting' || nudgeKind === 'redirect' ? <HorizonCue /> : null}
      {state === 'sleeping' ? <Zzz /> : null}
    </>
  )
}

function Robot({ state, nudgeKind }: { state: AvatarState; nudgeKind?: 'blink' | 'redirect' | null }): JSX.Element {
  const uid = useId().replace(/:/g, '')
  const shellGrad = `${uid}-bot-shell`
  const accent = state === 'alert' || nudgeKind === 'redirect' ? '#b04e31' : '#cb8748'

  return (
    <>
      <defs>
        <linearGradient id={shellGrad} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fbf2e4" />
          <stop offset="100%" stopColor="#e2d1b7" />
        </linearGradient>
      </defs>

      {/* Antenna */}
      <path d="M60 15 V26" stroke="#5a6b80" strokeWidth="3.2" strokeLinecap="round" />
      <circle cx="60" cy="12" r="4.8" fill={accent}>
        {state === 'alert' ? <animate attributeName="r" values="4.6;6.2;4.6" dur="0.9s" repeatCount="indefinite" /> : null}
      </circle>

      {/* Ear caps */}
      <rect x="17" y="45" width="7" height="20" rx="3.5" fill="#9a8b77" />
      <rect x="96" y="45" width="7" height="20" rx="3.5" fill="#9a8b77" />

      {/* Head */}
      <rect x="23" y="26" width="74" height="58" rx="18" fill={`url(#${shellGrad})`} stroke="#bfb09a" strokeWidth="1.2" />

      {/* Visor */}
      <rect x="30" y="34" width="60" height="39" rx="11" fill="#16263f" />
      <rect x="35" y="38" width="16" height="4.5" rx="2.2" fill="#f6e7d2" opacity="0.14" />

      <Eyes state={state} nudgeKind={nudgeKind} color={accent} cxLeft={48} cxRight={72} cy={52} scale={0.9} blink />

      {state === 'happy' ? (
        <path d="M53 63 Q60 69 67 63" stroke={accent} strokeWidth="2.3" fill="none" strokeLinecap="round" />
      ) : state === 'alert' ? (
        <rect x="56" y="61" width="8" height="4.5" rx="2" fill={accent} />
      ) : (
        <path d="M54 64 H66" stroke={accent} strokeWidth="2.2" strokeLinecap="round" />
      )}

      {/* Compact torso + power core */}
      <rect x="37" y="84" width="46" height="22" rx="9" fill={`url(#${shellGrad})`} stroke="#bfb09a" strokeWidth="1.2" />
      <circle cx="60" cy="95" r="4.2" fill={accent} opacity="0.92" />
      <rect x="44" y="93.5" width="7" height="3" rx="1.5" fill="#9a8b77" />
      <rect x="69" y="93.5" width="7" height="3" rx="1.5" fill="#9a8b77" />

      {state === 'counting' || nudgeKind === 'redirect' ? <HorizonCue /> : null}
      {state === 'sleeping' ? <Zzz /> : null}
    </>
  )
}

export function BuiltinAvatar({ id, state, className, nudgeKind = null }: Props): JSX.Element {
  const art =
    id === 'dog' ? (
      <Dog state={state} nudgeKind={nudgeKind} />
    ) : id === 'blob' ? (
      <Blob state={state} nudgeKind={nudgeKind} />
    ) : id === 'robot' ? (
      <Robot state={state} nudgeKind={nudgeKind} />
    ) : (
      <Cat state={state} nudgeKind={nudgeKind} />
    )
  return (
    <svg
      viewBox="0 0 120 120"
      className={`builtin-avatar ${className ?? ''}`}
      data-avatar={id}
      data-state={state}
      role="img"
      aria-label={`${id} avatar, ${state}`}
    >
      {art}
    </svg>
  )
}

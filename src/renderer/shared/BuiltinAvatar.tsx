import { useRef } from 'react'
import type { AvatarState } from '@shared/types'

interface Props {
  id: string
  state: AvatarState
  className?: string
}

function useGradientId(): string {
  const ref = useRef(`bb-${Math.random().toString(36).slice(2, 9)}`)
  return ref.current
}

interface EyesProps {
  state: AvatarState
  color?: string
  cxLeft?: number
  cxRight?: number
  cy?: number
  scale?: number
  blink?: boolean
}

function Eyes({
  state,
  color = '#33261f',
  cxLeft = 47,
  cxRight = 73,
  cy = 57,
  scale = 1,
  blink = true
}: EyesProps): JSX.Element {
  if (state === 'happy') {
    return (
      <g stroke={color} strokeWidth={3.4} strokeLinecap="round" fill="none">
        <path d={`M${cxLeft - 6} ${cy + 2} Q${cxLeft} ${cy - 7} ${cxLeft + 6} ${cy + 2}`} />
        <path d={`M${cxRight - 6} ${cy + 2} Q${cxRight} ${cy - 7} ${cxRight + 6} ${cy + 2}`} />
      </g>
    )
  }
  if (state === 'sleeping') {
    return (
      <g stroke={color} strokeWidth={3.2} strokeLinecap="round" fill="none">
        <path d={`M${cxLeft - 6} ${cy} Q${cxLeft} ${cy + 5} ${cxLeft + 6} ${cy}`} />
        <path d={`M${cxRight - 6} ${cy} Q${cxRight} ${cy + 5} ${cxRight + 6} ${cy}`} />
      </g>
    )
  }
  const alert = state === 'alert'
  const rx = (alert ? 5.4 : 4.2) * scale
  const ry = (alert ? 7.4 : 6.2) * scale
  const lookUp = state === 'counting' ? -1.5 : 0
  return (
    <g className={blink ? 'blink-eye' : undefined} fill={color}>
      <ellipse cx={cxLeft} cy={cy + lookUp} rx={rx} ry={ry} />
      <ellipse cx={cxRight} cy={cy + lookUp} rx={rx} ry={ry} />
      <circle cx={cxLeft + 1.5} cy={cy + lookUp - 2} r={1.4} fill="#fff" opacity={0.85} />
      <circle cx={cxRight + 1.5} cy={cy + lookUp - 2} r={1.4} fill="#fff" opacity={0.85} />
    </g>
  )
}

function Zzz(): JSX.Element {
  return (
    <g className="zzz" fill="#8aa4ff" fontFamily="system-ui, sans-serif" fontWeight={700}>
      <text x="90" y="34" fontSize="13">z</text>
      <text x="98" y="24" fontSize="10">z</text>
      <text x="104" y="16" fontSize="8">z</text>
    </g>
  )
}

function Cat({ state }: { state: AvatarState }): JSX.Element {
  const grad = useGradientId()
  return (
    <>
      <defs>
        <linearGradient id={grad} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffe3c2" />
          <stop offset="100%" stopColor="#f6c58e" />
        </linearGradient>
      </defs>
      <path d="M23 40 L30 10 L51 27 Z" fill="#f6c58e" />
      <path d="M97 40 L90 10 L69 27 Z" fill="#f6c58e" />
      <path d="M31 34 L34 20 L44 29 Z" fill="#ffb3b8" />
      <path d="M89 34 L86 20 L76 29 Z" fill="#ffb3b8" />
      <ellipse cx="60" cy="62" rx="42" ry="36" fill={`url(#${grad})`} />
      <ellipse cx="60" cy="74" rx="24" ry="17" fill="#fff1de" opacity="0.75" />
      <path d="M42 32 q4 8 8 1" stroke="#e0a76c" strokeWidth="3" fill="none" strokeLinecap="round" />
      <path d="M64 30 q5 8 9 0" stroke="#e0a76c" strokeWidth="3" fill="none" strokeLinecap="round" />
      <path d="M78 36 q4 7 8 1" stroke="#e0a76c" strokeWidth="3" fill="none" strokeLinecap="round" />
      <Eyes state={state} />
      <ellipse cx="35" cy="70" rx="6" ry="3.4" fill="#ffb3b8" opacity="0.6" />
      <ellipse cx="85" cy="70" rx="6" ry="3.4" fill="#ffb3b8" opacity="0.6" />
      <path d="M57 67 L63 67 L60 71 Z" fill="#e2737c" />
      {state === 'happy' ? (
        <>
          <path d="M52 73 Q60 84 68 73 Q60 88 52 73 Z" fill="#a33a46" />
          <path d="M56 80 Q60 85 64 80 Q60 78 56 80 Z" fill="#ff8d9b" />
        </>
      ) : (
        <>
          <path d="M52 72 Q55 76 58 72" stroke="#8a5a44" strokeWidth="2" fill="none" strokeLinecap="round" />
          <path d="M62 72 Q65 76 68 72" stroke="#8a5a44" strokeWidth="2" fill="none" strokeLinecap="round" />
        </>
      )}
      <g stroke="#f2dcbf" strokeWidth="1.6" strokeLinecap="round">
        <path d="M20 63 L8 60" />
        <path d="M20 69 L9 71" />
        <path d="M100 63 L112 60" />
        <path d="M100 69 L111 71" />
      </g>
      {state === 'alert' ? (
        <g fill="#f6d365">
          <path d="M18 22 l2.5 6 6 2.5 -6 2.5 -2.5 6 -2.5-6 -6-2.5 6-2.5z" opacity="0.9" />
          <path d="M103 14 l2 5 5 2 -5 2 -2 5 -2-5 -5-2 5-2z" opacity="0.7" />
        </g>
      ) : null}
      {state === 'sleeping' ? <Zzz /> : null}
    </>
  )
}

function Dog({ state }: { state: AvatarState }): JSX.Element {
  const grad = useGradientId()
  return (
    <>
      <defs>
        <linearGradient id={grad} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#e6b985" />
          <stop offset="100%" stopColor="#cf9459" />
        </linearGradient>
      </defs>
      <ellipse cx="22" cy="62" rx="13" ry="24" fill="#a9663a" transform="rotate(12 22 62)" />
      <ellipse cx="98" cy="62" rx="13" ry="24" fill="#a9663a" transform="rotate(-12 98 62)" />
      <ellipse cx="60" cy="58" rx="38" ry="36" fill={`url(#${grad})`} />
      <ellipse cx="60" cy="72" rx="25" ry="19" fill="#f7e2c8" />
      <path d="M44 30 q5 -8 10 0" stroke="#b97a45" strokeWidth="4" fill="none" strokeLinecap="round" />
      <path d="M76 30 q5 -8 10 0" stroke="#b97a45" strokeWidth="4" fill="none" strokeLinecap="round" />
      <Eyes state={state} cy={55} blink />
      <ellipse cx="60" cy="68" rx="7" ry="5.5" fill="#3a2a24" />
      <ellipse cx="58" cy="66.5" rx="2" ry="1.4" fill="#fff" opacity="0.55" />
      {state === 'happy' ? (
        <>
          <path d="M50 76 Q60 90 70 76 Z" fill="#7c3f3f" />
          <path d="M55 79 Q60 86 65 79 Q60 76 55 79 Z" fill="#ff8d9b" />
        </>
      ) : (
        <>
          <path d="M60 73 L60 77" stroke="#3a2a24" strokeWidth="2" strokeLinecap="round" />
          <path d="M54 78 Q57 81 60 77" stroke="#3a2a24" strokeWidth="2" fill="none" strokeLinecap="round" />
          <path d="M66 78 Q63 81 60 77" stroke="#3a2a24" strokeWidth="2" fill="none" strokeLinecap="round" />
        </>
      )}
      {state === 'alert' ? (
        <path d="M40 40 q10 -6 16 1" stroke="#8a5a30" strokeWidth="3" fill="none" strokeLinecap="round" />
      ) : null}
      {state === 'sleeping' ? <Zzz /> : null}
    </>
  )
}

function Blob({ state }: { state: AvatarState }): JSX.Element {
  const grad = useGradientId()
  return (
    <>
      <defs>
        <linearGradient id={grad} x1="0.1" y1="0" x2="0.9" y2="1">
          <stop offset="0%" stopColor="#6ee7d8" />
          <stop offset="100%" stopColor="#2bb6a8" />
        </linearGradient>
      </defs>
      <path
        d="M60 14 C94 14 108 42 106 66 C104 94 84 106 60 106 C36 106 16 94 14 66 C12 42 26 14 60 14 Z"
        fill={`url(#${grad})`}
      />
      <ellipse cx="42" cy="36" rx="12" ry="8" fill="#fff" opacity="0.22" transform="rotate(-24 42 36)" />
      <Eyes state={state} color="#0b3d3a" cxLeft={44} cxRight={76} cy={61} scale={1.15} />
      <ellipse cx="34" cy="72" rx="6" ry="3" fill="#ff9fb2" opacity="0.45" />
      <ellipse cx="86" cy="72" rx="6" ry="3" fill="#ff9fb2" opacity="0.45" />
      {state === 'happy' ? (
        <path d="M49 76 Q60 92 71 76 Q60 82 49 76 Z" fill="#0b3d3a" />
      ) : state === 'alert' ? (
        <ellipse cx="60" cy="79" rx="5" ry="6" fill="#0b3d3a" />
      ) : (
        <path d="M53 77 Q60 83 67 77" stroke="#0b3d3a" strokeWidth="2.6" fill="none" strokeLinecap="round" />
      )}
      {state === 'alert' ? (
        <g stroke="#b6fff4" strokeWidth="3" strokeLinecap="round">
          <path d="M24 34 L18 27" />
          <path d="M96 34 L102 27" />
        </g>
      ) : null}
      {state === 'sleeping' ? <Zzz /> : null}
    </>
  )
}

function Robot({ state }: { state: AvatarState }): JSX.Element {
  const grad = useGradientId()
  return (
    <>
      <defs>
        <linearGradient id={grad} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#dbe6f3" />
          <stop offset="100%" stopColor="#a9bdd4" />
        </linearGradient>
      </defs>
      <path d="M60 14 L60 24" stroke="#7d93ad" strokeWidth="3.5" strokeLinecap="round" />
      <circle cx="60" cy="11" r="5" fill={state === 'alert' ? '#ffcf5c' : '#79e3c7'}>
        {state === 'alert' ? <animate attributeName="r" values="5;6.4;5" dur="0.8s" repeatCount="indefinite" /> : null}
      </circle>
      <rect x="19" y="25" width="82" height="74" rx="20" fill={`url(#${grad})`} />
      <rect x="27" y="35" width="66" height="44" rx="12" fill="#102033" />
      <rect x="32" y="40" width="17" height="7" rx="3.5" fill="#fff" opacity="0.08" />
      <g>
        <Eyes state={state} color="#79e3c7" cxLeft={48} cxRight={72} cy={57} scale={0.85} blink={false} />
      </g>
      {state === 'happy' ? (
        <path d="M52 70 Q60 78 68 70" stroke="#79e3c7" strokeWidth="2.6" fill="none" strokeLinecap="round" />
      ) : state === 'alert' ? (
        <rect x="55" y="68" width="10" height="7" rx="2" fill="#ffcf5c" />
      ) : (
        <path d="M54 69 H66" stroke="#79e3c7" strokeWidth="2.4" strokeLinecap="round" />
      )}
      <rect x="42" y="84" width="36" height="5" rx="2.5" fill="#7d93ad" opacity="0.5" />
      <circle cx="30" cy="85" r="3" fill="#7d93ad" />
      <circle cx="90" cy="85" r="3" fill="#7d93ad" />
      {state === 'alert' ? (
        <g fill="#ffcf5c">
          <path d="M13 20 l2 5 5 2 -5 2 -2 5 -2-5 -5-2 5-2z" />
          <path d="M104 20 l2 5 5 2 -5 2 -2 5 -2-5 -5-2 5-2z" />
        </g>
      ) : null}
      {state === 'sleeping' ? <Zzz /> : null}
    </>
  )
}

export function BuiltinAvatar({ id, state, className }: Props): JSX.Element {
  const art =
    id === 'dog' ? <Dog state={state} /> : id === 'blob' ? <Blob state={state} /> : id === 'robot' ? <Robot state={state} /> : <Cat state={state} />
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

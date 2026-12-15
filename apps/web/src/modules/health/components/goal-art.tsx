const goalKinds = ["lose_fat", "gain_muscle", "maintain", "stay_healthy"] as const;
export type GoalArtKind = (typeof goalKinds)[number];

export function isGoalArt(key: string): key is GoalArtKind {
  return (goalKinds as readonly string[]).includes(key);
}

// nnkienn: bốn mục tiêu dùng cùng linh vật, cùng nền và cùng cỡ, chỉ khác một cử chỉ
export function GoalArt({ kind }: { kind: GoalArtKind }) {
  const id = `goal-${kind}`;
  return <svg viewBox="0 0 640 240" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs>
      <linearGradient id={`${id}-sky`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#ffdcd2" />
        <stop offset=".55" stopColor="#fff4ec" />
        <stop offset="1" stopColor="#d6ecff" />
      </linearGradient>
      <linearGradient id={`${id}-body`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#ff8d6e" />
        <stop offset="1" stopColor="#ef5a52" />
      </linearGradient>
      <linearGradient id={`${id}-leaf`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#3fd2b8" />
        <stop offset="1" stopColor="#0b8f7d" />
      </linearGradient>
      <radialGradient id={`${id}-shine`} cx=".32" cy=".22" r=".55">
        <stop offset="0" stopColor="#fff" stopOpacity=".5" />
        <stop offset="1" stopColor="#fff" stopOpacity="0" />
      </radialGradient>
      <linearGradient id={`${id}-belly`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#fff8ee" />
        <stop offset="1" stopColor="#ffe9d6" />
      </linearGradient>
    </defs>
    <rect width="640" height="240" fill={`url(#${id}-sky)`} />
    <circle cx="320" cy="124" r="96" fill="#fff" opacity=".5" />
    <ellipse cx="320" cy="214" rx="168" ry="18" fill="#fff" opacity=".72" />
    {kind === "lose_fat" && <g stroke="#c12b11" strokeWidth="6" strokeLinecap="round" opacity=".55" fill="none">
      <path d="M108 92h52" />
      <path d="M92 120h70" />
      <path d="M116 148h40" />
    </g>}
    {kind === "maintain" && <rect x="196" y="186" width="248" height="22" rx="11" fill="#3fd2b8" />}
    {kind === "stay_healthy" && <g>
      <circle cx="492" cy="62" r="26" fill="#ffe08a" />
      <circle cx="492" cy="62" r="15" fill="#fff6d4" />
      <path d="M108 78c0-10 8-16 16-10 8-6 16 0 16 10 0 14-16 24-16 24s-16-10-16-24z" fill="#e14c33" />
      <path d="M148 64c0-8 6-12 11-8 5-4 11 0 11 8 0 10-11 18-11 18s-11-8-11-18z" fill="#e14c33" opacity=".85" />
    </g>}
    <g transform={kind === "lose_fat" ? "translate(201 18) scale(.6) rotate(-16 192 170)" : "translate(201 18) scale(.6)"}>
      <Peach id={id} stride={kind === "lose_fat"} />
    </g>
    {kind === "gain_muscle" && <g transform="translate(448 96)">
      <rect x="22" y="28" width="92" height="16" rx="8" fill="#172137" />
      <rect y="8" width="28" height="56" rx="12" fill="#c12b11" />
      <rect x="108" y="8" width="28" height="56" rx="12" fill="#c12b11" />
    </g>}
  </svg>;
}

function Peach({ id, stride }: { id: string; stride: boolean }) {
  return <g>
    <path d="M192 76c-6-22-2-44 14-60" fill="none" stroke="#0b8f7d" strokeWidth="9" strokeLinecap="round" />
    <path d="M204 22c22-20 58-22 78-6-16 26-52 34-78 6z" fill={`url(#${id}-leaf)`} />
    <path d="M206 22c20-6 44-8 66-4" fill="none" stroke="#ffffff" strokeOpacity=".55" strokeWidth="4" strokeLinecap="round" />
    <path d="M190 30c-18-18-48-18-64-4 14 22 44 26 64 4z" fill={`url(#${id}-leaf)`} />
    <rect x={stride ? 96 : 114} y={stride ? 292 : 284} width="58" height="40" rx="20" fill="#d9454a" transform={stride ? "rotate(-16 125 312)" : undefined} />
    <rect x={stride ? 230 : 212} y={stride ? 276 : 284} width="58" height="40" rx="20" fill="#d9454a" transform={stride ? "rotate(14 259 296)" : undefined} />
    <path d="M192 62c86 0 150 44 150 126 0 74-60 114-150 114S42 262 42 188C42 106 106 62 192 62z" fill={`url(#${id}-body)`} />
    <path d="M192 62c86 0 150 44 150 126 0 74-60 114-150 114S42 262 42 188C42 106 106 62 192 62z" fill={`url(#${id}-shine)`} />
    <ellipse cx="192" cy="236" rx="78" ry="50" fill={`url(#${id}-belly)`} />
    <path d="M174 252c0-24 18-38 38-40 2 22-14 40-38 40z" fill={`url(#${id}-leaf)`} />
    <path d="M174 252c8-10 16-18 28-26" fill="none" stroke="#fff" strokeOpacity=".7" strokeWidth="3" strokeLinecap="round" />
    <ellipse cx="140" cy="150" rx="17" ry="21" fill="#2a1a1d" />
    <ellipse cx="244" cy="150" rx="17" ry="21" fill="#2a1a1d" />
    <circle cx="146" cy="142" r="6.5" fill="#fff" />
    <circle cx="250" cy="142" r="6.5" fill="#fff" />
    <circle cx="135" cy="158" r="3" fill="#fff" fillOpacity=".7" />
    <circle cx="239" cy="158" r="3" fill="#fff" fillOpacity=".7" />
    <ellipse cx="108" cy="182" rx="20" ry="12" fill="#ff5f7e" fillOpacity=".45" />
    <ellipse cx="276" cy="182" rx="20" ry="12" fill="#ff5f7e" fillOpacity=".45" />
    <path d="M174 174c6 14 30 14 36 0z" fill="#2a1a1d" />
    <path d="M182 181c6 4 14 4 20 0-3 5-17 5-20 0z" fill="#ff7c86" />
  </g>;
}

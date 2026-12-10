import { useId, type CSSProperties, type ReactNode } from 'react'
import type { Product } from '../../shared/catalog.ts'

interface Paint {
  /** Объёмная заливка основным и дополнительным цветом */
  main: string
  accent: string
  gold: string
  shine: string
  clip: string
}

const shade = (color: string, other: string, share: number) =>
  ({ stopColor: `color-mix(in srgb, ${color} ${share}%, ${other})` }) as CSSProperties

function Volume({ id, color }: { id: string; color: string }) {
  return (
    <radialGradient id={id} cx=".35" cy=".3" r=".85">
      <stop offset="0" style={shade(color, '#fff', 62)} />
      <stop offset=".5" style={shade(color, '#fff', 100)} />
      <stop offset="1" style={shade(color, '#000', 62)} />
    </radialGradient>
  )
}

const cap = (y: number, { gold }: Paint) => (
  <>
    <path d={`M100 ${y - 24} V6`} stroke="#b59a5b" strokeWidth="1.5" fill="none" />
    <circle cx="100" cy={y - 18} r="7" fill="none" stroke={gold} strokeWidth="3.5" />
    <rect x="86" y={y - 13} width="28" height="20" rx="5" fill={gold} />
    <path d={`M92 ${y - 9} V${y + 3} M100 ${y - 9} V${y + 3} M108 ${y - 9} V${y + 3}`} stroke="#000" strokeOpacity=".15" strokeWidth="2" />
  </>
)

function ball(paint: Paint, decoration?: ReactNode) {
  return (
    <>
      {cap(52, paint)}
      <circle cx="100" cy="115" r="62" fill={paint.main} />
      {decoration && <g clipPath={paint.clip}>{decoration}</g>}
      <circle cx="100" cy="115" r="62" fill={paint.shine} />
      <ellipse cx="76" cy="88" rx="9" ry="16" fill="#fff" opacity=".55" transform="rotate(38 76 88)" />
    </>
  )
}

function drawing({ shape, accent: accentColor }: Product['art'], paint: Paint): ReactNode {
  const { main, accent, gold } = paint

  switch (shape) {
    case 'ball':
      return ball(paint)
    case 'stripes':
      return ball(
        paint,
        <g stroke={accentColor} fill="none">
          <path d="M30 99 Q100 124 170 99" strokeWidth="9" />
          <path d="M30 123 Q100 148 170 123" strokeWidth="3" />
          <path d="M30 141 Q100 166 170 141" strokeWidth="9" />
        </g>,
      )
    case 'dots':
      return ball(
        paint,
        <g fill={accentColor}>
          {[[72, 130, 8], [104, 76, 6], [132, 106, 9], [108, 152, 7], [96, 111, 5], [62, 104, 4], [140, 144, 5]].map(
            ([x, y, r]) => <circle key={`${x}-${y}`} cx={x} cy={y} r={r} />,
          )}
        </g>,
      )
    case 'snowflake':
      return ball(
        paint,
        <g stroke={accentColor} strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round">
          {[0, 60, 120].map((angle) => (
            <path
              key={angle}
              transform={`rotate(${angle} 100 117)`}
              d="M100 80 V154 M90 88 L100 98 L110 88 M90 146 L100 136 L110 146"
              fill="none"
            />
          ))}
        </g>,
      )
    case 'star':
      return (
        <>
          <path
            d="M100 22 L121 76 L178 79 L133 115 L149 170 L100 139 L51 170 L67 115 L22 79 L79 76 Z"
            fill={main}
            stroke={main}
            strokeWidth="8"
            strokeLinejoin="round"
          />
          <path d="M100 60 L110 93 L143 102 L110 112 L100 143 L90 112 L57 102 L90 93 Z" fill={accentColor} />
        </>
      )
    case 'bell':
      return (
        <>
          {cap(52, paint)}
          <circle cx="100" cy="164" r="13" fill={accent} />
          <path d="M100 52 C58 52 62 108 52 137 C48 148 40 150 40 156 Q40 160 46 160 H154 Q160 160 160 156 C160 150 152 148 148 137 C138 108 142 52 100 52 Z" fill={main} />
          <path d="M100 60 L68 44 V76 Z M100 60 L132 44 V76 Z" fill={accent} />
          <circle cx="100" cy="60" r="9" fill={accent} />
        </>
      )
    case 'cone':
      return (
        <>
          {cap(48, paint)}
          <ellipse cx="100" cy="114" rx="46" ry="66" fill={main} />
          <g stroke={accentColor} strokeWidth="3.5" fill="none" strokeLinecap="round" opacity=".85">
            {[76, 98, 120, 142, 162].map((y, row) =>
              (row % 2 ? [82, 118] : [70, 100, 130]).map((x) =>
                row === 4 && x !== 100 ? null : (
                  <path key={`${x}-${y}`} d={`M${x - 12} ${y - 6} Q${x} ${y + 10} ${x + 12} ${y - 6}`} />
                ),
              ),
            )}
          </g>
        </>
      )
    case 'snowman':
      return (
        <>
          <circle cx="100" cy="140" r="44" fill={main} />
          <circle cx="100" cy="78" r="31" fill={main} />
          <rect x="76" y="24" width="48" height="30" rx="5" fill="#2c2f45" />
          <rect x="64" y="49" width="72" height="9" rx="4.5" fill="#2c2f45" />
          <path d="M72 101 Q100 116 128 101 L130 114 Q100 129 70 114 Z M112 114 L128 148 L114 152 L102 118 Z" fill={accent} />
          <g fill="#2c2f45">
            <circle cx="90" cy="72" r="3.5" />
            <circle cx="110" cy="72" r="3.5" />
            <circle cx="100" cy="134" r="4" />
            <circle cx="100" cy="152" r="4" />
          </g>
          <path d="M100 80 L124 87 L100 91 Z" fill="#f08a2c" />
        </>
      )
    case 'cane':
      return (
        <g fill="none" strokeLinecap="round" strokeWidth="24">
          <path d="M78 168 V70 C78 26 142 26 142 70 V84" stroke={main} />
          <path d="M78 168 V70 C78 26 142 26 142 70 V84" stroke={accentColor} strokeDasharray="13 21" strokeLinecap="butt" />
        </g>
      )
    case 'house':
      return (
        <>
          {cap(42, paint)}
          <rect x="52" y="94" width="96" height="76" rx="8" fill={main} />
          <path d="M100 40 L166 100 H34 Z" fill="#7d4421" />
          <path d="M100 40 L166 100 Q150 112 136 98 Q120 112 100 97 Q82 112 66 98 Q50 112 34 100 Z" fill={accent} />
          <rect x="66" y="120" width="26" height="26" rx="5" fill="#ffd36b" />
          <path d="M79 120 V146 M66 133 H92" stroke="#7d4421" strokeWidth="3" />
          <path d="M108 170 V134 Q122 118 136 134 V170 Z" fill="#5f3319" />
        </>
      )
    case 'garland':
      return (
        <>
          <path d="M4 46 Q52 104 100 56 T196 54 M4 112 Q52 168 100 122 T196 120" stroke="#8a93a8" strokeWidth="2.5" fill="none" />
          {[[30, 71], [62, 76], [100, 56], [138, 39], [170, 42], [30, 136], [62, 142], [100, 122], [138, 105], [170, 108]].map(
            ([x, y], index) => (
              <g key={`${x}-${y}`}>
                <circle cx={x} cy={y + 18} r="18" fill={index % 3 ? main : accent} opacity=".22" />
                <rect x={x - 4} y={y} width="8" height="9" rx="2" fill="#9aa3b5" />
                <ellipse cx={x} cy={y + 19} rx="7.5" ry="11.5" fill={index % 3 ? main : accent} />
              </g>
            ),
          )}
        </>
      )
    case 'set':
      return (
        <>
          {[[62, 84, main], [138, 84, accent], [100, 132, gold]].map(([x, y, fill]) => (
            <g key={`${x}-${y}`}>
              <rect x={Number(x) - 10} y={Number(y) - 46} width="20" height="14" rx="4" fill={gold} />
              <circle cx={x} cy={y} r="36" fill={String(fill)} />
              <ellipse cx={Number(x) - 13} cy={Number(y) - 14} rx="5" ry="9" fill="#fff" opacity=".5" transform={`rotate(38 ${Number(x) - 13} ${Number(y) - 14})`} />
            </g>
          ))}
        </>
      )
  }
}

export function OrnamentArt({ product, decorative }: { product: Product; decorative?: boolean }) {
  const id = useId()
  const paint: Paint = {
    main: `url(#${id}-main)`,
    accent: `url(#${id}-accent)`,
    gold: `url(#${id}-gold)`,
    shine: `url(#${id}-shine)`,
    clip: `url(#${id}-clip)`,
  }

  return (
    <svg
      className="ornament"
      viewBox="0 0 200 200"
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : product.name}
      aria-hidden={decorative}
      style={{ '--tint': product.art.tint } as CSSProperties}
    >
      <defs>
        <Volume id={`${id}-main`} color={product.art.main} />
        <Volume id={`${id}-accent`} color={product.art.accent} />
        <Volume id={`${id}-gold`} color="#dcae45" />
        <radialGradient id={`${id}-shine`} cx=".35" cy=".3" r=".8">
          <stop offset=".45" stopColor="#000" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity=".32" />
        </radialGradient>
        <radialGradient id={`${id}-floor`}>
          <stop offset="0" stopColor="#000" stopOpacity=".28" />
          <stop offset="1" stopColor="#000" stopOpacity="0" />
        </radialGradient>
        <clipPath id={`${id}-clip`}>
          <circle cx="100" cy="115" r="62" />
        </clipPath>
      </defs>
      <ellipse cx="100" cy="187" rx="56" ry="8" fill={`url(#${id}-floor)`} />
      {drawing(product.art, paint)}
    </svg>
  )
}

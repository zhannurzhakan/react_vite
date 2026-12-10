import { useId, type ReactNode } from 'react'
import type { Product } from '../../shared/catalog.ts'

const cap = (y: number) => (
  <>
    <path d={`M100 ${y - 22} V8`} stroke="#9a8456" strokeWidth="2" fill="none" />
    <circle cx="100" cy={y - 18} r="7" fill="none" stroke="#c99a35" strokeWidth="4" />
    <rect x="86" y={y - 12} width="28" height="18" rx="4" fill="#d9a93f" />
  </>
)

function ball(fill: string, decoration?: ReactNode, clipId?: string) {
  return (
    <>
      {cap(52)}
      <circle cx="100" cy="116" r="62" fill={fill} />
      {decoration && <g clipPath={`url(#${clipId})`}>{decoration}</g>}
      <ellipse cx="76" cy="92" rx="12" ry="20" fill="#fff" opacity=".35" transform="rotate(35 76 92)" />
    </>
  )
}

function drawing({ shape, main, accent }: Product['art'], clipId: string): ReactNode {
  switch (shape) {
    case 'ball':
      return ball(main)
    case 'stripes':
      return ball(
        main,
        <g stroke={accent} fill="none">
          <path d="M30 100 Q100 125 170 100" strokeWidth="9" />
          <path d="M30 124 Q100 149 170 124" strokeWidth="4" />
          <path d="M30 142 Q100 167 170 142" strokeWidth="9" />
        </g>,
        clipId,
      )
    case 'dots':
      return ball(
        main,
        <g fill={accent}>
          {[[72, 130, 8], [104, 78, 6], [132, 108, 9], [108, 152, 7], [96, 112, 5], [62, 104, 4], [140, 145, 5]].map(
            ([x, y, r]) => <circle key={`${x}-${y}`} cx={x} cy={y} r={r} />,
          )}
        </g>,
        clipId,
      )
    case 'snowflake':
      return ball(
        main,
        <g stroke={accent} strokeWidth="5" strokeLinecap="round">
          {[0, 60, 120].map((angle) => (
            <path
              key={angle}
              transform={`rotate(${angle} 100 118)`}
              d="M100 80 V156 M90 88 L100 98 L110 88 M90 148 L100 138 L110 148"
              fill="none"
            />
          ))}
        </g>,
        clipId,
      )
    case 'star':
      return (
        <>
          <path
            d="M100 24 L120 78 L178 80 L132 116 L148 172 L100 140 L52 172 L68 116 L22 80 L80 78 Z"
            fill={main}
          />
          <path d="M100 62 L109 94 L142 102 L110 112 L100 144 L90 112 L58 102 L91 94 Z" fill={accent} />
        </>
      )
    case 'bell':
      return (
        <>
          {cap(52)}
          <path d="M100 52 C58 52 62 108 52 138 L40 156 H160 L148 138 C138 108 142 52 100 52 Z" fill={main} />
          <circle cx="100" cy="168" r="13" fill="#a8730f" />
          <path d="M100 58 L68 42 V74 Z M100 58 L132 42 V74 Z" fill={accent} />
          <circle cx="100" cy="58" r="9" fill={accent} />
        </>
      )
    case 'cone':
      return (
        <>
          {cap(48)}
          <ellipse cx="100" cy="116" rx="46" ry="68" fill={main} />
          <g stroke={accent} strokeWidth="4" fill="none" strokeLinecap="round">
            {[78, 100, 122, 144, 164].map((y, row) =>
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
          <circle cx="100" cy="146" r="44" fill={main} />
          <circle cx="100" cy="82" r="31" fill={main} />
          <rect x="76" y="28" width="48" height="30" rx="3" fill="#2d2a33" />
          <rect x="64" y="54" width="72" height="8" rx="4" fill="#2d2a33" />
          <path d="M72 106 Q100 120 128 106 L130 118 Q100 132 70 118 Z M112 118 L128 152 L114 156 L102 122 Z" fill={accent} />
          <g fill="#2d2a33">
            <circle cx="90" cy="76" r="3.5" />
            <circle cx="110" cy="76" r="3.5" />
            <circle cx="100" cy="136" r="4" />
            <circle cx="100" cy="154" r="4" />
          </g>
          <path d="M100 84 L124 91 L100 94 Z" fill="#e8822b" />
        </>
      )
    case 'cane':
      return (
        <g fill="none" strokeLinecap="round" strokeWidth="24">
          <path d="M78 174 V72 C78 28 142 28 142 72 V86" stroke={main} />
          <path
            d="M78 174 V72 C78 28 142 28 142 72 V86"
            stroke={accent}
            strokeDasharray="13 21"
            strokeLinecap="butt"
          />
        </g>
      )
    case 'house':
      return (
        <>
          {cap(44)}
          <rect x="52" y="96" width="96" height="76" rx="4" fill={main} />
          <path d="M100 42 L166 102 H34 Z" fill="#7d4421" />
          <path d="M100 42 L166 102 Q150 114 136 100 Q120 114 100 99 Q82 114 66 100 Q50 114 34 102 Z" fill={accent} />
          <rect x="66" y="122" width="26" height="26" rx="3" fill="#ffd36b" />
          <path d="M79 122 V148 M66 135 H92" stroke={main} strokeWidth="3" />
          <path d="M108 172 V136 Q122 120 136 136 V172 Z" fill="#5f3319" />
        </>
      )
    case 'garland':
      return (
        <>
          <path d="M4 52 Q52 110 100 62 T196 60 M4 124 Q52 180 100 134 T196 132" stroke="#8fb3a2" strokeWidth="3" fill="none" />
          {[[30, 77], [62, 82], [100, 62], [138, 45], [170, 48], [30, 148], [62, 154], [100, 134], [138, 117], [170, 120]].map(
            ([x, y], index) => (
              <g key={`${x}-${y}`}>
                <circle cx={x} cy={y + 17} r="17" fill={index % 3 ? main : accent} opacity=".25" />
                <rect x={x - 4} y={y} width="8" height="9" fill="#c8d4cd" />
                <ellipse cx={x} cy={y + 18} rx="7" ry="11" fill={index % 3 ? main : accent} />
              </g>
            ),
          )}
        </>
      )
    case 'set':
      return (
        <>
          {[[62, 86, main], [138, 86, accent], [100, 134, '#d99a1e']].map(([x, y, fill]) => (
            <g key={`${x}-${y}`}>
              <rect x={Number(x) - 10} y={Number(y) - 46} width="20" height="14" rx="3" fill="#c99a35" />
              <circle cx={x} cy={y} r="36" fill={String(fill)} />
              <circle cx={Number(x) - 12} cy={Number(y) - 12} r="8" fill="#fff" opacity=".35" />
            </g>
          ))}
        </>
      )
  }
}

export function OrnamentArt({ product }: { product: Product }) {
  const clipId = useId()

  return (
    <svg
      className="ornament"
      viewBox="0 0 200 200"
      role="img"
      aria-label={product.name}
      style={{ background: product.art.background }}
    >
      <clipPath id={clipId}>
        <circle cx="100" cy="116" r="62" />
      </clipPath>
      {drawing(product.art, clipId)}
    </svg>
  )
}

/** Original artwork for the burrito-shop identity. Everything is inline SVG: no image requests. */

const FLAG_COLORS = ['#f2a90c', '#d6336c', '#0e7c7b', '#f6ebd3', '#5b8c2a', '#f2711c']

/** Papel picado: cut-paper bunting. Holes are real cut-outs, so the background shows through. */
export function PapelPicado() {
  return (
    <div className="picado" aria-hidden="true">
      {Array.from({ length: 30 }, (_, i) => (
        <svg key={i} viewBox="0 0 60 56" style={{ animationDelay: `${-(i % 7) * 0.45}s` }}>
          <path
            fill={FLAG_COLORS[i % FLAG_COLORS.length]}
            fillRule="evenodd"
            d="M2 2H58V44L51 53L44 44L37 53L30 44L23 53L16 44L9 53L2 44Z
               M30 12l8 10-8 10-8-10Z M30 18l-3 4 3 4 3-4Z
               M11 10a4 4 0 1 0 .1 0Z M49 10a4 4 0 1 0 .1 0Z
               M11 29a4 4 0 1 0 .1 0Z M49 29a4 4 0 1 0 .1 0Z
               M22 36h16v3H22Z"
          />
        </svg>
      ))}
    </div>
  )
}

export function Burrito({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 160 160" aria-hidden="true">
      <g transform="rotate(38 80 80)">
        {/* fillings peeking out of the open end */}
        <g stroke="#3b1f14" strokeWidth="2.5">
          <circle cx="60" cy="34" r="12" fill="#5b8c2a" />
          <circle cx="98" cy="33" r="11" fill="#5b8c2a" />
          <circle cx="76" cy="27" r="13" fill="#c8321a" />
          <circle cx="91" cy="24" r="9" fill="#f2a90c" />
          <ellipse cx="63" cy="22" rx="7" ry="5" fill="#f6ebd3" />
          <ellipse cx="86" cy="38" rx="9" ry="6" fill="#4a2416" />
        </g>
        {/* tortilla */}
        <path d="M46 38 Q80 56 114 38 L114 100 L46 100 Z" fill="#eac585" stroke="#3b1f14" strokeWidth="3.5" strokeLinejoin="round" />
        <g stroke="#a8702f" strokeWidth="4" strokeLinecap="round" fill="none" opacity="0.8">
          <path d="M58 62l14 8" /><path d="M88 56l16 9" /><path d="M66 82l18 10" />
        </g>
        {/* foil */}
        <path d="M42 90 L54 96 L66 88 L80 97 L94 89 L106 96 L118 90 L114 138 Q80 154 46 138 Z" fill="#dcdcd6" stroke="#3b1f14" strokeWidth="3.5" strokeLinejoin="round" />
        <g stroke="#8d918c" strokeWidth="2.5" fill="none" strokeLinecap="round">
          <path d="M55 105l12 14-6 16" /><path d="M86 108l-9 13 14 18" /><path d="M105 104l-8 20" />
        </g>
      </g>
    </svg>
  )
}

/** Retro travel-poster sun behind the sign. */
export function Sunburst() {
  return (
    <svg className="sunburst" viewBox="0 0 400 220" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      {Array.from({ length: 13 }, (_, i) => {
        const a = (Math.PI * i) / 13
        const b = a + Math.PI / 26
        return (
          <path key={i} fill="#f2a90c" opacity="0.2"
            d={`M200 220L${200 - Math.cos(a) * 420} ${220 - Math.sin(a) * 420}L${200 - Math.cos(b) * 420} ${220 - Math.sin(b) * 420}Z`} />
        )
      })}
      <circle cx="200" cy="220" r="92" fill="#f2a90c" opacity="0.35" />
      <circle cx="200" cy="220" r="62" fill="#f2711c" opacity="0.55" />
    </svg>
  )
}

export function Loader() {
  return (
    <div className="boot" role="status">
      <Burrito className="boot-burrito" />
      <strong>Rolling it up…</strong>
      <p>Warming the tortilla and folding in 300,000 line items</p>
    </div>
  )
}

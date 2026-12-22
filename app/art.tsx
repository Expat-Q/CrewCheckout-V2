import { memo } from 'react'
/* Deterministic landscape for event tickets. */
function landscape() {
  let seed = 3861
  function random() {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  function hills(y: number[], i: number) {
    let coords = '',
      trees = ''
    for (let x = 0; x < 601; x += 2) {
      const f = ((y.length - 1) * x) / 600,
        j = Math.floor(f)
      const level =
        y[j] +
        ((y[j + 1] ?? y[j]) - y[j]) * (f - j) +
        Math.sin(x * 0.08 + i) * 2 +
        Math.sin(x * 0.034) * 3 +
        random() * 3
      coords += x + ',' + level.toFixed(1) + ' '
      if (i >= 3) {
        const h =
          (i === 3 ? 6 : 13) * (1 + random() ** 5 * 2.7) * (x < 310 ? 0.5 : 1)
        trees +=
          'M' +
          x +
          ' ' +
          (level + 3).toFixed(1) +
          'l-3 -1 2 -' +
          (h * 0.36).toFixed(1) +
          ' -1 0 2 -' +
          (h * 0.64).toFixed(1) +
          ' 2 ' +
          (h * 0.64).toFixed(1) +
          ' -1 0 2 ' +
          (h * 0.36).toFixed(1) +
          'Z'
      }
    }
    return (
      <g
        key={i}
        fill={
          ['#d991a5', '#aa759e', '#805bae', '#4c3994', '#291e68', '#150e42'][i]
        }
      >
        <polygon points={'0,300 ' + coords + '600,300'} />
        <path d={trees} />
      </g>
    )
  }
  return [
    [150, 155, 133, 148, 118, 132, 109, 123, 105, 126, 104, 118, 124],
    [131, 145, 163, 152, 159, 136, 145, 125, 154, 133, 121, 141, 143],
    [94, 135, 138, 163, 151, 172, 155, 181, 158, 151, 141, 111, 99],
    [100, 128, 151, 174, 178, 191, 171, 180, 183, 168, 155, 142, 116],
    [145, 165, 170, 193, 188, 201, 230, 223, 198, 185, 165, 164, 145],
    [190, 180, 208, 230, 239, 256, 259, 245, 225, 225, 210, 183, 175],
  ].map(hills)
}
const layers = landscape()
export const Art = memo(function Art() {
  return (
    <svg
      aria-hidden="true"
      className="art"
      viewBox="0 0 600 270"
      preserveAspectRatio="xMidYMid slice"
    >
      <defs>
        <linearGradient id="dusksky" x2="0" y2="1">
          <stop stopColor="#7354dd" />
          <stop offset=".25" stopColor="#bc94ee" />
          <stop offset=".51" stopColor="#ffbc9c" />
          <stop offset=".72" stopColor="#ffb967" />
        </linearGradient>
        <linearGradient id="shade" x2="0" y2="1">
          <stop stopColor="#1b0f47" stopOpacity="0" />
          <stop offset="1" stopColor="#130e3b" stopOpacity=".97" />
        </linearGradient>
        <filter id="paper">
          <feTurbulence
            baseFrequency=".74"
            numOctaves="3"
            stitchTiles="stitch"
          />
        </filter>
      </defs>
      <path fill="url(#dusksky)" d="M0 0H600V270H0Z" />
      <circle cx="420" cy="110" r="62" fill="#fff3cc" />
      <path
        fill="#ffdfc4"
        opacity=".32"
        d="M0 79l220 -14 -64 10 94 1 -250 12ZM271 104l132 -7 -35 7 160 2 -231 4ZM435 52l165 -17v17Z"
      />
      {layers}
      <g fill="none" stroke="#281654" strokeWidth="2" strokeLinecap="round">
        <path d="M239 75q9 -1 13 6q4 -9 13 -10M275 56q8 0 10 5q4 -7 10 -6M293 85q5 0 8 4q3 -6 7 -6" />
      </g>
      <path filter="url(#paper)" opacity=".22" d="M0 0H600V270H0Z" />
      <path fill="url(#shade)" d="M0 118H600V270H0Z" />
    </svg>
  )
})

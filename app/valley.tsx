import { memo } from 'react'

// Shared ridgelines scale to the viewport. Trees are generated once per layer.
function panorama() {
  let seed = 411
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  function ridge(points: number[], color: string, forest: number) {
    let path = 'M0 410'
    for (let x = 0; x <= 1600; x += 2) {
      const f = (x * (points.length - 1)) / 1600
      const j = Math.floor(f)
      const y = Math.round(
        points[j] +
          ((points[j + 1] ?? points[j]) - points[j]) * (f - j) +
          Math.sin(x * 0.029) * 4 +
          Math.cos(x * 0.062) * 2 +
          (rand() - 0.5) * 5,
      )
      path += 'L' + x + ' ' + y
      if (forest && y < 399) {
        const h = Math.round(
          (0.25 + rand() ** 4) * forest * (0.32 + Math.abs(x - 800) / 800),
        )
        path += 'l-2 0 2 -' + h + ' 2 ' + h
      }
    }
    return <path key={color} d={path + 'V410Z'} fill={color} />
  }
  const back = [
    ridge(
      [
        145, 149, 125, 186, 167, 197, 223, 207, 186, 213, 172, 201, 181, 126,
        155, 104, 125,
      ],
      '#d5a9cf',
      0,
    ),
    ridge(
      [
        112, 128, 177, 159, 211, 231, 218, 235, 256, 224, 205, 232, 198, 179,
        142, 136, 89,
      ],
      '#b195d4',
      0,
    ),
    ridge(
      [
        120, 154, 168, 210, 219, 258, 241, 273, 268, 259, 246, 225, 239, 186,
        181, 145, 135,
      ],
      '#9076c8',
      5,
    ),
    ridge(
      [
        146, 184, 198, 211, 245, 274, 287, 280, 307, 285, 267, 269, 249, 220,
        187, 194, 151,
      ],
      '#7056b5',
      11,
    ),
  ]
  const banks = [
    ridge(
      [
        174, 197, 222, 245, 286, 305, 324, 337, 336, 344, 320, 301, 293, 278,
        239, 213, 200,
      ],
      '#523c97',
      18,
    ),
    ridge(
      [
        209, 236, 261, 290, 304, 325, 359, 381, 400, 378, 350, 331, 319, 294,
        277, 249, 213,
      ],
      '#342874',
      24,
    ),
    ridge(
      [
        241, 278, 292, 311, 340, 376, 396, 415, 425, 420, 400, 366, 351, 318,
        300, 266, 230,
      ],
      '#201955',
      34,
    ),
  ]
  let shimmer = ''
  for (let i = 0; i < 480; i++) {
    const y = rand() * 112
    const x = 930 - y * 1.9 + (rand() - 0.5) * (100 + 7 * y)
    shimmer +=
      'M' +
      Math.round(x) +
      ' ' +
      Math.round(295 + y) +
      'h' +
      Math.round(rand() * 24 + 2)
  }
  return { back, banks, shimmer }
}
const scene = panorama()
export const Valley = memo(function Valley() {
  return (
    <div className="horizon" aria-hidden="true">
      <div className="peaks">
        <svg viewBox="0 0 1600 410" preserveAspectRatio="none">
          <defs>
            <linearGradient id="lake" x2="0" y2="1">
              <stop stopColor="#f5bdc0" />
              <stop offset="1" stopColor="#8870e0" />
            </linearGradient>
            <filter id="speckle">
              <feTurbulence
                baseFrequency=".66"
                numOctaves="3"
                stitchTiles="stitch"
              />
            </filter>
            <linearGradient id="fade" x2="0" y2="1">
              <stop stopColor="white" stopOpacity="0" />
              <stop offset=".36" stopColor="white" />
            </linearGradient>
            <mask id="fadeNoise">
              <path d="M0 0H1600V410H0Z" fill="url(#fade)" />
            </mask>
            <path
              id="fir"
              d="M0 0l-4 22 2 -2 -6 18 4 -2 -8 20 6 -3 -10 20 7 -3 -11 23 17 -4v12h6V89l17 4 -11 -23 7 3 -10 -20 6 3 -8 -20 4 2 -6 -18 2 2Z"
            />
          </defs>
          <path
            fill="#fff8e9"
            opacity=".54"
            d="M0 72L261 81 154 86 390 96 0 93ZM935 132L1210 116 1170 124 1370 121 1030 137ZM1600 52L1320 71 1450 69 1260 85 1600 71ZM315 155L581 135 514 147 736 141Z"
          />
          {scene.back}
          <path d="M0 293H1600V410H0Z" fill="url(#lake)" />
          <path
            d={scene.shimmer}
            stroke="#ffebd2"
            strokeWidth="1.4"
            opacity=".65"
          />
          {scene.banks}
          <g fill="#201955">
            {[
              [-1, 120, 1.9],
              [53, 167, 1.5],
              [82, 226, 1.1],
              [130, 209, 1.3],
              [184, 255, 0.7],
              [227, 218, 1.1],
              [292, 269, 0.95],
              [342, 264, 0.8],
              [1390, 223, 1],
              [1450, 230, 1.2],
              [1500, 181, 1.3],
              [1530, 204, 1.1],
              [1566, 125, 1.65],
              [1600, 157, 1.8],
            ].map(([x, y, s]) => (
              <use
                key={x}
                href="#fir"
                transform={'translate(' + x + ' ' + y + ') scale(' + s + ')'}
              />
            ))}
          </g>
          <path
            d="M0 0H1600V410H0Z"
            filter="url(#speckle)"
            mask="url(#fadeNoise)"
            opacity=".16"
          />
        </svg>
      </div>
      <svg
        className="flock"
        viewBox="0 0 140 70"
        fill="none"
        stroke="#514684"
        strokeWidth="2.2"
        strokeLinecap="round"
      >
        <path d="M7 37q10 0 15 7q5 -10 14 -10M55 14q7 0 11 5q4 -7 11 -7M86 53q6 0 9 5q3 -6 9 -7M116 30q5 0 8 4q2 -5 7 -6" />
      </svg>
      {['near', 'far', 'tiny'].map((size, i) => (
        <svg className={'balloon ' + size} key={size} viewBox="0 0 110 149">
          <defs>
            <linearGradient id={'silk' + i} x1=".08" x2=".96" y1=".68" y2=".3">
              <stop stopColor="#30226d" stopOpacity=".7" />
              <stop offset=".5" stopColor="#6848ac" stopOpacity=".2" />
              <stop offset="1" stopColor="#ffc3a5" stopOpacity=".42" />
            </linearGradient>
          </defs>
          <g stroke="#554481" strokeWidth="1.5">
            <path d="M42 109L50 135M68 109L60 135" />
          </g>
          <path fill="#493574" d="M46 133h18l-2 10H48Z" />
          <path
            fill={i === 1 ? '#f28a70' : '#6641ce'}
            d="M55 3C13 3 -8 38 10 74Q15 84 43 117L45 122H65L67 117Q95 84 100 74C118 38 97 3 55 3Z"
          />
          <path
            fill="#fff2dc"
            d="M54 3Q2 16 26 77L47 117H51Q14 19 54 3M56 3Q108 16 84 77L63 117H59Q96 19 56 3"
          />
          <path
            fill={i === 1 ? '#ffb384' : '#8b65ec'}
            d="M55 3C37 5 41 70 53 117H57C69 70 73 5 55 3Z"
          />
          <path
            fill={'url(#silk' + i + ')'}
            d="M55 3C13 3 -8 38 10 74Q15 84 43 117L45 122H65L67 117Q95 84 100 74C118 38 97 3 55 3Z"
          />
        </svg>
      ))}
    </div>
  )
})

// Build an opt-in, offline-only usability exercise around the same practice UI.
import { readFileSync, writeFileSync } from 'node:fs'
const html = readFileSync('CrewCheckout-Preview.html', 'utf8')
function study() {
  const cover = document.createElement('dialog')
  cover.className = 'observe'
  cover.setAttribute('aria-labelledby', 'exerciseTitle')
  document.body.append(cover)
  const screen = (title, body) => {
    cover.innerHTML =
      '<div class="eyebrow">CrewCheckout · Practice test</div><h1 id="exerciseTitle">' +
      title +
      '</h1>' +
      body
    if (!cover.open) cover.showModal()
    cover.scrollTop = 0
  }
  const button = (name, fn) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.className = 'primary'
    b.textContent = name
    b.onclick = fn
    cover.append(b)
    return b
  }
  const questions = [
    [
      'Who sends the individual invitations?',
      [
        'The seller',
        'The customer organizing the split',
        'The wallet provider',
      ],
      1,
    ],
    [
      'What happens when someone joins?',
      [
        'Their payment is sent',
        'The seller gets a deposit',
        'They prove wallet control and pay later',
      ],
      2,
    ],
    [
      'What if the required XLM exceeds the approved maximum at settlement?',
      [
        'No shares settle. A fee can still apply.',
        'Only the USDC goes through',
        'The wallet spends more automatically',
      ],
      0,
    ],
    [
      'When should the seller release tickets?',
      [
        'When all buyers join',
        'After payment is confirmed',
        'When everyone has signed',
      ],
      1,
    ],
  ]
  screen(
    'Can you complete a group purchase?',
    '<p>Use the sample sale. Ada wants to pay 4 USDC and Tobi wants to cover the remaining 6 with XLM. Finish the payment and find the seller’s receipt.</p><p>No wallet or funds needed. Work without help. Afterward, answer four questions. The timer starts when you begin.</p><small>Nothing is uploaded. Refreshing starts a new trial. Share only your result if you choose.</small>',
  )
  cover.oncancel = (e) => e.preventDefault()
  button('Begin task', () => {
    try {
      sessionStorage.removeItem('crew:practice:v3:#demo/2')
    } catch {}
    if (location.hash) {
      history.replaceState(null, '', location.pathname)
      window.dispatchEvent(new Event('hashchange'))
    }
    cover.close()
    const start = performance.now()
    const observer = new MutationObserver(() => {
      const result = document.querySelector('.guidedSale .groupSummary')
      if (
        !result ||
        !result.innerText.includes('XLM max') ||
        !result.innerText.includes('10.00 USDC') ||
        !result.innerText.includes('Ada') ||
        !result.innerText.includes('Tobi')
      )
        return
      observer.disconnect()
      const seconds = Math.ceil((performance.now() - start) / 1000)
      const quiz = document.createElement('button')
      quiz.className = 'primary'
      quiz.textContent = 'Answer four questions'
      quiz.onclick = () => {
        screen(
          'Check your understanding',
          '<p>Choose one answer for each question.</p>',
        )
        const answers = []
        questions.forEach(([q, opts], i) => {
          const set = document.createElement('fieldset')
          const legend = document.createElement('legend')
          legend.textContent = q
          set.append(legend)
          opts.forEach((label, j) => {
            const row = document.createElement('label'),
              r = document.createElement('input')
            r.type = 'radio'
            r.name = 'q' + i
            r.onchange = () => {
              answers[i] = j
              finish.disabled = questions.some(
                (_, k) => answers[k] === undefined,
              )
            }
            row.append(r, label)
            set.append(row)
          })
          cover.append(set)
        })
        const finish = button('See result', () => {
          const score = questions.filter((q, i) => q[2] === answers[i]).length
          screen(
            'Your result',
            '<p>Time to receipt · ' +
              seconds +
              ' seconds</p><p>Understanding · ' +
              score +
              ' of 4 correct</p><p>' +
              questions
                .map(([q, opts, k], i) =>
                  answers[i] === k
                    ? ''
                    : '<b>' + q + '</b><br>' + opts[k] + '<br>',
                )
                .join('') +
              '</p><small>Tell the reviewer where you hesitated and whether you needed help. A self-timed trial does not verify real wallet access.</small>',
          )
          button('Return to receipt', () => cover.close())
        })
        finish.disabled = true
      }
      result.after(quiz)
      quiz.focus({ preventScroll: true })
    })
    observer.observe(document.getElementById('app'), {
      subtree: true,
      childList: true,
    })
  })
}
const css =
  '.observe{border:0;border-radius:22px;margin:auto;padding:26px;width:min(94vw,510px);max-height:90dvh;color:#211d39}.observe::backdrop{background:#1e173ebf}.observe h1{font-size:26px;margin:14px 0}.observe p{margin:16px 0;line-height:1.55}.observe button{margin-top:16px;width:100%}.observe fieldset{padding:8px 0;border:none;margin-top:12px}.observe legend{font-weight:700}.observe label{display:flex;gap:10px;align-items:center;min-height:42px}.observe input{width:18px;height:18px;flex-shrink:0}'
writeFileSync(
  'judge/First-Visit.html',
  html.replace(
    '</body>',
    () =>
      '<style>' +
      css +
      '</style><script>(' +
      study.toString() +
      ')()</script></body>',
  ),
)

// SPDX-License-Identifier: Apache-2.0
const controls = document.querySelector('.switch')
const preview = document.querySelector('#preview')
const caption = document.querySelector('figcaption')
const views = {
  sheet: [preview.getAttribute('src'), preview.alt, caption.textContent],
  editor: [
    'screenshot.png',
    'A request with environment variables and its JSON response.',
    'Edit a request using a form, cURL or JSON. The three views stay in sync.'
  ],
  report: [
    'screenshot-suite.png',
    'A multi-threaded test suite with timings and failed samples.',
    'Repeat a sequence across threads and inspect P90 latency, error rates and failed assertions.'
  ],
  focus: [
    'screenshot-focus.png',
    'The light theme with the sidebar hidden.',
    'Hide the sidebar with Focus. The environment picker stays in reach.'
  ]
}
controls.hidden = false
for (const button of controls.children) {
  button.addEventListener('click', () => {
    const [src, description, text] = views[button.dataset.view]
    for (const option of controls.children)
      option.setAttribute('aria-pressed', String(option === button))
    preview.src = src
    preview.alt = description
    document.querySelector('#full').href = src
    caption.textContent = text
  })
}
for (const button of document.querySelectorAll('.copy')) {
  if (!navigator.clipboard) continue
  button.hidden = false
  button.setAttribute('aria-live', 'polite')
  button.addEventListener('click', async () => {
    const code = button.closest('.code').querySelector('code')
    try {
      await navigator.clipboard.writeText(code.textContent)
      button.textContent = 'Copied'
    } catch {
      window.getSelection().selectAllChildren(code)
      button.textContent = 'Selected'
    }
    setTimeout(() => {
      button.textContent = 'Copy'
    }, 2000)
  })
}

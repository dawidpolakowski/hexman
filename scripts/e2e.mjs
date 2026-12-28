// SPDX-License-Identifier: Apache-2.0
// End-to-end test + README screenshots.
// Launches the built app on a throwaway profile against a local demo API, drives it over the
// Chrome DevTools Protocol, checks the core flows and optionally updates docs/screenshot*.png with --screenshots.
// Run with `npm run test:e2e` (builds first).
import { promisify } from 'node:util'
import { execFile, spawn } from 'node:child_process'
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import electronPath from 'electron'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const docs = join(root, 'docs')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/* ---------- demo API ---------- */

const user = {
  id: 42,
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  role: 'admin',
  active: true,
  createdAt: '2026-03-14T09:26:53Z',
  teams: [
    { id: 7, name: 'Platform' },
    { id: 12, name: 'QA' }
  ],
  settings: { theme: 'github-dark', notifications: true }
}
let userHits = 0

function demoApi(req, res) {
  const chunks = []
  req.on('data', (c) => chunks.push(c))
  req.on('end', () => {
    const body = Buffer.concat(chunks).toString()
    const json = (status, data) => {
      res.statusCode = status
      res.end(JSON.stringify(data))
    }
    res.setHeader('content-type', 'application/json; charset=utf-8')
    res.setHeader('cache-control', 'no-store')
    res.setHeader('x-request-id', 'req_7f3a9c1e2b')
    const route = `${req.method} ${req.url}`

    if (route === 'GET /api/users/42') {
      if (req.headers.authorization !== 'Bearer demo-token')
        return json(401, { error: 'Unauthorized' })
      // a little rate limiting, so load runs show realistic errors
      if (++userHits % 8 === 0) {
        res.setHeader('retry-after', '1')
        return json(429, { error: 'Too Many Requests' })
      }
      res.setHeader('x-ratelimit-remaining', String(4999 - userHits))
      return json(200, user)
    }
    if (route === 'POST /api/users') {
      return json(201, { id: 43, ...JSON.parse(body || '{}'), createdAt: '2026-10-22T20:15:00Z' })
    }
    if (route === 'POST /api/login') return json(200, { token: 'demo-token', expiresIn: 3600 })
    if (route === 'POST /users') return json(201, { id: 42, ...JSON.parse(body) })
    if (route === 'GET /users/42') return json(200, { id: 42, name: 'Ada Lovelace' })
    if (route === 'GET /health') return json(200, { status: 'ok' })
    if (route === 'GET /slow') return setTimeout(() => json(200, { status: 'late' }), 3000)
    if (route === 'POST /graphql') {
      const { query } = JSON.parse(body || '{}')
      if (!query) return json(400, { errors: [{ message: 'Missing query' }] })
      return json(200, { data: { viewer: { login: 'ada', name: user.name } } })
    }
    json(404, { error: 'Not found' })
  })
}

function listen(server, port) {
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', () => resolve(server.address().port))
  })
}

/* ---------- minimal CDP client ---------- */

async function pageTarget(port) {
  for (let i = 0; i < 150; i++) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
      const page = targets.find((t) => t.type === 'page' && t.url.includes('index.html'))
      if (page) return page.webSocketDebuggerUrl
    } catch {
      /* app still starting */
    }
    await sleep(200)
  }
  throw new Error('App did not expose a page target')
}

// The main process, reached through its Node inspector, so native dialogs can be stubbed.
async function mainTarget(port) {
  for (let i = 0; i < 150; i++) {
    try {
      const [target] = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
      if (target) return target.webSocketDebuggerUrl
    } catch {
      /* app still starting */
    }
    await sleep(200)
  }
  throw new Error('App did not expose its main process inspector')
}

function connect(url) {
  const ws = new WebSocket(url)
  const pending = new Map()
  let nextId = 0
  ws.addEventListener('message', (e) => {
    const msg = JSON.parse(e.data)
    const p = pending.get(msg.id)
    if (!p) return
    pending.delete(msg.id)
    if (msg.error) p.reject(new Error(msg.error.message))
    else p.resolve(msg.result)
  })
  return new Promise((resolve, reject) => {
    ws.addEventListener('error', () => reject(new Error('CDP connection failed')))
    ws.addEventListener('open', () =>
      resolve({
        send: (method, params = {}) =>
          new Promise((res, rej) => {
            const id = ++nextId
            pending.set(id, { resolve: res, reject: rej })
            ws.send(JSON.stringify({ id, method, params }))
          }),
        close: () => ws.close()
      })
    )
  })
}

/* ---------- run ---------- */

let passed = 0
function assert(condition, message) {
  if (!condition) throw new Error(`Assertion failed: ${message}`)
  passed++
  console.log(`  ✓ ${message}`)
}

const api = createServer(demoApi)
const apiPort = await listen(api, 4010).catch(() => listen(api, 0))
const API = `http://localhost:${apiPort}`

const freePort = async () => {
  const probe = createServer()
  const port = await listen(probe, 0)
  await new Promise((r) => probe.close(r))
  return port
}
const cdpPort = await freePort()
const inspectPort = await freePort()

const profile = mkdtempSync(join(tmpdir(), 'hexman-e2e-'))
const app = spawn(
  electronPath,
  [
    `--inspect=${inspectPort}`,
    root,
    `--remote-debugging-port=${cdpPort}`,
    `--user-data-dir=${profile}`
  ],
  { stdio: 'ignore' }
)
const exited = new Promise((r) => app.once('exit', r))

let cdp
let main
try {
  cdp = await connect(await pageTarget(cdpPort))
  main = await connect(await mainTarget(inspectPort))

  const evaluate = async (expression) => {
    const { result, exceptionDetails } = await cdp.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true
    })
    if (exceptionDetails) {
      throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text)
    }
    return result.value
  }
  // Runs in the main process: the next save/open dialog answers with this path.
  const stubDialog = async (kind, path) => {
    const answer =
      kind === 'save' ? { canceled: false, filePath: path } : { canceled: false, filePaths: [path] }
    const method = kind === 'save' ? 'showSaveDialog' : 'showOpenDialog'
    const { exceptionDetails } = await main.send('Runtime.evaluate', {
      includeCommandLineAPI: true,
      expression: `require('electron').dialog.${method} = async () => (${JSON.stringify(answer)})`
    })
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description)
  }
  const waitFor = async (expression, label, timeoutMs = 10_000) => {
    for (const end = Date.now() + timeoutMs; Date.now() < end;) {
      try {
        if (await evaluate(`!!(${expression})`)) return
      } catch {
        /* page reloading */
      }
      await sleep(100)
    }
    throw new Error(`Timed out waiting for ${label}`)
  }

  // element expressions
  const q = (selector) => `document.querySelector(${JSON.stringify(selector)})`
  const byText = (selector, text) =>
    `[...document.querySelectorAll(${JSON.stringify(selector)})].find(e => e.textContent.trim() === ${JSON.stringify(text)})`
  const tile = (name) => byText('.tile-name', name) + `?.closest('.tile')`
  const numField = (label) =>
    `${byText('.num-field span', label)}.parentElement.querySelector('input')`

  const click = (el) => evaluate(`${el}.click()`)
  const textOf = (el) => evaluate(`${el}?.textContent ?? ''`)
  const typeInto = async (el, text, { replace = false } = {}) => {
    await evaluate(
      `(() => { const e = ${el}; e.focus(); ${replace ? 'e.select()' : 'e.setSelectionRange(e.value.length, e.value.length)'} })()`
    )
    await cdp.send('Input.insertText', { text })
  }
  const choose = (el, value) =>
    evaluate(`(() => {
      const e = ${el}
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(e, ${JSON.stringify(value)})
      e.dispatchEvent(new Event('change', { bubbles: true }))
    })()`)
  const paste = (el, text) =>
    evaluate(`(() => {
      const e = ${el}
      e.focus()
      const data = new DataTransfer()
      data.setData('text/plain', ${JSON.stringify(text)})
      e.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
    })()`)
  const requestTiles = () =>
    evaluate(`[...document.querySelectorAll('nav[aria-label="Requests"] .tile')].map(t => ({
      name: t.querySelector('.tile-name').textContent,
      method: t.querySelector('.method').textContent,
      saved: t.classList.contains('tile-saved'),
      dirty: !!t.querySelector('.dot'),
      folder: t.closest('.folder')?.querySelector('.folder-name')?.textContent ?? null,
      draft: !t.closest('.folder') && !t.closest('.root-zone')
    }))`)
  const findTile = async (name) => (await requestTiles()).find((t) => t.name === name)
  const statusChip = `${q('.response-bar .chip')}?.textContent ?? ''`
  // Mark the current status chip (never remove React-owned nodes) and wait for a fresh one.
  const sendAndWait = async (button, expected, label) => {
    await evaluate(`${q('.response-bar .chip')}?.setAttribute('data-e2e-stale', '')`)
    await click(button)
    await waitFor(
      `(() => {
        const chip = ${q('.response-bar .chip')}
        return chip && !chip.hasAttribute('data-e2e-stale') && chip.textContent.startsWith(${JSON.stringify(expected)})
      })()`,
      label
    )
  }
  const viewport = (height, width = 1360) =>
    cdp.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: 2,
      mobile: false
    })
  const shot = async (file, { height = 840, blur = true } = {}) => {
    if (!process.argv.includes('--screenshots')) return
    if (blur) await evaluate(`document.activeElement?.blur()`)
    if (height !== 840) await viewport(height)
    await sleep(350)
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' })
    if (height !== 840) await viewport(840)
    mkdirSync(docs, { recursive: true })
    writeFileSync(join(docs, file), Buffer.from(data, 'base64'))
    console.log(`  📸 docs/${file}`)
  }

  // Keep keyboard input on the test window even if another app gains focus.
  await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true })
  await viewport(840)

  console.log('Hexman e2e')
  await waitFor(`document.querySelectorAll('.tile').length > 0`, 'first render')
  const first = await requestTiles()
  assert(
    first.length === 1 && first[0].name === 'Request 1' && first[0].draft,
    'fresh profile starts with one unsaved "Request 1"'
  )
  assert(
    (await textOf(q('.brand-tagline'))) === 'From testers to testers',
    'header shows the "From testers to testers" tagline'
  )
  assert(
    (await evaluate(`localStorage.getItem('hexman.schema')`)) === '2',
    'a fresh profile is stamped with the current data schema'
  )
  assert(
    (await evaluate(
      `typeof require === 'undefined' && typeof process === 'undefined' && !('electron' in window) && Object.keys(window.api).sort().join()`
    )) ===
      'aiSession,cancelRequest,chooseCollectionsFolder,connectCollections,disconnectCollections,getCollectionsRoot,onProposal,openFile,readCollections,saveFile,sendRequest,writeCollections',
    'the renderer is sandboxed and sees only the narrow window.api'
  )

  const focusButton = q('.focus-toggle')
  const themeButton = q('.theme-toggle')
  const toggleFocus = () =>
    evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', {
    key: 'F', ctrlKey: true, shiftKey: true, cancelable: true
  }))`)
  const fitsWindow = async (name) => {
    await viewport(560, 900)
    assert(
      await evaluate(`['.topbar','.workspace','.sidebar'].every(selector => {
      const el = document.querySelector(selector)
      return el.scrollWidth <= el.clientWidth
    })`),
      `${name} fits a 900px window without horizontal scrolling`
    )
    await viewport(840)
  }
  await typeInto(q('.url-input'), API + '/health')
  await click(q('.tile-close'))
  await waitFor(q('dialog[open]'), 'delete confirmation')
  assert(
    await evaluate(`document.activeElement.textContent === 'Cancel'`),
    'delete defaults to Cancel'
  )
  await toggleFocus()
  assert(
    await evaluate(`${focusButton}.getAttribute('aria-pressed') === 'false'`),
    'the dialog blocks workspace shortcuts'
  )
  await cdp.send('Input.dispatchKeyEvent', {
    type: 'keyDown',
    key: 'Escape',
    code: 'Escape',
    windowsVirtualKeyCode: 27
  })
  await cdp.send('Input.dispatchKeyEvent', {
    type: 'keyUp',
    key: 'Escape',
    code: 'Escape',
    windowsVirtualKeyCode: 27
  })
  await waitFor(`!${q('dialog')}`, 'cancel deletion')
  assert(
    await evaluate(`${q('.url-input')}.value === '${API}/health'`),
    'Escape preserves the draft'
  )
  await click(q('.tile-close'))
  await click(byText('dialog button', 'Delete'))
  await waitFor(`${q('.url-input')}.value === ''`, 'empty draft')
  assert((await requestTiles()).length === 1, 'deleting the last request creates a fresh draft')
  await click(themeButton)
  await toggleFocus()
  await waitFor(
    `localStorage.getItem('hexman.light.v1') === 'true' && localStorage.getItem('hexman.focus.v1') === 'true'`,
    'local view preferences'
  )

  /* --- seed a workspace --- */
  const seedRequests = [
    [
      'Get user',
      'rest',
      'GET',
      '/api/users/42',
      'Accept: application/json\nAuthorization: Bearer {{token}}',
      '',
      'f-users'
    ],
    [
      'Create user',
      'rest',
      'POST',
      '/api/users',
      'Content-Type: application/json\nAuthorization: Bearer {{token}}',
      '{\n  "name": "Grace Hopper",\n  "role": "tester"\n}',
      'f-users'
    ],
    [
      'Update role',
      'rest',
      'PATCH',
      '/api/users/42',
      'Content-Type: application/json',
      '{ "role": "admin" }',
      'f-users'
    ],
    [
      'Login',
      'rest',
      'POST',
      '/api/login',
      'Content-Type: application/json',
      '{\n  "user": "ada",\n  "password": "{{password}}"\n}',
      'f-auth'
    ],
    [
      'Revoke session',
      'rest',
      'DELETE',
      '/api/sessions/current',
      'Authorization: Bearer {{token}}',
      '',
      'f-auth'
    ],
    [
      'Viewer',
      'graphql',
      'POST',
      '/graphql',
      '',
      'query Viewer {\n  viewer { login name }\n}',
      null
    ]
  ].map(([name, kind, method, path, headers, body, folderId], i) => ({
    id: `seed-${i}`,
    name,
    kind,
    method,
    url: `{{baseUrl}}${path}`,
    headers,
    body,
    variables: '',
    folderId
  }))
  const seed = {
    'hexman.requests.v1': seedRequests,
    'hexman.folders.v1': [
      { id: 'f-users', name: 'Users', collapsed: false },
      { id: 'f-auth', name: 'Auth', collapsed: false }
    ],
    'hexman.environments.v1': [
      {
        id: 'env-local',
        name: 'Local',
        vars: `# demo API\nbaseUrl=${API}\ntoken=demo-token\npassword=hunter2`
      },
      { id: 'env-staging', name: 'Staging', vars: 'baseUrl=https://staging.example.com\ntoken=' }
    ],
    'hexman.activeEnvironment.v1': 'env-local'
  }
  await evaluate(
    `Object.entries(${JSON.stringify(seed)}).forEach(([k, v]) => localStorage.setItem(k, JSON.stringify(v))); setTimeout(() => location.reload())`
  )
  await waitFor(
    `document.querySelectorAll('nav[aria-label="Requests"] .tile').length === ${seedRequests.length}`,
    'restored workspace'
  )
  assert(
    await evaluate(`getComputedStyle(document.documentElement).colorScheme === 'light' &&
    !${q('.sidebar')}.getClientRects().length && ${q('.env-picker select')}.value === 'env-local'`),
    'light theme and focus persist, with the active environment still available'
  )
  await click(focusButton)
  await click(themeButton)
  await waitFor(`${q('.sidebar')}.getClientRects().length`, 'return to full navigation')
  await fitsWindow('Request editor')
  let tiles = await requestTiles()
  assert(
    tiles.every((t) => t.saved) &&
      tiles.filter((t) => t.folder === 'Users').length === 3 &&
      tiles.filter((t) => t.folder === 'Auth').length === 2 &&
      tiles.find((t) => t.name === 'Viewer').folder === null,
    'saved requests come back framed, inside their folders'
  )

  /* --- environments --- */
  await click(tile('Get user'))
  assert(
    (await textOf(q('.url-preview'))) === `→ ${API}/api/users/42`,
    'URL preview resolves {{baseUrl}} from the active environment'
  )
  await sendAndWait(q('.url-row .btn-send'), '200', 'Get user response')
  assert(true, 'request sends with {{token}} substituted (API answers 200, not 401)')

  await choose(q('.env-picker select'), '')
  await click(q('.url-row .btn-send'))
  await waitFor(
    `${q('.error-text')}?.textContent.includes('Undefined variable {{baseUrl}}')`,
    'error'
  )
  assert(true, 'without an environment, undefined variables fail with a clear error')
  await choose(q('.env-picker select'), 'env-local')

  /* --- drafts, saving, folders --- */
  for (let i = 0; i < 3; i++) await click(q('.new-row .btn-primary'))
  tiles = await requestTiles()
  assert(
    tiles
      .slice(-3)
      .map((t) => `${t.name}:${t.draft}`)
      .join() === 'Request 1:true,Request 2:true,Request 3:true',
    'new requests get numbered names and land at the bottom, unsaved'
  )

  await typeInto(q('.name-input'), 'Health check', { replace: true })
  await typeInto(q('.url-input'), '{{baseUrl}}/health')
  await click(q('.btn-save'))
  let health = await findTile('Health check')
  assert(health.saved && !health.draft, 'saving moves a request up and gives it a frame')

  await click(byText('.mini-btn', '+ Folder'))
  await waitFor(`document.activeElement?.classList.contains('folder-input')`, 'folder name input')
  await cdp.send('Input.insertText', { text: 'Monitoring' })
  await evaluate(`document.activeElement.blur()`)
  await choose(
    q('select[aria-label="Folder"]'),
    await evaluate(`(() => {
    const opt = [...document.querySelectorAll('select[aria-label="Folder"] option')].find(o => o.textContent === 'Monitoring')
    return opt.value
  })()`)
  )
  health = await findTile('Health check')
  assert(health.folder === 'Monitoring', 'folders can be created, named and filled')

  /* --- cURL paste, header suggestions, cURL & JSON views --- */
  await click(tile('Request 1'))
  await paste(
    q('.url-input'),
    `curl -X POST '{{baseUrl}}/api/users' \\\n  -H 'Content-Type: application/json' \\\n  --data-raw '{"name":"Linus","role":"qa"}'`
  )
  assert(
    (await evaluate(`${q('.method-select')}.value`)) === 'POST' &&
      (await evaluate(`${q('textarea[aria-label="Body"]')}.value`)) ===
        '{"name":"Linus","role":"qa"}',
    'pasting a cURL command into the URL field imports the whole request'
  )

  await click(q('.suggest .icon-btn'))
  await waitFor(q('.suggest-menu'), 'header menu')
  await shot('screenshot-headers.png', { blur: false })
  const fromRequests = await evaluate(`(() => {
    const group = ${byText('.suggest-title', 'From your requests')}?.parentElement
    return [...(group?.querySelectorAll('.suggest-item') ?? [])].map(b => b.textContent)
  })()`)
  assert(
    fromRequests.includes('AuthorizationBearer {{token}}'),
    'the + menu offers headers already used in saved requests'
  )
  await click(
    `[...document.querySelectorAll('.suggest-item')].find(b => b.textContent === 'AuthorizationBearer {{token}}')`
  )
  assert(
    (await evaluate(`${q('textarea[aria-label="Headers"]')}.value`)).endsWith(
      'Authorization: Bearer {{token}}'
    ),
    'picking a suggestion adds the header'
  )

  await click(byText('.segmented button', 'cURL'))
  const curl = await evaluate(`${q('.code-editor')}.value`)
  assert(
    curl.startsWith(`curl -X POST '{{baseUrl}}/api/users' \\`) && curl.includes('--data-raw'),
    'cURL view shows the request as a command'
  )
  await typeInto(
    q('.code-editor'),
    `curl -X PUT '{{baseUrl}}/api/users/42' -H 'X-Test: 1' --data-raw '{"role":"qa"}'`,
    { replace: true }
  )
  assert(
    (await findTile('Request 1')).method === 'PUT',
    'editing the cURL text updates the request'
  )

  await click(byText('.segmented button', 'JSON'))
  const doc = JSON.parse(await evaluate(`${q('.code-editor')}.value`))
  assert(
    doc.name === 'Request 1' && doc.method === 'PUT' && doc.headers['X-Test'] === '1',
    'JSON view shows the same request as a document'
  )
  await typeInto(q('.code-editor'), '{ "method": ', { replace: true })
  assert(
    (await evaluate(`!!${q('.code-error')} && ${q('.code-footer .btn-send')}.disabled`)) === true,
    'invalid JSON is reported and cannot be sent'
  )
  await typeInto(
    q('.code-editor'),
    JSON.stringify(
      { name: 'Request 1', method: 'DELETE', url: '{{baseUrl}}/api/users/42' },
      null,
      2
    ),
    { replace: true }
  )
  assert((await findTile('Request 1')).method === 'DELETE', 'editing the JSON updates the request')
  await click(byText('.segmented button', 'Form'))

  /* --- saved vs. modified --- */
  await click(tile('Create user'))
  await typeInto(q('textarea[aria-label="Headers"]'), '\nX-Trace: on')
  assert((await findTile('Create user')).dirty, 'editing a saved request marks it modified')
  const stored = JSON.parse(await evaluate(`localStorage.getItem('hexman.requests.v1')`))
  assert(
    !stored.find((r) => r.name === 'Create user').headers.includes('X-Trace'),
    'unsaved edits are not written to disk'
  )

  await click(tile('Request 2'))
  await typeInto(q('.url-input'), 'ftp://example.com/file')
  await click(q('.url-row .btn-send'))
  await waitFor(`${q('.error-text')}?.textContent.includes('Unsupported protocol')`, 'error')
  assert(true, 'non-HTTP URLs are rejected with a readable error')

  /* --- cancel, settings --- */
  await typeInto(q('.url-input'), '{{baseUrl}}/slow', { replace: true })
  await click(q('.url-row .btn-send'))
  await waitFor(q('.url-row .btn-stop'), 'cancel button while sending')
  await click(q('.url-row .btn-stop'))
  await waitFor(`${q('.error-text')}?.textContent === 'Canceled'`, 'canceled request')
  assert(true, 'a running request can be canceled')

  await click(byText('.sidebar-foot .mini-btn', 'Settings'))
  await waitFor(q('.settings-editor'), 'settings view')
  await typeInto(
    `${byText('.num-field span', 'Timeout (seconds)')}.parentElement.querySelector('input')`,
    '1',
    {
      replace: true
    }
  )
  await click(q('.settings-editor .check-row input'))
  let settings = JSON.parse(await evaluate(`localStorage.getItem('hexman.settings.v1')`))
  assert(
    settings.timeoutMs === 1000 &&
      settings.verifyTls === false &&
      (await evaluate(`!!${q('.settings-warn')}`)),
    'settings save the timeout and TLS verification, with a warning when it is off'
  )
  await click(tile('Request 2'))
  await click(q('.url-row .btn-send'))
  await waitFor(`${q('.error-text')}?.textContent === 'Timed out after 1s'`, 'timeout error')
  assert(true, 'requests use the timeout from Settings')

  await click(byText('.sidebar-foot .mini-btn', 'Settings'))
  await waitFor(q('.settings-editor'), 'settings view')
  await typeInto(
    `${byText('.num-field span', 'Timeout (seconds)')}.parentElement.querySelector('input')`,
    '30',
    {
      replace: true
    }
  )
  await click(q('.settings-editor .check-row input'))
  settings = JSON.parse(await evaluate(`localStorage.getItem('hexman.settings.v1')`))
  assert(settings.timeoutMs === 30000 && settings.verifyTls === true, 'settings can be put back')

  await click(tile('Viewer'))
  await sendAndWait(q('.url-row .btn-send'), '200', 'GraphQL response')
  assert(
    (await textOf(q('.code-block'))).includes('"login": "ada"'),
    'GraphQL request returns pretty-printed data'
  )

  /* --- suite --- */
  await click(byText('.mini-btn', '+ Suite'))
  await waitFor(q('.suite'), 'suite editor')
  await typeInto(q('input[aria-label="Suite name"]'), 'Smoke: users API', { replace: true })
  for (const id of ['seed-0', 'seed-1', 'seed-5', 'seed-3']) await choose(q('.add-step'), id)
  await typeInto(numField('Threads'), '4', { replace: true })
  await typeInto(numField('Loops'), '10', { replace: true })
  await typeInto(q('.step:nth-child(1) .assert-wide input'), 'Ada')
  await typeInto(q('.step:nth-child(2) .assert input'), '201', { replace: true })
  await typeInto(q('.step:nth-child(1) .assert:nth-of-type(2) input'), '1000')
  // extractors: a header on step 1, JSON on steps 2 and 4
  const addExtractor = async (step, variable, source, expr) => {
    await click(q(`.step:nth-child(${step}) .add-extract`))
    const row = `[...document.querySelectorAll('.step:nth-child(${step}) .extractor')].at(-1)`
    await typeInto(`${row}.querySelector('.extract-var')`, variable)
    await choose(`${row}.querySelector('select')`, source)
    await typeInto(`${row}.querySelector('.extract-expr')`, expr)
  }
  await addExtractor(1, 'requestId', 'header', 'X-Request-ID')
  await addExtractor(2, 'userId', 'json', '$.id')
  await addExtractor(4, 'token', 'json', '$.token')
  assert(
    (await textOf(q('.tg-total'))) === '= 160 samples',
    'thread group plans threads × loops × steps'
  )

  await click(q('.btn-run'))
  await waitFor(`!${q('.btn-stop')} && ${q('.summary .total')}`, 'suite run', 30_000)
  const total = await evaluate(`[...${q('.summary .total')}.children].map(td => td.textContent)`)
  const reasons = await evaluate(
    `[...document.querySelectorAll('.failure-why')].map(e => e.textContent)`
  )
  assert(total[1] === '160', 'suite runs every sample (4 threads × 10 loops × 4 steps)')
  const extractedRows = await evaluate(
    `[...document.querySelectorAll('.extracted-row')].map(r => r.querySelector('.extracted-name').textContent + '=' + r.querySelector('.extracted-value').textContent)`
  )
  assert(
    extractedRows.join() === '{{requestId}}=req_7f3a9c1e2b,{{userId}}=43,{{token}}=demo-token',
    'extractors save header and JSON values as variables, shown in the report'
  )
  const storedSuite = JSON.parse(await evaluate(`localStorage.getItem('hexman.suites.v1')`))[0]
  assert(
    storedSuite.steps[3].extract[0].variable === 'token',
    'extractors are saved with the suite'
  )
  assert(
    reasons.length > 0 &&
      reasons.every((r) => r === 'Status 429, expected 2xx · Body does not contain "Ada"'),
    'every failed assertion is reported per sample (rate-limited calls)'
  )
  assert(
    (await textOf(q('.report-head .chip'))) === 'Failed',
    'a suite with failed samples is marked Failed'
  )
  await fitsWindow('Suite report')
  await shot('screenshot-suite.png', { height: 1480 })

  // A new environment selection must not redirect later threads of an active run.
  await typeInto(numField('Threads'), '2', { replace: true })
  await typeInto(numField('Loops'), '1', { replace: true })
  await typeInto(numField('Ramp-up (s)'), '2', { replace: true })
  await click(q('.btn-run'))
  await waitFor(q('.btn-stop'), 'suite running')
  await choose(q('.env-picker select'), '')
  await waitFor(`!${q('.btn-stop')}`, 'suite done')
  assert(
    await evaluate(`${q('.summary caption')}.textContent.includes('Local') &&
    !${q('.report')}.textContent.includes('Undefined variable') &&
    ${q('.summary .total')}.children[1].textContent === '8'`),
    'later threads use the original environment'
  )
  await choose(q('.env-picker select'), 'env-local')

  /* --- screenshots of the request views --- */
  await click(tile('Create user'))
  await click(byText('.segmented button', 'cURL'))
  await sendAndWait(q('.code-footer .btn-send'), '201', 'Create user response')
  await shot('screenshot-curl.png')

  await click(byText('.segmented button', 'Form'))
  await click(tile('Get user'))
  for (let attempt = 0; attempt < 3; attempt++) {
    await sendAndWait(q('.url-row .btn-send'), '', 'Get user response')
    if ((await evaluate(statusChip)).startsWith('200')) break
  }
  await shot('screenshot.png')
  await click(themeButton)
  await click(focusButton)
  await shot('screenshot-focus.png')
  assert(
    await evaluate(`${q('.code-block')}.textContent.includes('Ada Lovelace')`),
    'changing theme and focus preserves the response'
  )
  await click(focusButton)
  await click(themeButton)

  /* --- request sheet and the local MCP endpoint --- */
  await click(q('.sheet-nav'))
  const editor = q('.sheet-source textarea')
  const initialSheet = await evaluate(`${editor}.value`)
  await typeInto(editor, initialSheet.replace('http://127.0.0.1:4010', API), { replace: true })
  await click(q('.sheet-run'))
  await waitFor(`document.querySelectorAll('.sheet-passed').length===3`, 'three sheet results')
  await click(q('.sheet-row:last-of-type .sheet-row-head'))
  assert(
    (await textOf(q('.sheet-row pre'))).includes('Ada Lovelace'),
    'request sheet passes a captured ID and checks a JSON value'
  )
  await fitsWindow('Request sheet')
  await shot('screenshot-sheet.png')
  const sheetPath = join(profile, 'flow.http')
  await stubDialog('save', sheetPath)
  await click(byText('.sheet-actions button', 'Save as'))
  await waitFor(`${q('.sheet-message')}?.textContent==='Saved'`, 'save .http file')
  assert(
    readFileSync(sheetPath, 'utf8').includes('### Create a test user'),
    'save writes plain HTTP source'
  )

  const cli = async (...args) => {
    try {
      const { stdout } = await promisify(execFile)(process.execPath, [
        join(root, 'out/main/cli.js'),
        ...args
      ])
      return { code: 0, ...JSON.parse(stdout) }
    } catch (error) {
      return { code: error.code, ...JSON.parse(error.stdout || error.stderr) }
    }
  }
  const check = await cli(sheetPath, '--check')
  assert(check.code === 0 && check.requests === 3, 'CLI preflights the saved sheet')
  const run = await cli(sheetPath)
  assert(
    run.code === 0 && run.passed && run.results.map((r) => r.status).join() === '200,201,200',
    'CLI executes the desktop file in order'
  )
  const negative = join(profile, 'negative.http')
  const envFile = join(profile, '.env')
  const report = join(profile, 'results.xml')
  writeFileSync(
    negative,
    '### Private title\n# @expect 400\nGET {{host}}/health\n### Later\nGET {{host}}/health'
  )
  writeFileSync(envFile, 'host=' + API)
  const invalid = await cli(negative)
  assert(
    invalid.code === 2 && invalid.error.includes('Line 3'),
    'CLI flags the missing environment before execution'
  )
  const failure = await cli(negative, '--env-file', envFile, '--junit', report)
  const xml = readFileSync(report, 'utf8')
  assert(
    failure.code === 1 &&
      failure.results.length === 1 &&
      !failure.results[0].passed &&
      xml.includes('failures="1"') &&
      xml.includes('<skipped/>') &&
      xml.includes('Line 3 GET') &&
      !xml.includes('Private title') &&
      !xml.includes(API),
    'CLI records failures and skipped steps in JUnit without private text'
  )
  const existing = await cli(sheetPath, '--junit', report)
  assert(
    existing.code === 2 && readFileSync(report, 'utf8') === xml,
    'the CLI preserves an existing report'
  )
  const continued = await cli(negative, '--env-file', envFile, '--continue')
  assert(
    continued.code === 1 && continued.results[1].passed,
    'CLI can continue after a failed expectation'
  )

  const aiButton = (label) => byText('.ai-link button', label)
  await click(aiButton('Start local MCP'))
  await waitFor(aiButton('Copy URL'), 'MCP link')
  // Intercept native writes in the disposable process. Never touch the user's clipboard.
  const mainValue = async (expression) => {
    const { result, exceptionDetails } = await main.send('Runtime.evaluate', {
      includeCommandLineAPI: true,
      returnByValue: true,
      expression
    })
    if (exceptionDetails) throw new Error('Cannot stub the clipboard')
    return result.value
  }
  await mainValue(
    "require('electron').clipboard.writeText = value => {globalThis.testCopy = value}; true"
  )
  const copySetting = async (label) => {
    await click(aiButton(label === 'URL' ? 'Copy URL' : 'Copy token'))
    await waitFor(
      `${q('.ai-link [role=status]')}.textContent === '${label} copied'`,
      'copy ' + label
    )
    return mainValue('globalThis.testCopy')
  }
  const link = { url: await copySetting('URL'), token: await copySetting('Token') }
  assert(
    link.url.startsWith('http://127.0.0.1:') && link.token.length === 64,
    'the two copy buttons expose session settings to the local user'
  )
  const rpc = async (method, params, headers = {}) =>
    fetch(link.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        Authorization: 'Bearer ' + link.token,
        ...headers
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })
    })
  const readRpc = async (response) => {
    const text = await response.text()
    const data = text.split('\n').find((line) => line.startsWith('data:'))
    return JSON.parse(data ? data.slice(5) : text).result
  }
  const tool = async (name, args = {}) =>
    readRpc(await rpc('tools/call', { name, arguments: args }))
  assert(
    (await rpc('tools/list', {}, { Authorization: '' })).status === 401,
    'the MCP link requires the session token'
  )
  assert(
    (await rpc('tools/list', {}, { Origin: 'https://example.org' })).status === 403,
    'browser origins cannot call the MCP tools'
  )
  const init = await readRpc(
    await rpc('initialize', {
      protocolVersion: '2025-11-25',
      capabilities: {},
      clientInfo: { name: 'hexman-test', version: '1' }
    })
  )
  assert(init.serverInfo.name === 'hexman', 'a local MCP client can initialize')
  const tools = await readRpc(await rpc('tools/list', {}))
  assert(
    tools.tools
      .map((t) => t.name)
      .sort()
      .join() === 'propose_sheet,read_summary,sheet_guide,validate_sheet',
    'MCP exposes only the four sheet tools'
  )
  const source =
    '### AI draft\n# @expect 200\nGET {{baseUrl}}/health\nX-Demo: synthetic-private-marker'
  assert(
    (await tool('validate_sheet', { source: '### Empty' })).isError,
    'the AI can detect malformed request sheets'
  )
  await tool('propose_sheet', { source })
  await waitFor(aiButton('Review proposal'), 'AI proposal badge')
  assert(
    (await evaluate(`${editor}.value`)) !== source,
    'a proposal leaves the editor untouched until review'
  )
  await click(aiButton('Review proposal'))
  await click(byText('dialog button', 'Use sheet'))
  await waitFor(`${editor}.value===${JSON.stringify(source)}`, 'accepted sheet')
  assert(!(await evaluate(`!!${q('.sheet-passed')}`)), 'accepting does not run a proposal')
  await click(q('.sheet-run'))
  await waitFor(q('.sheet-passed'), 'proposal run')
  const getSummary = async () => JSON.parse((await tool('read_summary')).content[0].text)
  assert((await getSummary()).summary === null, 'sheet results stay private until shared')
  await click(aiButton('Share summary'))
  await waitFor(`${q('.ai-link [role=status]')}.textContent==='Summary shared'`, 'share results')
  const { summary: shared } = await getSummary()
  assert(
    shared.length === 1 &&
      shared[0].status === 200 &&
      Object.keys(shared[0]).sort().join() === 'line,ms,passed,status',
    'AI receives only the approved result fields'
  )
  await click(aiButton('Disconnect'))
  await waitFor(aiButton('Start local MCP'), 'MCP off')
  assert(
    await rpc('tools/list', {}).then(
      () => false,
      () => true
    ),
    'disconnect closes the local endpoint'
  )
  await stubDialog('open', sheetPath)
  await click(byText('.sheet-actions button', 'Open'))
  await click(byText('dialog button', 'Choose file'))
  await waitFor(`${editor}.value.includes('### Create a test user')`, 'reopened HTTP file')
  assert(
    (await evaluate(`${editor}.value`)) === readFileSync(sheetPath, 'utf8'),
    'opening restores the exact saved sheet'
  )
  await typeInto(
    editor,
    '### Delay\nGET {{baseUrl}}/slow\n### Never send\nGET {{baseUrl}}/health',
    { replace: true }
  )
  await click(q('.sheet-run'))
  await waitFor(q('.sheet .btn-stop'), 'sheet stop button')
  await click(q('.sheet .btn-stop'))
  await waitFor(
    `${q('.sheet-results [role=status]')}.textContent.includes('Stopped')`,
    'cancel sheet'
  )
  assert(
    !(await evaluate(`!!${q('.sheet-passed')}`)),
    'stop cancels the current request and skips later steps'
  )
  await click(tile('Get user'))

  /* --- export / import --- */
  const exported = join(profile, 'exported.json')
  await stubDialog('save', exported)
  await click(byText('.sidebar-foot .mini-btn', 'Export'))
  await waitFor(`${q('.notice-ok')}?.textContent.includes('Exported to')`, 'export notice')
  const file = JSON.parse(readFileSync(exported, 'utf8'))
  assert(
    file.format === 'hexman-workspace' &&
      file.requests.some((r) => r.name === 'Health check') &&
      file.folders.some((f) => f.name === 'Monitoring') &&
      file.suites.length === 1 &&
      file.environments.length === 2,
    'export writes saved requests, folders, suites and environments to a file'
  )

  const incoming = join(profile, 'incoming.json')
  writeFileSync(
    incoming,
    JSON.stringify({
      format: 'hexman-workspace',
      schema: 1,
      requests: [
        { ...file.requests.find((r) => r.name === 'Health check'), name: 'Health (shared)' },
        {
          id: 'shared-ping',
          name: 'Ping',
          method: 'GET',
          url: '{{baseUrl}}/health',
          folderId: 'f-shared'
        }
      ],
      folders: [{ id: 'f-shared', name: 'Shared', collapsed: false }]
    })
  )
  await stubDialog('open', incoming)
  await click(byText('.sidebar-foot .mini-btn', 'Import'))
  await waitFor(q('.modal .import-summary'), 'import dialog')
  const summary = await evaluate(
    `[...document.querySelectorAll('.import-summary tr')].map(tr => tr.textContent)`
  )
  assert(
    summary.join('|') === 'Requests21 replace existing|Folders1',
    'import shows what will be added and what replaces existing items'
  )
  await click(byText('.modal-actions .btn', 'Import'))
  await waitFor(`!${q('.modal')}`, 'import dialog to close')
  tiles = await requestTiles()
  assert(
    tiles.find((t) => t.name === 'Ping')?.folder === 'Shared' &&
      tiles.find((t) => t.name === 'Health (shared)')?.folder === 'Monitoring' &&
      !tiles.some((t) => t.name === 'Health check'),
    'import adds new items and replaces ones with the same id'
  )
  const onDiskNow = await evaluate(`JSON.parse(localStorage.getItem('hexman.requests.v1'))`)
  assert(
    onDiskNow.some((r) => r.name === 'Ping') && onDiskNow.some((r) => r.name === 'Health (shared)'),
    'imported requests are saved to disk right away'
  )

  /* --- collections folder --- */
  const folder = join(profile, 'collections')
  mkdirSync(folder)
  const waitForFile = async (rel, present = true) => {
    for (const end = Date.now() + 10_000; Date.now() < end;) {
      if (existsSync(join(folder, rel)) === present) return
      await sleep(100)
    }
    throw new Error(`Timed out waiting for ${rel} to be ${present ? 'written' : 'removed'}`)
  }
  await stubDialog('open', folder)
  await click(byText('.sidebar-foot .mini-btn', 'Settings'))
  await waitFor(q('.settings-editor'), 'settings view')
  await click(byText('.folder-row .btn', 'Choose folder…'))
  await waitFor(`${q('.notice-ok')}?.textContent.includes('Connected to')`, 'connect notice')
  await waitFor(`${q('.folder-path')}?.textContent.endsWith('collections')`, 'connected path')
  await waitForFile('Users/Get user.request.json')
  await waitForFile('_environments/Local.env.json')
  const missing = [
    'hexman-collections.json',
    'Users/collection.json',
    'Shared/Ping.request.json',
    'Monitoring/Health (shared).request.json',
    'Viewer.request.json',
    '_suites/Smoke_ users API.suite.json',
    '_environments/Local.env.json'
  ].filter((rel) => !existsSync(join(folder, rel)))
  assert(
    missing.length === 0,
    `connecting a folder writes one directory per collection and one file per item${missing.length ? ` (missing: ${missing.join(', ')})` : ''}`
  )

  cpSync(join(folder, 'Users'), join(folder, 'Users (team copy)'), { recursive: true })
  writeFileSync(
    join(folder, 'Auth', 'Refresh token.request.json'),
    JSON.stringify({ method: 'POST', url: '{{baseUrl}}/api/refresh' })
  )
  await evaluate(`window.dispatchEvent(new Event('focus'))`)
  await waitFor(`${tile('Refresh token')}`, 'hand-made request to appear')
  tiles = await requestTiles()
  assert(
    tiles.filter((t) => t.folder === 'Users (team copy)').length === 3 &&
      tiles.filter((t) => t.folder === 'Users').length === 3 &&
      tiles.find((t) => t.name === 'Refresh token').folder === 'Auth',
    'a collection copied into the folder, and a hand-made file, show up when the window regains focus'
  )
  const copyId = () =>
    JSON.parse(readFileSync(join(folder, 'Users (team copy)', 'Get user.request.json'), 'utf8')).id
  for (const end = Date.now() + 5000; copyId() === 'seed-0' && Date.now() < end;) await sleep(100)
  assert(copyId().startsWith('seed-0~'), 'the copy gets its own ids, written back to its files')

  await click(tile('Ping'))
  await waitFor(`${q('.name-input')}?.value === 'Ping'`, 'Ping editor')
  await typeInto(q('.name-input'), 'Ping v2', { replace: true })
  await waitFor(
    `${q('.name-input')}.value === 'Ping v2' && !${q('.btn-save')}.disabled`,
    'renamed draft'
  )
  await click(q('.btn-save'))
  await waitForFile('Shared/Ping v2.request.json')
  await waitForFile('Shared/Ping.request.json', false)
  assert(true, 'renaming and saving a request renames its file')

  rmSync(join(folder, 'Auth', 'Refresh token.request.json'))
  await evaluate(`window.dispatchEvent(new Event('focus'))`)
  await waitFor(`!${tile('Refresh token')}`, 'deleted file to disappear')
  assert(true, 'a file deleted outside Hexman disappears from the sidebar')

  console.log(`\n${passed} checks passed`)
} catch (err) {
  console.error(`\n✗ ${err.message}`)
  process.exitCode = 1
  try {
    const failure = join(tmpdir(), 'hexman-e2e-failure.png')
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' })
    writeFileSync(failure, Buffer.from(data, 'base64'))
    console.error(`  screenshot of the failure: ${failure}`)
  } catch {
    /* app not reachable */
  }
} finally {
  cdp?.close()
  main?.close()
  app.kill()
  const forceExit = setTimeout(() => app.kill('SIGKILL'), 5000)
  await exited
  clearTimeout(forceExit)
  api.close()
  rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
}

// SPDX-License-Identifier: Apache-2.0
import { useEffect, useMemo, useRef, useState } from 'react'
import example from '../../../../examples/quickstart.http?raw'
import type { NetworkSettings } from '../../../shared/http'
import { parseSheet, SHEET_HELP } from '../../../shared/sheet'
import { prettyBody } from '../model'
import { runSheet, summarizeStep, type StepResult } from '../../../shared/sheetRunner'
import AiLink from './AiLink'
import ConfirmDialog from './ConfirmDialog'
import './sheet.css'

interface Props {
  visible: boolean
  vars: Record<string, string>
  network: NetworkSettings
  envName: string
  onStatus: (status: string) => void
}

function Output({ outcome }: { outcome: StepResult }): React.JSX.Element {
  const { result, failure } = outcome
  if (!result.ok) return <p className="sheet-error">{result.error}</p>
  const { body, headers, truncated } = result.response
  const type = headers.find(([key]) => key.toLowerCase() === 'content-type')?.[1]
  return (
    <>
      {failure && <p className="sheet-error">{failure}</p>}
      {truncated && <p className="hint">Response preview truncated</p>}
      <pre>{prettyBody(body, type) || '(empty body)'}</pre>
      <details>
        <summary>Response headers ({headers.length})</summary>
        <pre>{headers.map(([k, v]) => k + ': ' + v).join('\n')}</pre>
      </details>
    </>
  )
}

const filename = (path: string): string => path.split(/[\\/]/).pop() || 'requests.http'

export default function RequestSheet({
  visible,
  vars,
  network,
  envName,
  onStatus
}: Props): React.JSX.Element {
  const [source, setSource] = useState(example)
  const [saved, setSaved] = useState(example)
  const [name, setName] = useState('quickstart.http')
  const [opening, setOpening] = useState(false)
  const [message, setMessage] = useState('')
  const [results, setResults] = useState<StepResult[]>([])
  const [expanded, setExpanded] = useState<number | null>(null)
  const [running, setRunning] = useState(false)
  const [stopOnFailure, setStopOnFailure] = useState(true)
  const [runEnv, setRunEnv] = useState('')
  const [stopped, setStopped] = useState(false)
  // The ref blocks a run at once; the state disables the controls while a file loads.
  const loadingFile = useRef(false)
  const [loading, setLoading] = useState(false)
  const active = useRef<{ controller: AbortController; id: string } | null>(null)
  const parsed = useMemo(() => {
    try {
      return { sheet: parseSheet(source) }
    } catch (err) {
      return { error: (err as Error).message }
    }
  }, [source])
  const steps = parsed.sheet?.steps ?? []
  const dirty = source !== saved
  const passed = results.filter((r) => !r.failure).length
  const summary = results.map((row, i) => summarizeStep(steps[i].line, row))

  function edit(text: string): void {
    setSource(text)
    setExpanded(null)
    setResults([])
    setMessage('')
    setStopped(false)
  }
  async function open(): Promise<void> {
    setOpening(false)
    if (active.current || loadingFile.current) return
    loadingFile.current = true
    setLoading(true)
    const result = await window.api.openFile('http').finally(() => {
      loadingFile.current = false
      setLoading(false)
    })
    if (result.status === 'error') setMessage(result.error)
    if (result.status === 'opened') {
      edit(result.content)
      setSaved(result.content)
      setName(filename(result.path))
    }
  }
  async function save(): Promise<void> {
    const result = await window.api.saveFile({ suggestedName: name, content: source })
    if (result.status === 'error') setMessage(result.error)
    if (result.status === 'saved') {
      setSaved(source)
      setName(filename(result.path))
      setMessage('Saved')
    }
  }
  async function run(): Promise<void> {
    if (!parsed.sheet || active.current || loadingFile.current) return
    const controller = new AbortController()
    const id = crypto.randomUUID()
    active.current = { controller, id }
    setRunning(true)
    setResults([])
    setExpanded(null)
    setStopped(false)
    setMessage('')
    setRunEnv(envName)
    try {
      await runSheet({
        sheet: parsed.sheet,
        environment: vars,
        stopOnFailure,
        signal: controller.signal,
        send: (input) => window.api.sendRequest(input, { id, network }),
        onResult: (outcome) => setResults((previous) => [...previous, outcome])
      })
    } catch (err) {
      setMessage((err as Error).message)
    } finally {
      setStopped(controller.signal.aborted)
      active.current = null
      setRunning(false)
    }
  }
  function stop(): void {
    const job = active.current
    if (!job) return
    job.controller.abort()
    void window.api.cancelRequest(job.id)
  }
  useEffect(() => {
    if (!visible) return
    const shortcut = (event: KeyboardEvent): void => {
      if (
        !(event.ctrlKey || event.metaKey) ||
        event.repeat ||
        document.querySelector('dialog[open]')
      )
        return
      if (event.key === 'Enter') {
        event.preventDefault()
        void run()
      }
      if (event.key.toLowerCase() === 's') {
        event.preventDefault()
        void save()
      }
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  })
  return (
    <section className="sheet" hidden={!visible} aria-label="Request sheet">
      <div className="sheet-actions">
        <h1>Request sheet</h1>
        <span className="sheet-name" title={name}>
          {dirty ? '● ' : ''}
          {name}
        </span>
        <span className="spacer" />
        <button
          className="btn"
          disabled={running || loading}
          onClick={() => (dirty ? setOpening(true) : open())}
        >
          Open
        </button>
        <button className="btn" onClick={save}>
          Save as
        </button>
        {running ? (
          <button className="btn btn-stop" onClick={stop}>
            Stop
          </button>
        ) : (
          <button
            className="btn btn-send sheet-run"
            title="Ctrl or Command + Enter"
            disabled={!steps.length || loading}
            onClick={run}
          >
            ▶ Run all
          </button>
        )}
      </div>
      <div className="sheet-body">
        <div className="sheet-source">
          <div className="sheet-head">
            <span className="field-label">HTTP · {steps.length} requests</span>
            <details className="sheet-help">
              <summary>Syntax</summary>
              <p>{SHEET_HELP}</p>
            </details>
          </div>
          <textarea
            aria-label="HTTP request sheet"
            spellCheck={false}
            value={source}
            readOnly={running || loading}
            onChange={(e) => edit(e.target.value)}
          />
          <label className="check-row">
            <input
              type="checkbox"
              checked={stopOnFailure}
              disabled={running}
              onChange={(e) => setStopOnFailure(e.target.checked)}
            />
            Stop on first failure
          </label>
        </div>
        <section className="sheet-results" aria-label="Sheet results">
          <div className="sheet-head">
            <span className="field-label">Results</span>
            <span className="stat" role="status">
              {stopped ? 'Stopped · ' : running ? 'Running · ' : ''}
              {results.length || running || stopped
                ? `${passed} passed · ${results.length - passed} failed`
                : 'Ready'}
            </span>
          </div>
          {(running || results.length > 0) && <p className="hint">Run environment · {runEnv}</p>}
          <div className="sheet-list">
            {parsed.error && (
              <p role="alert" className="sheet-error">
                {parsed.error}
              </p>
            )}
            {steps.map((step, i) => {
              const row = results[i]
              const response = row?.result.ok ? row.result.response : undefined
              const current = running && i === results.length
              const status = row
                ? (response?.status ?? 'Error')
                : current
                  ? 'Sending…'
                  : running
                    ? 'Queued'
                    : results.length || stopped
                      ? 'Skipped'
                      : 'Ready'
              return (
                <article key={i} className="sheet-row">
                  <button
                    className="sheet-row-head"
                    disabled={!row}
                    aria-expanded={expanded === i}
                    onClick={() => setExpanded(expanded === i ? null : i)}
                  >
                    <span className={`method method-${step.method.toLowerCase()}`}>
                      {step.method}
                    </span>
                    <span className="sheet-step-name">
                      {step.title}
                      <small>
                        Line {step.line} · expect {step.expected}
                      </small>
                    </span>
                    <span
                      className={row ? (row.failure ? 'sheet-failed' : 'sheet-passed') : 'stat'}
                    >
                      {row ? (row.failure ? '✕ ' : '✓ ') : ''}
                      {status}
                      {response && <small>{response.durationMs} ms</small>}
                    </span>
                    {row && <span aria-hidden="true">{expanded === i ? '−' : '+'}</span>}
                  </button>
                  {row && expanded === i && <Output outcome={row} />}
                </article>
              )
            })}
            {results.length > 0 && (
              <p className="hint">Select a result to inspect its body and headers.</p>
            )}
          </div>
        </section>
      </div>
      {message && (
        <p className="sheet-message" role="status">
          {message}
        </p>
      )}
      <AiLink
        dirty={dirty}
        summary={summary}
        busy={running || loading}
        onStatus={onStatus}
        onLoad={(text) => {
          edit(text)
          setSaved('')
          setName('proposal.http')
        }}
      />
      {opening && (
        <ConfirmDialog
          title="Replace unsaved changes?"
          confirmLabel="Choose file"
          onCancel={() => setOpening(false)}
          onConfirm={open}
        >
          <p className="hint">Opening another file will replace the current sheet.</p>
        </ConfirmDialog>
      )}
    </section>
  )
}

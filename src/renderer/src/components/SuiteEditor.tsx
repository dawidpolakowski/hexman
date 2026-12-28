// SPDX-License-Identifier: Apache-2.0
import type { Extractor } from '../extract'
import { EXTRACT_SOURCES, VARIABLE_NAME, createExtractor } from '../extract'
import type { ApiRequest, Folder } from '../model'
import type { Suite, SuiteStep } from '../suite'
import { LIMITS, createStep, plannedSamples } from '../suite'
import type { RunState } from '../useSuiteRuns'
import MethodBadge from './MethodBadge'
import NumberField from './NumberField'

interface Props {
  suite: Suite
  requests: ApiRequest[]
  folders: Folder[]
  run: RunState | undefined
  envName: string | null
  onChange: (patch: Partial<Suite>) => void
  onRun: () => void
  onStop: () => void
}

const pct = (part: number, whole: number): string =>
  whole ? `${((part / whole) * 100).toFixed(part === whole || part === 0 ? 0 : 1)}%` : '0%'

function SuiteEditor({
  suite,
  requests,
  folders,
  run,
  envName,
  onChange,
  onRun,
  onStop
}: Props): React.JSX.Element {
  const byId = new Map(requests.map((r) => [r.id, r]))
  const label = (r: ApiRequest): string => {
    const folder = folders.find((f) => f.id === r.folderId)
    return folder ? `${folder.name} / ${r.name}` : r.name
  }
  const saved = requests.filter((r) => r.saved)

  const updateStep = (id: string, patch: Partial<SuiteStep>): void =>
    onChange({ steps: suite.steps.map((s) => (s.id === id ? { ...s, ...patch } : s)) })
  const updateExtractor = (step: SuiteStep, id: string, patch: Partial<Extractor>): void =>
    updateStep(step.id, {
      extract: step.extract.map((ex) => (ex.id === id ? { ...ex, ...patch } : ex))
    })
  const moveStep = (index: number, delta: number): void => {
    const steps = [...suite.steps]
    const [step] = steps.splice(index, 1)
    steps.splice(index + delta, 0, step)
    onChange({ steps })
  }

  const running = run?.running ?? false
  const summary = run?.report
  const elapsed = run ? (run.endedAt ?? run.now) - run.startedAt : 0
  const failures = summary?.failures ?? []
  const labels = new Map(
    summary?.rows.map(({ stepId, requestId }, i) => [
      stepId,
      `${i + 1}. ${byId.get(requestId)?.name ?? 'Removed request'}`
    ])
  )
  const extracted = summary?.extracted ?? []

  let verdict = { text: 'Passed', cls: 'chip-ok' }
  if (running) verdict = { text: 'Running', cls: 'chip-muted' }
  else if (run?.stopped) verdict = { text: 'Stopped', cls: 'chip-warn' }
  else if (summary?.total.errors) verdict = { text: 'Failed', cls: 'chip-bad' }

  return (
    <div className="suite">
      <section className="editor">
        <div className="title-row">
          <span className="method method-suite">SUITE</span>
          <input
            className="name-input"
            value={suite.name}
            spellCheck={false}
            aria-label="Suite name"
            onChange={(e) => onChange({ name: e.target.value })}
          />
          <span className="env-note">
            {running
              ? `Running in ${run?.environment ?? 'no environment'}`
              : (envName ?? 'No environment')}
          </span>
          {running ? (
            <button className="btn btn-stop" onClick={onStop}>
              ■ Stop
            </button>
          ) : (
            <button
              className="btn btn-send btn-run"
              onClick={onRun}
              disabled={suite.steps.length === 0}
            >
              ▶ Run
            </button>
          )}
        </div>
        <div className="thread-group">
          <span className="field-label">Thread group</span>
          <NumberField
            label="Threads"
            value={suite.threads}
            min={1}
            max={LIMITS.threads}
            onChange={(threads) => onChange({ threads })}
          />
          <NumberField
            label="Ramp-up (s)"
            value={suite.rampUp}
            min={0}
            max={LIMITS.rampUp}
            onChange={(rampUp) => onChange({ rampUp })}
          />
          <NumberField
            label="Loops"
            value={suite.loops}
            min={1}
            max={LIMITS.loops}
            onChange={(loops) => onChange({ loops })}
          />
          <span className="tg-total">= {plannedSamples(suite)} samples</span>
        </div>
      </section>

      <section className="editor">
        <div className="field-head">
          <span className="field-label">Steps · assertions · extractors</span>
        </div>
        <div className="steps">
          {suite.steps.map((step, i) => {
            const r = byId.get(step.requestId)
            return (
              <div className="step" key={step.id}>
                <span className="step-index">{i + 1}</span>
                {r ? <MethodBadge request={r} /> : <span className="method">?</span>}
                <span className={`step-name${r ? '' : ' missing'}`}>
                  {r ? label(r) : 'Request was deleted'}
                </span>
                <label className="assert">
                  <span>Status</span>
                  <input
                    value={step.status}
                    placeholder="any"
                    spellCheck={false}
                    onChange={(e) => updateStep(step.id, { status: e.target.value })}
                  />
                </label>
                <label className="assert">
                  <span>Max ms</span>
                  <input
                    value={step.maxMs}
                    placeholder="—"
                    inputMode="numeric"
                    onChange={(e) => updateStep(step.id, { maxMs: e.target.value })}
                  />
                </label>
                <label className="assert assert-wide">
                  <span>Body contains</span>
                  <input
                    value={step.contains}
                    placeholder="—"
                    spellCheck={false}
                    onChange={(e) => updateStep(step.id, { contains: e.target.value })}
                  />
                </label>
                <div className="step-actions">
                  <button
                    className="tile-edit"
                    aria-label="Move up"
                    disabled={i === 0}
                    onClick={() => moveStep(i, -1)}
                  >
                    ↑
                  </button>
                  <button
                    className="tile-edit"
                    aria-label="Move down"
                    disabled={i === suite.steps.length - 1}
                    onClick={() => moveStep(i, 1)}
                  >
                    ↓
                  </button>
                  <button
                    className="tile-edit danger"
                    aria-label="Remove step"
                    onClick={() => onChange({ steps: suite.steps.filter((s) => s.id !== step.id) })}
                  >
                    ×
                  </button>
                </div>
                <div className="extractors">
                  {step.extract.map((ex) => {
                    const source = EXTRACT_SOURCES.find((s) => s.value === ex.source)
                    const badName = !!ex.variable.trim() && !VARIABLE_NAME.test(ex.variable.trim())
                    return (
                      <div className="extractor" key={ex.id}>
                        <span className="extract-braces">{'{{'}</span>
                        <input
                          className={`extract-var${badName ? ' bad' : ''}`}
                          value={ex.variable}
                          placeholder="token"
                          spellCheck={false}
                          aria-label="Variable name"
                          title={badName ? 'Letters, digits, _ . - only' : undefined}
                          onChange={(e) =>
                            updateExtractor(step, ex.id, { variable: e.target.value })
                          }
                        />
                        <span className="extract-braces">{'}}'}</span>
                        <span className="extract-arrow">←</span>
                        <select
                          value={ex.source}
                          aria-label="Extract from"
                          onChange={(e) =>
                            updateExtractor(step, ex.id, {
                              source: e.target.value as Extractor['source']
                            })
                          }
                        >
                          {EXTRACT_SOURCES.map((s) => (
                            <option key={s.value} value={s.value}>
                              {s.label}
                            </option>
                          ))}
                        </select>
                        <input
                          className="extract-expr"
                          value={ex.expr}
                          placeholder={source?.placeholder}
                          spellCheck={false}
                          aria-label="Extract expression"
                          onChange={(e) => updateExtractor(step, ex.id, { expr: e.target.value })}
                        />
                        <button
                          className="tile-edit danger"
                          aria-label="Remove extractor"
                          onClick={() =>
                            updateStep(step.id, {
                              extract: step.extract.filter((x) => x.id !== ex.id)
                            })
                          }
                        >
                          ×
                        </button>
                      </div>
                    )
                  })}
                  <button
                    className="mini-btn add-extract"
                    title="Save a value from this response as a variable for the next steps"
                    onClick={() =>
                      updateStep(step.id, { extract: [...step.extract, createExtractor()] })
                    }
                  >
                    + Extract variable
                  </button>
                </div>
              </div>
            )
          })}
        </div>
        <select
          className="add-step"
          value=""
          aria-label="Add step"
          disabled={saved.length === 0}
          onChange={(e) => {
            if (e.target.value) onChange({ steps: [...suite.steps, createStep(e.target.value)] })
          }}
        >
          <option value="">
            {saved.length ? '+ Add step: pick a saved request…' : 'Save a request first to add it'}
          </option>
          {saved.map((r) => (
            <option key={r.id} value={r.id}>
              {r.kind === 'graphql' ? 'GQL' : r.method} · {label(r)}
            </option>
          ))}
        </select>
      </section>

      {run && summary && (
        <section className="editor report">
          <div className="report-head">
            <span className={`chip ${verdict.cls}`}>{verdict.text}</span>
            <div className="progress" aria-label="Progress">
              <div style={{ width: pct(summary.total.samples, run.planned) }} />
            </div>
            <span className="stat">
              {summary.total.samples}/{run.planned} samples
            </span>
            <span className="stat">{(elapsed / 1000).toFixed(1)} s</span>
            <span className="stat">
              {elapsed ? ((summary.total.samples * 1000) / elapsed).toFixed(1) : '0.0'} req/s
            </span>
          </div>
          <table className="summary">
            <caption className="hint">
              Run environment · {run.environment ?? 'No environment'}
            </caption>
            <thead>
              <tr>
                <th>Step</th>
                <th>Samples</th>
                <th>Avg ms</th>
                <th>Min</th>
                <th>Max</th>
                <th>P90</th>
                <th>Errors</th>
              </tr>
            </thead>
            <tbody>
              {summary.rows.map((row) => (
                <tr key={row.stepId}>
                  <td>{labels.get(row.stepId)}</td>
                  <td>{row.samples}</td>
                  <td>{row.avg}</td>
                  <td>{row.min}</td>
                  <td>{row.max}</td>
                  <td>{row.p90}</td>
                  <td className={row.errors ? 'bad' : 'good'}>{pct(row.errors, row.samples)}</td>
                </tr>
              ))}
              <tr className="total">
                <td>Total</td>
                <td>{summary.total.samples}</td>
                <td>{summary.total.avg}</td>
                <td>{summary.total.min}</td>
                <td>{summary.total.max}</td>
                <td>{summary.total.p90}</td>
                <td className={summary.total.errors ? 'bad' : 'good'}>
                  {pct(summary.total.errors, summary.total.samples)}
                </td>
              </tr>
            </tbody>
          </table>
          {extracted.length > 0 && (
            <div className="extracted">
              <div className="field-label">Extracted variables (latest sample)</div>
              {extracted.map(([stepId, name, value]) => (
                <div className="extracted-row" key={`${stepId} ${name}`}>
                  <span className="failure-step">{labels.get(stepId)}</span>
                  <code className="extracted-name">{`{{${name}}}`}</code>
                  <span className="extracted-value" title={value}>
                    {value}
                  </span>
                </div>
              ))}
            </div>
          )}
          {failures.length > 0 && (
            <div className="failures">
              <div className="field-label">Failed samples (latest {failures.length})</div>
              {failures.map((s, i) => (
                <div className="failure" key={i}>
                  <span className="failure-where">
                    T{s.thread + 1} · loop {s.iteration + 1}
                  </span>
                  <span className="failure-step">{labels.get(s.stepId)}</span>
                  <span className="failure-why">{s.failures.join(' · ')}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  )
}

export default SuiteEditor

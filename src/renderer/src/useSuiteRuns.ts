// SPDX-License-Identifier: Apache-2.0
import { useRef, useState } from 'react'
import type { HttpRequestInput, NetworkSettings } from '../../shared/http'
import { createReport, type Report } from './report'
import type { Suite } from './suite'
import { plannedSamples, runSuite } from './suite'

export interface RunState {
  environment: string | null
  running: boolean
  stopped: boolean
  planned: number
  report: Report
  startedAt: number
  now: number // last progress tick, so elapsed time renders without reading the clock
  endedAt: number | null
}

const FLUSH_MS = 200

/** Runs suites in the background; statistics are published a few times a second. */
export function useSuiteRuns(
  resolve: (requestId: string, vars: Record<string, string>) => HttpRequestInput | undefined,
  network: NetworkSettings,
  environment: string | null
): {
  runs: Record<string, RunState>
  start: (suite: Suite) => void
  stop: (suiteId: string) => void
  discard: (suiteId: string) => void
} {
  const [runs, setRuns] = useState<Record<string, RunState>>({})
  const controllers = useRef(new Map<string, AbortController>())
  const patch = (id: string, update: Partial<RunState>): void =>
    setRuns((all) => (all[id] ? { ...all, [id]: { ...all[id], ...update } } : all))

  const start = (suite: Suite): void => {
    if (controllers.current.has(suite.id) || suite.steps.length === 0) return
    const controller = new AbortController()
    controllers.current.set(suite.id, controller)
    const report = createReport(suite.steps)
    const initial = report.snapshot()
    const now = Date.now()
    setRuns((all) => ({
      ...all,
      [suite.id]: {
        environment,
        running: true,
        stopped: false,
        planned: plannedSamples(suite),
        report: initial,
        startedAt: now,
        now,
        endedAt: null
      }
    }))

    const flush = (): void => {
      const snapshot = report.snapshot()
      const now = Date.now()
      patch(suite.id, { report: snapshot, now })
    }
    const timer = setInterval(flush, FLUSH_MS)

    // Pin the environment, requests and network settings for the entire run.
    runSuite({
      suite,
      resolve,
      send: (input) => window.api.sendRequest(input, { network }),
      onSample: report.add,
      signal: controller.signal
    }).finally(() => {
      clearInterval(timer)
      flush()
      controllers.current.delete(suite.id)
      patch(suite.id, { running: false, endedAt: Date.now() })
    })
  }

  const stop = (suiteId: string): void => {
    const controller = controllers.current.get(suiteId)
    if (!controller) return
    controller.abort()
    patch(suiteId, { stopped: true })
  }

  const discard = (suiteId: string): void => {
    controllers.current.get(suiteId)?.abort()
    setRuns((all) => {
      const next = { ...all }
      delete next[suiteId]
      return next
    })
  }

  return { runs, start, stop, discard }
}

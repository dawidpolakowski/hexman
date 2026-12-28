// SPDX-License-Identifier: Apache-2.0
import type { Sample, SuiteStep } from './suite'

export interface SummaryRow {
  samples: number
  errors: number
  avg: number
  min: number
  max: number
  p90: number
}

export interface Report {
  rows: (SummaryRow & { stepId: string; requestId: string })[]
  total: SummaryRow
  extracted: [string, string, string][]
  failures: Sample[]
}

// Durations are integer milliseconds. Keep one count per distinct time so the
// nearest-rank P90 stays exact without keeping and sorting every sample.
class Timings {
  private counts = new Map<number, number>()
  private samples = 0
  private errors = 0
  private sum = 0

  add({ ms, failures }: Sample): void {
    this.samples++
    if (failures.length) this.errors++
    this.sum += ms
    this.counts.set(ms, (this.counts.get(ms) ?? 0) + 1)
  }

  snapshot(): SummaryRow {
    const times = [...this.counts.keys()].sort((a, b) => a - b)
    let rank = Math.ceil(this.samples * 0.9)
    const p90 = times.find((ms) => {
      rank -= this.counts.get(ms)!
      return rank <= 0
    })
    return {
      samples: this.samples,
      errors: this.errors,
      avg: this.samples ? Math.round(this.sum / this.samples) : 0,
      min: times[0] ?? 0,
      max: times.at(-1) ?? 0,
      p90: p90 ?? 0
    }
  }
}

export function createReport(steps: SuiteStep[]): {
  add: (sample: Sample) => void
  snapshot: () => Report
} {
  const total = new Timings()
  const byStep = new Map(steps.map(({ id }) => [id, new Timings()]))
  const latest = new Map(steps.map(({ id }) => [id, new Map<string, string>()]))
  const failures: Sample[] = []
  return {
    add(sample) {
      total.add(sample)
      byStep.get(sample.stepId)?.add(sample)
      for (const [name, value] of sample.extracted ?? []) {
        latest.get(sample.stepId)?.set(name, value)
      }
      if (sample.failures.length) {
        failures.push(sample)
        if (failures.length > 50) failures.shift()
      }
    },
    snapshot() {
      const extracted: Report['extracted'] = []
      for (const [id, variables] of latest) {
        for (const [name, value] of variables) extracted.push([id, name, value])
      }
      return {
        extracted,
        rows: steps.map(({ id, requestId }) => ({
          stepId: id,
          requestId,
          ...byStep.get(id)!.snapshot()
        })),
        total: total.snapshot(),
        failures: [...failures].reverse()
      }
    }
  }
}

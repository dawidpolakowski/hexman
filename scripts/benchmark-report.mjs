// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict'
import { createReport } from '../src/renderer/src/report.ts'

const steps = Array.from({ length: 10 }, (_, i) => ({ id: String(i), requestId: String(i) }))
const samples = Array.from({ length: 100_000 }, (_, i) => ({
  stepId: steps[i % steps.length].id,
  ms: (i * 37) % 503,
  failures: i % 17 === 0 ? ['example'] : [],
  iteration: i,
  thread: 1,
  status: 200
}))

function measure() {
  const start = performance.now()
  const report = createReport(steps)
  let last
  for (const [i, sample] of samples.entries()) {
    report.add(sample)
    if ((i + 1) % 5000 === 0) last = report.snapshot()
  }
  const elapsed = performance.now() - start
  assert.equal(last.total.samples, samples.length)
  assert.equal(last.total.errors, Math.ceil(samples.length / 17))
  assert.equal(last.failures.length, 50)
  return elapsed
}

measure()
const results = Array.from({ length: 7 }, measure).sort((a, b) => a - b)
console.log(
  `Node ${process.version}, 100k samples, 10 steps, 20 snapshots, median ${results[3].toFixed(2)} ms`
)

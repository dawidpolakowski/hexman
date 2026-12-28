// SPDX-License-Identifier: Apache-2.0
import { open, readFile } from 'node:fs/promises'
import { parseArgs } from 'node:util'
import type { SharedResult } from '../shared/ai'
import { parseSheet, type Sheet } from '../shared/sheet'
import { parseVars } from '../shared/variables'
import { prepareSheet, runSheet, summarizeStep } from '../shared/sheetRunner'
import { statusMatches } from '../shared/http'
import { cancelRequest, sendRequest } from './http'

// Keep free-form input and response data out of CI artifacts.
function junit(sheet: Sheet, results: SharedResult[]): string {
  const failed = results.filter((r) => !r.passed).length
  const skipped = sheet.steps.length - results.length
  const cases = sheet.steps.map(({ line, method, expected }, index) => {
    const row = results[index]
    const reason =
      row?.status == null
        ? 'No HTTP response'
        : statusMatches(expected, row.status)
          ? 'JSON assertion or capture failed'
          : `Expected ${expected}, received ${row.status}`
    const tag = `<testcase classname="Hexman" name="Line ${line} ${method}" time="${(row?.ms ?? 0) / 1000}">`
    const outcome = !row ? '<skipped/>' : row.passed ? '' : `<failure message="${reason}"/>`
    return tag + outcome + '</testcase>'
  })
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<testsuite name="Hexman" tests="${cases.length}" failures="${failed}" errors="0" skipped="${skipped}">`,
    ...cases,
    '</testsuite>',
    ''
  ].join('\n')
}

async function main(): Promise<number> {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      'env-file': { type: 'string' },
      junit: { type: 'string' },
      check: { type: 'boolean' },
      continue: { type: 'boolean' }
    }
  })
  if (positionals.length !== 1 || (values.check && values.junit))
    throw new Error(
      'Usage: node out/main/cli.js FILE.http [--check | --junit NEW.xml] [--continue] [--env-file FILE]'
    )
  const sheet = parseSheet(await readFile(positionals[0], 'utf8'))
  const environment = values['env-file']
    ? parseVars(await readFile(values['env-file'], 'utf8'))
    : {}
  if (values.check) {
    prepareSheet(sheet, environment)
    console.log(JSON.stringify({ valid: true, requests: sheet.steps.length }))
    return 0
  }
  // Refuse an existing report before a run can change data on the server.
  if (values.junit) prepareSheet(sheet, environment)
  const report = values.junit ? await open(values.junit, 'wx') : undefined
  try {
    const controller = new AbortController()
    const id = crypto.randomUUID()
    process.once('SIGINT', () => {
      controller.abort()
      cancelRequest(id)
    })
    const results: SharedResult[] = []
    await runSheet({
      sheet,
      environment,
      signal: controller.signal,
      stopOnFailure: !values.continue,
      send: (input) => sendRequest(input, { id }),
      onResult: (row) => results.push(summarizeStep(sheet.steps[results.length].line, row))
    })
    const passed = results.length === sheet.steps.length && results.every((row) => row.passed)
    console.log(JSON.stringify({ passed, planned: sheet.steps.length, results }))
    if (report) await report.writeFile(junit(sheet, results))
    return controller.signal.aborted ? 130 : passed ? 0 : 1
  } finally {
    await report?.close()
  }
}

main()
  .then((code) => {
    process.exitCode = code
  })
  .catch((error: Error) => {
    console.error(JSON.stringify({ error: error.message }))
    process.exitCode = 2
  })

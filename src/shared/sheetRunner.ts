// SPDX-License-Identifier: Apache-2.0
import type { HttpRequestInput, HttpResult } from './http'
import type { SharedResult } from './ai'
import type { Sheet, SheetStep } from './sheet'
import { jsonText, matchesText, parseExact, parsePath, readPath } from './jsonPath'
import { pinDynamic, substitute } from './variables'
import { statusMatches } from './http'

export interface StepResult {
  result: HttpResult
  failure?: string
}

export function summarizeStep(line: number, { result, failure }: StepResult): SharedResult {
  return {
    line,
    passed: !failure,
    status: result.ok ? result.response.status : null,
    ms: result.ok ? result.response.durationMs : null
  }
}

type Vars = Record<string, string>

const expand = (text: string, vars: Vars): string => substitute(text, vars, 2_000_000)

function resolve(step: SheetStep, vars: Vars): HttpRequestInput {
  const url = expand(step.url, vars)
  if (!URL.canParse(url) || !/^https?:\/\//i.test(url) || /\s/.test(url)) {
    throw new Error('Use an absolute HTTP or HTTPS URL without spaces')
  }
  const headers = Object.fromEntries(
    Object.entries(step.headers).map(([key, value]) => {
      const resolved = expand(value, vars)
      if (/[\r\n]/.test(resolved)) throw new Error('A header value contains a line break')
      return [key, resolved]
    })
  )
  return {
    method: step.method,
    url,
    headers,
    body: step.body && expand(step.body, vars),
    // A step that expects a redirect checks the redirect itself, not the page behind it.
    ...(step.expected.startsWith('3') ? { redirect: 'manual' as const } : {})
  }
}

// Check the entire sheet before sending even the first request. Captures will
// be available only at runtime, so use a placeholder for their values here.
export function prepareSheet(sheet: Sheet, environment: Vars): Vars {
  const vars: Vars = Object.assign(Object.create(null), environment)
  let budget = 4_000_000
  for (const [name, value] of sheet.variables) {
    vars[name] = substitute(value, vars, budget)
    budget -= vars[name].length
  }
  const preview: Vars = Object.assign(Object.create(null), vars)
  for (const step of sheet.steps) {
    try {
      resolve(step, preview)
      for (const assertion of step.assertions) {
        parsePath(assertion.path)
        expand(assertion.value, preview)
      }
      for (const capture of step.captures) {
        parsePath(capture.path)
        preview[capture.name] = '1'
      }
    } catch (error) {
      throw new Error(`Line ${step.line}: ${(error as Error).message}`)
    }
  }
  return vars
}

interface Options {
  sheet: Sheet
  environment: Vars
  send: (request: HttpRequestInput) => Promise<HttpResult>
  signal: AbortSignal
  onResult: (outcome: StepResult) => void
  stopOnFailure: boolean
}

export async function runSheet({
  sheet,
  environment,
  send,
  signal,
  onResult,
  stopOnFailure
}: Options): Promise<void> {
  const vars = prepareSheet(sheet, environment)
  // The same variables with a placeholder for each capture: what the origin is without them.
  const reference: Vars = Object.assign(Object.create(null), vars)
  for (const step of sheet.steps) {
    if (signal.aborted) return
    let result: HttpResult
    try {
      const url = pinDynamic(step.url)
      const input = resolve({ ...step, url }, vars)
      if (new URL(input.url).origin !== new URL(expand(url, reference)).origin)
        throw new Error('Captured values cannot change the request origin')
      result = await send(input)
    } catch (error) {
      result = { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
    if (signal.aborted) return
    let failure: string | undefined
    if (!result.ok) failure = result.error
    else if (!statusMatches(step.expected, result.response.status))
      failure = `Expected ${step.expected}, got ${result.response.status}`
    else if (step.captures.length || step.assertions.length) {
      try {
        const body: unknown = parseExact(result.response.body)
        const valueAt = (path: string): unknown => {
          const value = readPath(body, path)
          if (value === undefined) throw new Error(`Missing JSON value at ${path}`)
          return value
        }
        for (const check of step.assertions) {
          if (!matchesText(valueAt(check.path), expand(check.value, vars)))
            throw new Error(`Assertion failed at ${check.path}`)
        }
        const values = step.captures.map(
          ({ name, path }) => [name, jsonText(valueAt(path))] as const
        )
        for (const [key, value] of values) vars[key] = value
      } catch (error) {
        failure =
          error instanceof SyntaxError ? 'Expected a JSON response' : (error as Error).message
      }
    }
    for (const { name } of step.captures) reference[name] = '1'
    // Never reuse an older capture if the current step failed.
    if (failure) for (const { name } of step.captures) delete vars[name]
    onResult({ result, failure })
    if (failure && stopOnFailure) return
  }
}

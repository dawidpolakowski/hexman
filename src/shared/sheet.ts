// SPDX-License-Identifier: Apache-2.0
import { METHODS } from './http'

export const SHEET_HELP = `Start with @name = value variables and shared Header: value lines.
Use ### Title before each request. Optional # @expect 201 or # @expect 2xx (default 2xx)
and # @capture name = $.json.path go before the method. Use # @assert $.name = Ada
to check a JSON value. Write METHOD absolute-url,
then any local header overrides. Leave a blank line before the optional body.
Use {{name}} for variables. Review all destinations before running.`

export interface SheetStep {
  line: number
  title: string
  method: string
  url: string
  headers: Record<string, string>
  body?: string
  expected: string
  assertions: { path: string; value: string }[]
  captures: { name: string; path: string }[]
}

export interface Sheet {
  variables: [string, string][]
  steps: SheetStep[]
}

export function parseSheet(source: string): Sheet {
  const lines = source.replace(/^\uFEFF/, '').split(/\r?\n/)
  const variables: Sheet['variables'] = []
  const shared = new Map<string, [string, string]>()
  const steps: SheetStep[] = []
  const fail = (i: number, message: string): never => {
    throw new Error(`Line ${i + 1}: ${message}`)
  }
  const header = (i: number, headers: typeof shared): void => {
    const match = /^([\w!#$%&'*+.^_|~-]+):[ \t]*(.*)$/.exec(lines[i].trim())
    if (!match) return fail(i, 'Expected a header like Accept: application/json')
    headers.set(match[1].toLowerCase(), [match[1], match[2]])
  }
  const divider = /^###(?!#)/
  const directive = /^#\s*@/
  let i = 0
  while (i < lines.length && !divider.test(lines[i])) {
    const line = lines[i].trim()
    const variable = /^@([\w.-]+)\s*=\s*(.*)$/.exec(line)
    if (variable) variables.push([variable[1], variable[2]])
    else if (directive.test(line)) fail(i, 'Put @expect, @assert and @capture below a ### title')
    else if (line && !line.startsWith('#')) header(i, shared)
    i++
  }
  if (i === lines.length) fail(0, 'Start a request with ### followed by its title')
  while (i < lines.length) {
    const start = i
    const title = lines[i++].slice(3).trim()
    const assertions: SheetStep['assertions'] = []
    const captures: SheetStep['captures'] = []
    let expected = '2xx'
    while (i < lines.length && !divider.test(lines[i])) {
      const line = lines[i].trim()
      if (line && !line.startsWith('#')) break
      const expect = /^#\s*@expect\s+([1-5](?:\d\d|xx))$/i.exec(line)
      const capture = /^#\s*@capture\s+([\w.-]+)\s*=\s*(\$.+|\$)$/.exec(line)
      const assertion = /^#\s*@assert\s+(\$[^=]*)=(.*)$/.exec(line)
      if (expect) expected = expect[1].toLowerCase()
      else if (assertion) assertions.push({ path: assertion[1].trim(), value: assertion[2].trim() })
      else if (capture) captures.push({ name: capture[1], path: capture[2] })
      else if (directive.test(line)) fail(i, 'Invalid @expect, @assert or @capture directive')
      i++
    }
    const request = /^(\w+)\s+(.+)$/i.exec(lines[i]?.trim() ?? '')
    if (!request || !METHODS.some((m) => m === request[1].toUpperCase())) {
      return fail(Math.min(i, lines.length - 1), 'Expected a method and URL after ###')
    }
    const method = request[1].toUpperCase()
    const url = request[2]
    const line = i + 1
    i++
    const headers = new Map(shared)
    while (i < lines.length && !divider.test(lines[i]) && lines[i].trim()) {
      const line = lines[i].trim()
      if (directive.test(line)) fail(i, 'Put @expect, @assert and @capture above the method')
      if (!line.startsWith('#')) header(i, headers)
      i++
    }
    if (i < lines.length && !lines[i].trim()) i++
    const bodyStart = i
    while (i < lines.length && !divider.test(lines[i])) i++
    let end = i
    while (end > bodyStart && !lines[end - 1].trim()) end--
    const body = lines.slice(bodyStart, end).join('\n') || undefined
    if (body && (method === 'GET' || method === 'HEAD'))
      fail(bodyStart, 'GET and HEAD cannot have a body. Add ### before the next request.')
    if (steps.length >= 100) fail(start, 'Use at most 100 requests per sheet')
    steps.push({
      line,
      title: title || `Request ${steps.length + 1}`,
      method,
      url,
      headers: Object.fromEntries(headers.values()),
      body,
      expected,
      assertions,
      captures
    })
  }
  return { variables, steps }
}

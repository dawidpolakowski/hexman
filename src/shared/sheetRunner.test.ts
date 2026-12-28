// SPDX-License-Identifier: Apache-2.0
import { describe, it, expect, vi } from 'vitest'
import type { HttpRequestInput, HttpResult } from './http'
import { parseSheet } from './sheet'
import { matchesText, parseExact } from './jsonPath'
import { prepareSheet, runSheet, type StepResult } from './sheetRunner'

const sheet = `@api = {{base}}/v1
Accept: application/json
X-Demo: common

### Create
# @expect 201
# @capture id = $.id
POST {{api}}/items
x-demo: local

{
  "name": "{{item}}"
}

### Read
# @assert $.name = {{item}}
GET {{api}}/items/{{id}}`
const environment = { base: 'https://example.test', item: 'test', id: 'old' }
function response(status: number, body = '{}'): HttpResult {
  return {
    ok: true,
    response: {
      status,
      body,
      headers: [],
      truncated: false,
      durationMs: 5,
      sizeBytes: body.length,
      statusText: 'OK'
    }
  }
}

describe('request sheets', () => {
  it('accepts CRLF and overrides global headers without affecting subsequent requests', () => {
    const { steps } = parseSheet('\uFEFF' + sheet.replaceAll('\n', '\r\n'))
    expect(steps).toHaveLength(2)
    expect(steps[0].headers).toEqual({ Accept: 'application/json', 'x-demo': 'local' })
    expect(steps[1].headers['X-Demo']).toBe('common')
    expect(steps[0].body).toBe('{\n  "name": "{{item}}"\n}')
  })

  it.each([
    '',
    '### One',
    '### Bad\nFOO http://a',
    '### Bad\nGET http://a\nBad header',
    '### Bad\nGET http://a\n\ncontent',
    '### Test\n# @expect bogus\nGET http://a',
    '### Test\nGET http://a\n'.repeat(101)
  ])('reports a line for invalid syntax %#', (source) => {
    expect(() => parseSheet(source)).toThrow(/Line \d+/)
  })

  it('resolves captures in order, checks JSON, and leaves environment values alone', async () => {
    const inputs: HttpRequestInput[] = []
    const results: StepResult[] = []
    await runSheet({
      sheet: parseSheet(sheet),
      environment,
      signal: new AbortController().signal,
      stopOnFailure: true,
      send: async (input) => {
        inputs.push(input)
        return inputs.length === 1 ? response(201, '{"id":37}') : response(200, '{"name":"test"}')
      },
      onResult: (r) => results.push(r)
    })
    expect(inputs.map((r) => r.url)).toEqual([
      'https://example.test/v1/items',
      'https://example.test/v1/items/37'
    ])
    expect(JSON.parse(inputs[0].body!)).toEqual({ name: 'test' })
    expect(results.map((r) => r.failure)).toEqual([undefined, undefined])
    expect(environment.id).toBe('old')
  })

  it('preflights later variables and capture expressions before any send', async () => {
    const send = vi.fn()
    const parsed = parseSheet(sheet + '\n### Broken\nGET {{missing}}/a')
    await expect(
      runSheet({
        sheet: parsed,
        environment,
        signal: new AbortController().signal,
        stopOnFailure: true,
        send,
        onResult: vi.fn()
      })
    ).rejects.toThrow('Undefined variable')
    expect(send).not.toHaveBeenCalled()
    expect(() => prepareSheet(parseSheet(sheet.replace('$.id', '$.id[')), environment)).toThrow(
      'Invalid JSON path'
    )
    expect(() =>
      prepareSheet(parseSheet(sheet.replace('common', '{{item}}')), {
        ...environment,
        item: 'test\nInvalid'
      })
    ).toThrow('line break')
  })

  it('continues without reusing stale captures on failure', async () => {
    const send = vi.fn(async () => response(201))
    const results: StepResult[] = []
    await runSheet({
      sheet: parseSheet(sheet),
      environment,
      signal: new AbortController().signal,
      stopOnFailure: false,
      send,
      onResult: (r) => results.push(r)
    })
    expect(results.map((r) => r.failure)).toEqual([
      'Missing JSON value at $.id',
      'Undefined variable {{id}}'
    ])
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('rejects excessive expansion before sending', () => {
    const expansion = '@a = start\n' + '@a = {{a}}{{a}}\n'.repeat(24)
    expect(() => prepareSheet(parseSheet(expansion + sheet), environment)).toThrow('too large')
  })

  it('blocks a capture that redirects shared headers to another origin', async () => {
    const send = vi.fn(async () => response(201, '{"id":"another.test"}'))
    const results: StepResult[] = []
    await runSheet({
      sheet: parseSheet(sheet.replace('{{api}}/items/{{id}}', 'https://{{id}}/items')),
      environment,
      signal: new AbortController().signal,
      stopOnFailure: false,
      send,
      onResult: (r) => results.push(r)
    })
    expect(results[1].failure).toMatch(/origin/)
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('splits requests on ### without a space', () => {
    const { steps } = parseSheet('### A\nPOST http://a/\n\n{"a":1}\n\n###B\nGET http://a/b')
    expect(steps.map((s) => [s.title, s.body])).toEqual([
      ['A', '{"a":1}'],
      ['B', undefined]
    ])
  })

  it('rejects checks outside a request instead of ignoring them', () => {
    expect(() => parseSheet('# @expect 201\n### A\nGET http://a/')).toThrow('Line 1')
    expect(() => parseSheet('### A\nGET http://a/\n# @assert $.a = 1')).toThrow('Line 3')
  })

  it('does not send commented-out headers', () => {
    const { steps } = parseSheet('### A\nGET http://a/\n#Authorization: x\n# Accept: y\nX-A: 1')
    expect(steps[0].headers).toEqual({ 'X-A': '1' })
  })

  it('parses a malformed long assertion quickly', () => {
    const started = performance.now()
    expect(() => parseSheet(`### A\n# @assert $${' '.repeat(60_000)}x\nGET http://a/`)).toThrow(
      'Line 2'
    )
    expect(performance.now() - started).toBeLessThan(1000)
  })

  async function run(source: string, body: string): Promise<[HttpRequestInput[], StepResult[]]> {
    const inputs: HttpRequestInput[] = []
    const results: StepResult[] = []
    await runSheet({
      sheet: parseSheet(source),
      environment: {},
      signal: new AbortController().signal,
      stopOnFailure: true,
      send: async (input) => {
        inputs.push(input)
        return response(200, body)
      },
      onResult: (r) => results.push(r)
    })
    return [inputs, results]
  }

  it('keeps every digit of captured ids', async () => {
    const [inputs] = await run(
      '### A\n# @capture id = $.id\n# @capture all = $\nGET http://a/\n### B\nPOST http://a/{{id}}\n\n{{all}}',
      '{"id":12345678901234567891}'
    )
    expect(inputs[1].url).toBe('http://a/12345678901234567891')
    expect(inputs[1].body).toBe('{"id":12345678901234567891}')
  })

  it('compares numbers by text or value within number precision', () => {
    const { price, id } = parseExact('{"price":10.50,"id":12345678901234567891}') as Record<
      string,
      unknown
    >
    expect(['10.50', '10.5', '10.51'].map((v) => matchesText(price, v))).toEqual([
      true,
      true,
      false
    ])
    expect(matchesText(id, '12345678901234567891')).toBe(true)
    expect(matchesText(id, '12345678901234567000')).toBe(false)
  })

  it('allows dynamic values in the host', async () => {
    const [inputs, results] = await run('### A\nGET http://{{$uuid}}.example.test/', '{}')
    expect(inputs).toHaveLength(1)
    expect(results[0].failure).toBeUndefined()
  })

  it('asks for the redirect itself only when a step expects one', async () => {
    const [inputs] = await run('### A\nGET http://a/\n### B\n# @expect 302\nGET http://a/', '{}')
    expect(inputs.map((i) => i.redirect)).toEqual([undefined, 'manual'])
  })

  it('stops after a failed assertion', async () => {
    const send = vi.fn(async () => response(200, '{"name":"wrong"}'))
    const results: StepResult[] = []
    await runSheet({
      sheet: parseSheet(sheet.replace('# @expect 201', '# @assert $.name = test')),
      environment,
      signal: new AbortController().signal,
      stopOnFailure: true,
      send,
      onResult: (r) => results.push(r)
    })
    expect(results[0].failure).toMatch(/Assertion failed/)
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('stops before scheduling another step when canceled', async () => {
    const controller = new AbortController()
    const send = vi.fn(async () => {
      controller.abort()
      return response(201, '{"id":42}')
    })
    const onResult = vi.fn()
    await runSheet({
      sheet: parseSheet(sheet),
      environment,
      signal: controller.signal,
      stopOnFailure: false,
      send,
      onResult
    })
    expect(send).toHaveBeenCalledTimes(1)
    expect(onResult).not.toHaveBeenCalled()
  })
})

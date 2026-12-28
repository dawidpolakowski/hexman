// SPDX-License-Identifier: Apache-2.0
/* ---- JSON path: $.a.b[0]['c d'][-1] ---- */

const SEGMENT = /^(?:\.([A-Za-z_$][\w$-]*)|\[(-?\d+)\]|\[\s*'([^']*)'\s*\]|\[\s*"([^"]*)"\s*\])/

export function parsePath(path: string): (string | number)[] {
  let rest = path.trim()
  if (rest.startsWith('$')) rest = rest.slice(1)
  else if (/^[A-Za-z_]/.test(rest)) rest = `.${rest}` // "data.token" works too
  const segments: (string | number)[] = []
  while (rest) {
    const m = SEGMENT.exec(rest)
    if (!m) throw new Error(`Invalid JSON path "${path}"`)
    segments.push(m[1] ?? (m[2] !== undefined ? Number(m[2]) : (m[3] ?? m[4])))
    rest = rest.slice(m[0].length)
  }
  return segments
}

// JSON.rawJSON and the reviver's source text are missing from the TypeScript lib.
type Reviver = (key: string, value: unknown, context?: { source?: string }) => unknown
const { rawJSON, isRawJSON } = JSON as unknown as {
  rawJSON: (text: string) => { rawJSON: string }
  isRawJSON: (value: unknown) => value is { rawJSON: string }
}

/** Parses JSON but keeps the text of numbers that JavaScript would write differently (long ids, 10.50). */
export function parseExact(text: string): unknown {
  const keep: Reviver = (_key, value, context) =>
    typeof value === 'number' && context?.source && context.source !== String(value)
      ? rawJSON(context.source)
      : value
  return JSON.parse(text, keep as Parameters<typeof JSON.parse>[1])
}

/** A parsed value as text: strings as they are, everything else as JSON. */
export const jsonText = (value: unknown): string =>
  typeof value === 'string' ? value : JSON.stringify(value)

/** Compares by text. 10.50 also equals 10.5, but digits beyond number precision must match. */
export function matchesText(value: unknown, expected: string): boolean {
  if (jsonText(value) === expected) return true
  if (!isRawJSON(value)) return false
  const number = Number(value.rawJSON)
  return Math.abs(number) <= Number.MAX_SAFE_INTEGER && String(number) === expected
}

/** The value at the path, or undefined when any segment is missing. */
export function readPath(value: unknown, path: string): unknown {
  let current = value
  for (const segment of parsePath(path)) {
    if (Array.isArray(current)) {
      if (segment === 'length') current = current.length
      else if (typeof segment === 'number') current = current.at(segment)
      else return undefined
    } else if (typeof current === 'object' && current !== null) {
      const key = String(segment)
      if (!Object.hasOwn(current, key)) return undefined
      current = (current as Record<string, unknown>)[key]
    } else {
      return undefined
    }
  }
  return current
}

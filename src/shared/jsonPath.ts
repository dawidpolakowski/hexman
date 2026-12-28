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

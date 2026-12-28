// SPDX-License-Identifier: Apache-2.0
export function parseVars(text: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const eq = line.indexOf('=')
    if (eq <= 0) continue
    out[line.slice(0, eq).trim()] = line.slice(eq + 1).trim()
  }
  return out
}

const DYNAMIC: Record<string, () => string> = {
  $uuid: () => crypto.randomUUID(),
  $timestamp: () => String(Math.floor(Date.now() / 1000)),
  $isoTimestamp: () => new Date().toISOString(),
  $randomInt: () => String(Math.floor(Math.random() * 1000))
}

export const DYNAMIC_VARS = Object.keys(DYNAMIC)

/** Replaces only {{$uuid}}-style values, so the rest can be expanded more than once. */
export function pinDynamic(text: string): string {
  return text.replace(/\{\{\s*(\$\w+)\s*\}\}/g, (match, name: string) =>
    Object.hasOwn(DYNAMIC, name) ? DYNAMIC[name]() : match
  )
}

/** Replaces {{name}} with environment values and {{$uuid}}-style dynamic values. */
export function substitute(text: string, vars: Record<string, string>, limit = Infinity): string {
  let remaining = limit - text.length
  if (remaining < 0) throw new Error('Expanded value is too large')
  return text.replace(/\{\{\s*([$\w.-]+)\s*\}\}/g, (_match, name: string) => {
    const value = Object.hasOwn(DYNAMIC, name)
      ? DYNAMIC[name]()
      : Object.hasOwn(vars, name)
        ? vars[name]
        : undefined
    if (value === undefined) throw new Error(`Undefined variable {{${name}}}`)
    remaining -= value.length - _match.length
    if (remaining < 0) throw new Error('Expanded value is too large')
    return value
  })
}

import { UnreadableError } from '#errors/unreadable-error'
import { isRecord } from '#mcp/server'

/** A row's fields, or a reference's: one that is no object is the API's shape changed. */
export function fieldsOf(row: unknown): Record<string, unknown> {
  if (!isRecord(row)) throw new UnreadableError()
  return row
}

/** A reference to another model's row, as the fields a select asked of it; null where it refers to none. */
export function joined(value: unknown): Record<string, unknown> | null {
  if (value === undefined || value === null) return null
  return fieldsOf(value)
}

/** A text field as one line, null where the API leaves it out or sends it empty. */
export function text(value: unknown): string | null {
  if (value === undefined || value === null) return null
  if (typeof value !== 'string') throw new UnreadableError()
  const line = value.replace(/\s+/g, ' ').trim()
  return line === '' ? null : line
}

/** A text field every row has: one left out is the API's shape changed. */
export function required(value: unknown): string {
  const read = text(value)
  if (read === null) throw new UnreadableError()
  return read
}

const NUMERAL = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/

/** A number, sent as a number or as a numeric string; null where it is left out. */
export function amount(value: unknown): number | null {
  if (value === undefined || value === null) return null
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && NUMERAL.test(value)) return Number(value)
  throw new UnreadableError()
}

/** A whole number such as a year, sent as a number or as a numeric string; null where it is left out. */
export function whole(value: unknown): number | null {
  const read = amount(value)
  if (read !== null && !Number.isSafeInteger(read)) throw new UnreadableError()
  return read
}

/** A yes-or-no the data writes as 1 or 0, as a number or as a string; no where it is left out. */
export function flag(value: unknown): boolean {
  const read = whole(value)
  if (read === null || read === 0) return false
  if (read === 1) return true
  throw new UnreadableError()
}

/**
 * s as a Spinta string literal inside a query: quoted, then escaped, but for the slash, which the API's proxy refuses
 * escaped (HTTP 400 for %2F, 2026-11-28) and which ends nothing inside a query. s holds no quote nor backslash: the
 * arguments refuse them, so nothing in it can end the literal.
 */
export function quoted(s: string): string {
  return encodeURIComponent(`"${s}"`)
    .replaceAll('%2F', '/')
    .replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)
}

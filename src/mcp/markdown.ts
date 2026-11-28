/**
 * How a tool's answer is written: Markdown for a model to read, never JSON. A `##` heading naming what was asked,
 * several results that share fields as one table, a record's own values as `**Label:** value` lines under its `###`
 * heading, and the source on the last line. Nothing found is one sentence instead.
 */

/** What an answer writes where the source gives no value. */
export const NONE = '—'

/** A value as the source gives it, numbers unrounded and unseparated, or — where it gives none. */
export type Value = string | number | null

/** Who published what an answer is read from, and under what licence ("public pages" for a site's own). */
export type Source = { from: string; licence: string }

/** The answer's blocks, a blank line between each. */
export function answer(blocks: readonly string[]): string {
  return blocks.join('\n\n')
}

/** The heading naming what was asked. */
export function heading(title: string): string {
  return `## ${oneLine(title)}`
}

/** One group under its heading: a record, or a set of results, its blocks a blank line apart. */
export function group(title: string, blocks: readonly string[]): string {
  return answer([`### ${oneLine(title)}`, ...blocks])
}

/** One part of a group under its own heading, its blocks a blank line apart. */
export function part(title: string, blocks: readonly string[]): string {
  return answer([`#### ${oneLine(title)}`, ...blocks])
}

/** One label line: `**Label:** value`. */
export function labelled(label: string, value: Value): string {
  return `**${label}:** ${oneLine(written(value))}`
}

/** Several results that share fields: one table, a row each, every cell on one line with its pipes escaped. */
export function table(columns: readonly string[], rows: readonly (readonly Value[])[]): string {
  const line = (cells: readonly string[]): string => `| ${cells.join(' | ')} |`
  return [
    line(columns.map(cell)),
    line(columns.map(() => '---')),
    ...rows.map((row) => line(row.map((value) => cell(written(value))))),
  ].join('\n')
}

/** The last line: who published it, its licence, and the day it was read. */
export function sourceLine(source: Source, read: Date): string {
  return `_Source: ${oneLine(source.from)}, ${source.licence}, read ${dayOf(read)}._`
}

/** A date as YYYY-MM-DD, the calendar day where the server runs. */
function dayOf(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

function written(value: Value): string {
  if (value === null || value === '') return NONE
  return String(value)
}

/** text on one line: a newline would end its line, or its table row, early. */
function oneLine(text: string): string {
  return text.replace(/\s*[\r\n]+\s*/g, ' ')
}

/** text as one table cell: a pipe in it would end the cell. */
function cell(text: string): string {
  return oneLine(text).replaceAll('|', '\\|')
}

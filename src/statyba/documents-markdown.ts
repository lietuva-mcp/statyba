import { answer, group, heading, NONE, sourceLine, table } from '#mcp/markdown'
import { type Building, DOCUMENTS_SOURCE, type Documents, type Plot } from '#statyba/documents'
import { howMany, noneFound } from '#statyba/found'

const DOCUMENT_COLUMNS = [
  'Number',
  'Date',
  'Type',
  'Kind',
  'Status',
  'Entry date',
  'Project',
  'Project number',
  'Project year',
]

const BUILDING_COLUMNS = [
  'Document',
  'Unique number',
  'Name',
  'Purpose',
  'New purpose',
  'Category',
  'Works',
  'Built',
  'Address',
  'Plots',
]

/**
 * The documents as Markdown: one table of them, newest first, then one of the buildings each covers by its number,
 * and the source last; or the one sentence saying none were found.
 */
export function documentsMarkdown(found: Documents, read: Date): string {
  const { searched, documents, complete } = found
  if (documents.length === 0) return noneFound(`construction documents for ${searched}`, complete)
  const rows = documents.map((d) => [
    d.number,
    d.date,
    d.type,
    d.kind,
    d.status,
    d.entry_date,
    d.project?.name ?? null,
    d.project?.number ?? null,
    d.project?.year ?? null,
  ])
  const buildings = documents.flatMap((d) => d.buildings.map((b) => buildingRow(d.number, b)))
  return answer([
    heading(`Construction documents: ${searched}, ${howMany(documents.length, complete)}`),
    group('Documents', [table(DOCUMENT_COLUMNS, rows)]),
    group('Buildings', [table(BUILDING_COLUMNS, buildings)]),
    sourceLine(DOCUMENTS_SOURCE, read),
  ])
}

function buildingRow(document: string, b: Building): (string | number | null)[] {
  const plots = b.plots.map(plotOf).join('; ')
  return [
    document,
    b.unique_number,
    b.name,
    b.purpose,
    b.new_purpose,
    b.category,
    b.works,
    b.built,
    b.address,
    plots,
  ]
}

/** A plot as its cadastral number, its registration and status after it where Infostatyba gives them. */
function plotOf(plot: Plot): string {
  const about = [plot.registration, plot.status].filter((part) => part !== null)
  const number = plot.cadastral_number ?? NONE
  return about.length === 0 ? number : `${number} (${about.join(', ')})`
}

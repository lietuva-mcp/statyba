import type { Source } from '#mcp/markdown'
import { withoutContacts } from '#site/contacts'
import type { Lookup } from '#statyba/args'
import { fieldsOf, required, text, whole } from '#statyba/fields'
import type { Spinta } from '#statyba/spinta'

/** The attribution CC BY 4.0 asks of an answer. */
export const DOCUMENTS_SOURCE: Source = {
  from:
    'Statybos sektoriaus vystymo agentūra, Statiniai ir su jais susiję dokumentai Lietuvos Respublikos statybos ' +
    'leidimų ir statybos valstybinės priežiūros informacinėje sistemoje „Infostatyba“ (open data, ' +
    'data.gov.lt/datasets/1000)',
  licence: 'CC BY 4.0',
}

const MODEL = 'infostatyba/Statinys'

/** A row is one document, one building it covers and one plot: only what is answered is asked for. */
const FIELDS =
  'select(dokumento_reg_nr,dokumento_reg_data,dokumento_kategorija,dok_irasas,dok_statusas,iraso_data,' +
  'projekto_pavadinimas,projekto_reg_nr,projekto_metai,statinio_id,unikalus_numeris,statinio_pavadinimas,' +
  'statinio_paskirtis,statinio_pakeista_paskirtis,statinio_kategorija,statybos_rusis,pastatymo_metai,adresas,' +
  'kadastro_nr,ploto_reg_tipas,sklypo_reg_statusas)'

/**
 * The rows one answer reads, newest first. A house has a dozen; a port's plot in Klaipėda 15 363, and a power line's
 * unique number 2 478 (2026-11-28): past this the oldest are left out and the answer says it is not complete.
 */
export const ROW_LIMIT = 1000

/** The documents one answer holds, newest first: past them the answer says it is not complete. */
export const DOCUMENT_LIMIT = 50

export type Plot = {
  cadastral_number: string | null
  registration: string | null
  status: string | null
}

export type Building = {
  unique_number: string | null
  name: string | null
  purpose: string | null
  new_purpose: string | null
  category: string | null
  works: string | null
  built: number | null
  address: string | null
  plots: Plot[]
}

export type Project = { name: string | null; number: string | null; year: number | null }

export type Document = {
  number: string
  date: string | null
  type: string | null
  kind: string
  status: string | null
  entry_date: string | null
  project: Project | null
  buildings: Building[]
}

export type Documents = {
  searched: string
  documents: Document[]
  complete: boolean
}

/** One row: its document, the building in it, and the plot it stands on. */
type Row = { document: Document; key: string; building: Building; plot: Plot | null }

/**
 * The documents lookup finds, newest first. Rows with no document number name no document (14% of them, 2026-11-28:
 * each only "laukiama patvirtinimo"), so they are not asked for.
 */
export async function documentsOf(
  api: Spinta,
  lookup: Lookup,
  signal: AbortSignal,
): Promise<Documents> {
  const filter = `${lookup.filter}&dokumento_reg_nr!=null&${FIELDS}&sort(-dokumento_reg_data)&limit(${ROW_LIMIT})`
  const rows = await api.rows({ model: MODEL, filter }, rowOf, signal)
  const found = grouped(
    rows.filter((r): r is Row => r !== null && lookup.holds(r.building.address)),
  )
  return {
    searched: lookup.searched,
    documents: found.slice(0, DOCUMENT_LIMIT),
    complete: rows.length < ROW_LIMIT && found.length <= DOCUMENT_LIMIT,
  }
}

/** The rows as documents, each building in each once with its plots, newest first and by number within a day. */
function grouped(rows: Row[]): Document[] {
  const documents = new Map<string, { document: Document; buildings: Map<string, Building> }>()
  for (const row of rows) {
    let entry = documents.get(row.document.number)
    if (entry === undefined) {
      entry = { document: row.document, buildings: new Map() }
      documents.set(row.document.number, entry)
    }
    entry.document.project ??= row.document.project
    let building = entry.buildings.get(row.key)
    if (building === undefined) {
      building = row.building
      entry.buildings.set(row.key, building)
      entry.document.buildings.push(building)
    }
    const { plot } = row
    if (
      plot !== null &&
      !building.plots.some((p) => p.cadastral_number === plot.cadastral_number)
    ) {
      building.plots.push(plot)
    }
  }
  return [...documents.values()].map((e) => e.document).toSorted(newestFirst)
}

function newestFirst(a: Document, b: Document): number {
  if (a.date !== b.date) return (b.date ?? '').localeCompare(a.date ?? '')
  return a.number.localeCompare(b.number)
}

/** A row, or null for one naming no document: the API is asked for none, so it is not one to fail on. */
function rowOf(row: unknown): Row | null {
  const fields = fieldsOf(row)
  const number = text(fields.dokumento_reg_nr)
  if (number === null) return null
  const building = buildingOf(fields)
  return {
    document: {
      number,
      date: text(fields.dokumento_reg_data),
      type: text(fields.dokumento_kategorija),
      kind: required(fields.dok_irasas),
      status: text(fields.dok_statusas),
      entry_date: text(fields.iraso_data),
      project: projectOf(fields),
      buildings: [],
    },
    // A building's id is the project's: within a document it tells its buildings apart.
    key: text(fields.statinio_id) ?? `${building.unique_number}|${building.name}`,
    building,
    plot: plotOf(fields),
  }
}

function buildingOf(fields: Record<string, unknown>): Building {
  return {
    unique_number: text(fields.unikalus_numeris),
    name: text(fields.statinio_pavadinimas),
    purpose: text(fields.statinio_paskirtis),
    new_purpose: text(fields.statinio_pakeista_paskirtis),
    category: text(fields.statinio_kategorija),
    works: text(fields.statybos_rusis),
    built: whole(fields.pastatymo_metai),
    address: text(fields.adresas),
    plots: [],
  }
}

function projectOf(fields: Record<string, unknown>): Project | null {
  const name = text(fields.projekto_pavadinimas)
  const project = {
    name: name === null ? null : withoutContacts(name),
    number: text(fields.projekto_reg_nr),
    year: whole(fields.projekto_metai),
  }
  return Object.values(project).every((v) => v === null) ? null : project
}

function plotOf(fields: Record<string, unknown>): Plot | null {
  const plot = {
    cadastral_number: text(fields.kadastro_nr),
    registration: text(fields.ploto_reg_tipas),
    status: text(fields.sklypo_reg_statusas),
  }
  return Object.values(plot).every((v) => v === null) ? null : plot
}

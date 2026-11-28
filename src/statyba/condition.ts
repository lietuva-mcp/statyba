import type { Source } from '#mcp/markdown'
import type { Lookup } from '#statyba/args'
import { amount, fieldsOf, flag, quoted, required, text, whole } from '#statyba/fields'
import type { Spinta } from '#statyba/spinta'

/** The attribution CC BY 4.0 asks of an answer. */
export const CONDITION_SOURCE: Source = {
  from:
    'Statybos sektoriaus vystymo agentūra, Pastatų ir jų elementų rizikos bei nusidėvėjimo duomenų rinkiniai ' +
    '(open data, data.gov.lt/datasets/4143)',
  licence: 'CC BY 4.0',
}

const DATASET = 'pastatu_duomenu_bankas'

const BUILDING_FIELDS =
  'select(objekto_id,nusidevejimo_balas,rizikos_balas,statybos_metai,adresas,iraso_sukurimo_data)'
const WEAR_FIELDS =
  'select(objekto_id,elemento_pavadinimas,tarnavimo_trukme_metais,nusidevejimo_vertinimas,iraso_sukurimo_data)'
const RISK_FIELDS =
  'select(objekto_id,elemento_pavadinimas,kategorijos_pavadinimas,rizikos_balas,ivertinimo_balas,' +
  'didziausias_galimas_balas,ar_kritinis,dokumento_numeris,apziuros_tipas,sukurimo_data)'

/**
 * The buildings a search for an address reads: those whose address merely starts the same (Aukštakalnio g. 8 and
 * 80 to 88) are among them, and are left out here.
 */
const SEARCH_LIMIT = 100

/** The buildings one answer holds: past them it says it is not complete. */
export const BUILDING_LIMIT = 10

/** The element rows one answer reads: some 20 an inspection, a dozen elements' wear (2026-11-28). */
const ELEMENT_LIMIT = 1000

export type Wear = {
  element: string
  service_life_years: number | null
  wear: number | null
  assessed: string | null
}

export type Risk = {
  element: string
  category: string | null
  risk_score: number | null
  score: number | null
  max_score: number | null
  critical: boolean
}

export type Inspection = {
  document: string
  type: string | null
  date: string | null
  risks: Risk[]
}

export type Building = {
  address: string | null
  built: number | null
  wear_score: number | null
  risk_score: number | null
  as_of: string | null
  element_wear: Wear[]
  inspections: Inspection[]
}

export type Condition = {
  searched: string
  buildings: Building[]
  complete: boolean
}

type Assessed = { id: string; building: Building }

/**
 * The assessed buildings at the address, each with its elements' wear and its inspections' risks: three requests,
 * the elements asked for only where a building was found.
 */
export async function conditionOf(
  api: Spinta,
  lookup: Lookup,
  signal: AbortSignal,
): Promise<Condition> {
  const searched = await api.rows(
    {
      model: `${DATASET}/PastatoRizikaNusidevejimas`,
      filter: `${lookup.filter}&${BUILDING_FIELDS}&limit(${SEARCH_LIMIT})`,
    },
    assessedOf,
    signal,
  )
  const found = searched.filter((a) => lookup.holds(a.building.address))
  const kept = found.slice(0, BUILDING_LIMIT)
  const answer = {
    searched: lookup.searched,
    buildings: kept.map((a) => a.building),
    complete: searched.length < SEARCH_LIMIT && found.length <= BUILDING_LIMIT,
  }
  if (kept.length === 0) return answer
  const ids = `(${kept.map((a) => `objekto_id=${quoted(a.id)}`).join('|')})`
  const wear = await api.rows(
    {
      model: `${DATASET}/PastatoElementoNusidevejimas`,
      filter: `${ids}&${WEAR_FIELDS}&limit(${ELEMENT_LIMIT})`,
    },
    wearOf,
    signal,
  )
  const risks = await api.rows(
    {
      model: `${DATASET}/PastatoElementoRizika`,
      filter: `${ids}&${RISK_FIELDS}&limit(${ELEMENT_LIMIT})`,
    },
    riskOf,
    signal,
  )
  for (const { id, building } of kept) {
    building.element_wear = wear.filter((w) => w.id === id).map((w) => w.wear)
    building.inspections = inspectionsOf(risks.filter((r) => r.id === id))
  }
  answer.complete &&= wear.length < ELEMENT_LIMIT && risks.length < ELEMENT_LIMIT
  return answer
}

/** A building's risk rows as its inspections, newest first, each with its rows in the data bank's order. */
function inspectionsOf(rows: { inspection: Inspection; risk: Risk }[]): Inspection[] {
  const inspections = new Map<string, Inspection>()
  for (const { inspection, risk } of rows) {
    const known = inspections.get(inspection.document) ?? inspection
    inspections.set(known.document, known)
    known.risks.push(risk)
  }
  return [...inspections.values()].toSorted((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))
}

/** A timestamp's day: the data bank's records are dated to the second, which tells nobody anything more. */
function day(value: unknown): string | null {
  return text(value)?.slice(0, 10) ?? null
}

function assessedOf(row: unknown): Assessed {
  const fields = fieldsOf(row)
  return {
    id: required(fields.objekto_id),
    building: {
      address: text(fields.adresas),
      built: whole(fields.statybos_metai),
      wear_score: amount(fields.nusidevejimo_balas),
      risk_score: amount(fields.rizikos_balas),
      as_of: day(fields.iraso_sukurimo_data),
      element_wear: [],
      inspections: [],
    },
  }
}

function wearOf(row: unknown): { id: string; wear: Wear } {
  const fields = fieldsOf(row)
  return {
    id: required(fields.objekto_id),
    wear: {
      element: required(fields.elemento_pavadinimas),
      service_life_years: whole(fields.tarnavimo_trukme_metais),
      wear: amount(fields.nusidevejimo_vertinimas),
      assessed: day(fields.iraso_sukurimo_data),
    },
  }
}

function riskOf(row: unknown): { id: string; inspection: Inspection; risk: Risk } {
  const fields = fieldsOf(row)
  return {
    id: required(fields.objekto_id),
    inspection: {
      document: required(fields.dokumento_numeris),
      type: text(fields.apziuros_tipas),
      date: day(fields.sukurimo_data),
      risks: [],
    },
    risk: {
      element: required(fields.elemento_pavadinimas),
      category: text(fields.kategorijos_pavadinimas),
      risk_score: amount(fields.rizikos_balas),
      score: amount(fields.ivertinimo_balas),
      max_score: amount(fields.didziausias_galimas_balas),
      critical: flag(fields.ar_kritinis),
    },
  }
}

import type { Source } from '#mcp/markdown'
import type { Lookup } from '#statyba/args'
import { amount, fieldsOf, flag, joined, required, text } from '#statyba/fields'
import type { Spinta } from '#statyba/spinta'

/** The attribution CC BY 4.0 asks of an answer. */
export const CERTIFICATES_SOURCE: Source = {
  from:
    'Statybos sektoriaus vystymo agentūra, Duomenys apie pastatų energinio naudingumo sertifikatus (open data, ' +
    'data.gov.lt/datasets/2366)',
  licence: 'CC BY 4.0',
}

const MODEL = 'pen_sertifikatai/Sertifikatas'

/**
 * The purpose is a reference to the purposes' model, its code and group asked through it, in the same query. Left
 * out: the certifying expert's attestation number (atestatas), a natural person's; the energy use (sanaudos), 0 on
 * every certificate sampled; and the funding flag and coordinates, empty on every one (2026-11-28).
 */
const FIELDS =
  'select(nr,paskirtis.paskirtis,paskirtis.grupe,pozymis,adresas,klase,plotas,sildymas,saltiniai,co2,isdavimas,' +
  'galiojimas,pastaba)'

/** The certificates one answer holds, newest first: a block of flats can have one for many a flat (Ateities tak. 3: 16). */
export const CERTIFICATE_LIMIT = 100

export type Certificate = {
  number: string
  class: string | null
  purpose: string | null
  purpose_group: string | null
  address: string | null
  typical_flat: boolean
  heated_area_m2: number | null
  heating_energy: number | null
  co2: number | null
  heat_sources: string | null
  issued: string | null
  valid_until: string | null
  note: string | null
}

export type Certificates = {
  searched: string
  certificates: Certificate[]
  complete: boolean
}

export async function certificatesOf(
  api: Spinta,
  lookup: Lookup,
  signal: AbortSignal,
): Promise<Certificates> {
  const filter = `${lookup.filter}&${FIELDS}&sort(-isdavimas)&limit(${CERTIFICATE_LIMIT})`
  const rows = await api.rows({ model: MODEL, filter }, certificateOf, signal)
  return {
    searched: lookup.searched,
    certificates: rows.filter((c) => lookup.holds(c.address)),
    complete: rows.length < CERTIFICATE_LIMIT,
  }
}

/**
 * A certificate. One the open data marks a typical flat's (tipinio buto sertifikatas) carries no energy figures: 0
 * for heating and CO2, and no heat source, on every one sampled (1 404 of 3 000, 2026-11-28), so they are null.
 */
function certificateOf(row: unknown): Certificate {
  const fields = fieldsOf(row)
  const purpose = joined(fields.paskirtis)
  const typical = flag(fields.pozymis)
  return {
    number: required(fields.nr),
    class: text(fields.klase),
    purpose: text(purpose?.paskirtis),
    purpose_group: text(purpose?.grupe),
    address: text(fields.adresas),
    typical_flat: typical,
    heated_area_m2: amount(fields.plotas),
    heating_energy: typical ? null : amount(fields.sildymas),
    co2: typical ? null : amount(fields.co2),
    heat_sources: text(fields.saltiniai),
    issued: text(fields.isdavimas),
    valid_until: text(fields.galiojimas),
    note: text(fields.pastaba),
  }
}

import { answer, heading, sourceLine, table } from '#mcp/markdown'
import { CERTIFICATES_SOURCE, type Certificates } from '#statyba/certificates'
import { howMany, noneFound, yesNo } from '#statyba/found'

const COLUMNS = [
  'Number',
  'Class',
  'Purpose',
  'Purpose group',
  'Address',
  'Typical flat',
  'Heated area (m²)',
  'Heating energy',
  'CO2',
  'Heat sources',
  'Issued',
  'Valid until',
  'Note',
]

/** The certificates as Markdown: one table, newest first, and the source last; or the one sentence saying none. */
export function certificatesMarkdown(found: Certificates, read: Date): string {
  const { searched, certificates, complete } = found
  if (certificates.length === 0) {
    return noneFound(`energy performance certificates for ${searched}`, complete)
  }
  const rows = certificates.map((c) => [
    c.number,
    c.class,
    c.purpose,
    c.purpose_group,
    c.address,
    yesNo(c.typical_flat),
    c.heated_area_m2,
    c.heating_energy,
    c.co2,
    c.heat_sources,
    c.issued,
    c.valid_until,
    c.note,
  ])
  return answer([
    heading(
      `Energy performance certificates: ${searched}, ${howMany(certificates.length, complete)}`,
    ),
    table(COLUMNS, rows),
    sourceLine(CERTIFICATES_SOURCE, read),
  ])
}

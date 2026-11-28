import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { savedRows } from '#test/fake-api'
import { tableAfter } from '#test/markdown'
import { closeWorlds, quick, READ_ON } from '#test/world'

afterEach(closeWorlds)

const SERTIFIKATAS = 'pen_sertifikatai/Sertifikatas'

/** The certificates an answer lists, in its order. */
function certificatesOf(text: string): Record<string, string>[] {
  return tableAfter(text, '## ')
}

/** Rotušės a. 1 in Kaunas: a shop's certificate, two flats' typical ones, and an older one of an office. */
const ROTUSES_1 = `## Energy performance certificates: Rotušės a. 1, Kaunas, 4 found

| Number | Class | Purpose | Purpose group | Address | Typical flat | Heated area (m²) | Heating energy | CO2 | Heat sources | Issued | Valid until | Note |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| PR-0309-03790 | G | PR | VIES | Rotušės a. 1, Kaunas, Kauno m. sav. | no | 16.36 | 511.7 | 457.42 | Šil.šaltinis_1: Šildymas elektra | 2022-06-03 | 2032-06-03 | — |
| KG-0500-07619 | G | KG | GYV | Rotušės a. 1-3, Kauno m., Kauno m. sav. | yes | 70.84 | — | — | — | 2021-04-06 | 2031-04-06 | — |
| AD-0034-00356 | E | AD | VIES | Rotušės a. 1, Kauno m., Kauno m. sav. | no | 37.36 | 395.72 | 121.9 | Šil.šaltinis_1: Šilumos tinklai + centrinis šilumos punktas | 2015-04-17 | 2025-04-17 | — |
| KG-0235-1203 | G | KG | GYV | Rotušės a. 1 - 7, Kaunas, Kauno m. sav. | yes | 97.1 | — | — | — | 2013-11-07 | 2023-11-07 | — |

_Source: Statybos sektoriaus vystymo agentūra, Duomenys apie pastatų energinio naudingumo sertifikatus (open data, data.gov.lt/datasets/2366), CC BY 4.0, read ${READ_ON}._`

test("a building's certificates at its address, newest first: its own, and its flats'", async () => {
  const { client, api } = await quick()
  const answer = await client.call('statyba_energy_certificates', {
    address: 'Rotušės a. 1',
    place: 'Kaunas',
  })
  assert.equal(answer.isError, false, answer.text)
  // Rotušės a. 10, 11, 12, 15, 17, 18 and 19 hold "Rotušės a. 1" too, and are other buildings.
  assert.equal(answer.text, ROTUSES_1)
  assert.equal(api.seen.length, 1)
  const [query = ''] = api.seen
  assert.match(
    query,
    /^pen_sertifikatai\/Sertifikatas\?adresas\.contains\("Rotušės a\. 1"\)&adresas\.contains\("Kaun"\)&select\(/,
  )
  assert.match(query, /paskirtis\.paskirtis,paskirtis\.grupe/)
  assert.match(query, /&sort\(-isdavimas\)&limit\(100\)$/)
})

test("a flat's certificate by its address, however the hyphen before its number is written", async () => {
  const { client, api } = await quick()
  for (const [address, number] of [
    ['Ateities tak. 3-44', 'KG-0483-09439'],
    ['Ateities tak. 3 - 19', 'KG-0497-0200'],
  ]) {
    const answer = await client.call('statyba_energy_certificates', { address, place: 'Tauragė' })
    assert.equal(answer.isError, false, answer.text)
    assert.deepEqual(
      certificatesOf(answer.text).map((c) => c.Number),
      [number],
    )
  }
  // The API is asked for the building: it writes a flat's hyphen both ways.
  assert.equal(api.asked('adresas.contains("Ateities tak. 3")&adresas.contains("Taura")'), 2)
})

test('a typical flat certificate carries no energy figures: they are null, not zero', async () => {
  const { client } = await quick()
  const answer = await client.call('statyba_energy_certificates', {
    certificate_number: 'kg-0483-09439',
  })
  assert.equal(answer.isError, false, answer.text)
  assert.match(
    answer.text,
    /^## Energy performance certificates: certificate number KG-0483-09439, 1 found\n/,
  )
  const [certificate] = certificatesOf(answer.text)
  assert.equal(certificate?.['Typical flat'], 'yes')
  assert.equal(certificate?.['Heating energy'], '—')
  assert.equal(certificate?.CO2, '—')
  assert.equal(certificate?.['Heat sources'], '—')
  assert.equal(certificate?.['Heated area (m²)'], '36.57')
})

test('an address or number with no certificate is one sentence saying so, not an error', async () => {
  const { client } = await quick()
  for (const [args, searched] of [
    [{ address: 'Voveraičių g. 3', place: 'Alytus' }, 'Voveraičių g. 3, Alytus'],
    [{ certificate_number: 'KG-0000-00000' }, 'certificate number KG-0000-00000'],
  ] as const) {
    const answer = await client.call('statyba_energy_certificates', args)
    assert.equal(answer.isError, false, answer.text)
    assert.equal(answer.text, `No energy performance certificates for ${searched}.`)
  }
})

test('past the certificates one answer reads, the newest are answered and said not to be all', async () => {
  const { client, api } = await quick()
  const [row] = savedRows(SERTIFIKATAS, 'address-ateities-tak-3-taura')
  api.rows.set(
    SERTIFIKATAS,
    Array.from({ length: 100 }, (_, i) => ({ ...row, nr: `KG-0493-${21_000 + i}` })),
  )
  const answer = await client.call('statyba_energy_certificates', {
    address: 'Ateities tak. 3',
    place: 'Tauragė',
  })
  assert.equal(answer.isError, false, answer.text)
  assert.match(
    answer.text,
    /^## Energy performance certificates: [^\n]*, 100 answered; there are more\n/,
  )
  assert.equal(certificatesOf(answer.text).length, 100)
})

test('bad arguments are refused before the API is asked', async () => {
  const { client, api } = await quick()
  for (const args of [
    {},
    { certificate_number: 'PR 0309' },
    { certificate_number: 'PR-0309-03790', address: 'Rotušės a. 1', place: 'Kaunas' },
    { unique_number: '1192-5002-0018' },
    { address: 'Rotušės a. 1' },
    { address: 7, place: 'Kaunas' },
  ]) {
    const answer = await client.call('statyba_energy_certificates', args)
    assert.equal(answer.isError, true, `${JSON.stringify(args)} answered ${answer.text}`)
  }
  assert.equal(api.seen.length, 0)
})

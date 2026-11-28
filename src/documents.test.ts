import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { savedRows } from '#test/fake-api'
import { sourceIn, tableAfter } from '#test/markdown'
import { closeWorlds, quick, READ_ON } from '#test/world'

afterEach(closeWorlds)

const STATINYS = 'infostatyba/Statinys'

/** Voveraičių g. 3, Alytus: a house rebuilt under a permit, then declared finished. */
const HOUSE = { unique_number: '1192-5002-0018' }

/** The documents an answer lists, in its order. */
function documentsOf(text: string): Record<string, string>[] {
  return tableAfter(text, '### Documents')
}

/** The buildings an answer lists, each with the document it is in. */
function buildingsOf(text: string): Record<string, string>[] {
  return tableAfter(text, '### Buildings')
}

/** A garage, a pool and a sauna declared finished on one plot in Varėna. */
const DECLARATION = `## Construction documents: document number ARCCR-100-220427-07240, 1 found

### Documents

| Number | Date | Type | Kind | Status | Entry date | Project | Project number | Project year |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| ARCCR-100-220427-07240 | 2022-04-27 | Deklaracija apie statybos užbaigimą / paskirties keitimą (tik registruojama) | aktas | Galiojantis | — | — | — | — |

### Buildings

| Document | Unique number | Name | Purpose | New purpose | Category | Works | Built | Address | Plots |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| ARCCR-100-220427-07240 | 4400-2840-5954 | Garažas | Garažas (esantis namų valdoje) | — | Nesudėtingasis | Naujo statinio statyba | — | Varėna, Šilo g. 39 | 3875/0003:166 (Registruotas) |
| ARCCR-100-220427-07240 | 4400-5478-8154 | Baseinas | Kiti pastatai, skirti pagalbinio ūkio reikmėms | — | Nesudėtingasis | Naujo statinio statyba | — | Varėna, Šilo g. 39 | 3875/0003:166 (Registruotas) |
| ARCCR-100-220427-07240 | 4400-2840-5954 | Pirtis | Pirtis (sauna) | — | Nesudėtingasis | Naujo statinio statyba | — | Varėna, Šilo g. 39 | 3875/0003:166 (Registruotas) |

_Source: Statybos sektoriaus vystymo agentūra, Statiniai ir su jais susiję dokumentai Lietuvos Respublikos statybos leidimų ir statybos valstybinės priežiūros informacinėje sistemoje „Infostatyba“ (open data, data.gov.lt/datasets/1000), CC BY 4.0, read ${READ_ON}._`

test("a building's documents by its unique number, newest first, each with what it covers", async () => {
  const { client, api } = await quick()
  const answer = await client.call('statyba_documents', HOUSE)
  assert.equal(answer.isError, false, answer.text)
  assert.match(answer.text, /^## Construction documents: unique number 1192-5002-0018, 7 found\n/)
  assert.match(
    sourceIn(answer.text),
    /data\.gov\.lt\/datasets\/1000\), CC BY 4\.0, read 2026-11-28\._$/,
  )
  const documents = documentsOf(answer.text)
  // The rows the open data holds with no document number name no document: they are not answered.
  assert.deepEqual(
    documents.map((d) => d.Number),
    [
      'ACCR-20-190617-01747',
      'CCR-20-190617-00519',
      'CCR-20-190611-00498',
      'LRS-11-180627-00009',
      'SRA-100-180625-16469',
      'SRA-100-180615-15512',
      'LN-I190606155626413',
    ],
  )
  assert.deepEqual(documents[3], {
    Number: 'LRS-11-180627-00009',
    Date: '2018-06-27',
    Type: 'Leidimas rekonstruoti statinį (- ius)',
    Kind: 'aktas',
    Status: 'Galiojantis',
    'Entry date': '—',
    Project: 'Vienbučio gyvenamojo namo, Voveraičių g. 3, Alytaus m., rekonstravimo projektas',
    'Project number': '05/2018',
    'Project year': '2018',
  })
  assert.deepEqual(
    buildingsOf(answer.text).filter((b) => b.Document === 'LRS-11-180627-00009'),
    [
      {
        Document: 'LRS-11-180627-00009',
        'Unique number': '1192-5002-0018',
        Name: 'Gyvenamasis namas',
        Purpose: 'Gyvenamoji (vieno buto pastatai)',
        'New purpose': '—',
        Category: 'Neypatingasis',
        Works: 'Statinio rekonstravimas',
        Built: '1925',
        Address: 'Alytus, Voveraičių g. 3',
        Plots: '1101/0003:210 (Registruotas)',
      },
    ],
  )
  assert.equal(documents[2]?.['Entry date'], '2019-06-12')
  assert.equal(documents[6]?.Date, '—')
  assert.equal(api.seen.length, 1)
  const [query = ''] = api.seen
  assert.match(
    query,
    /^infostatyba\/Statinys\?unikalus_numeris="1192-5002-0018"&dokumento_reg_nr!=null&/,
  )
  assert.match(query, /&sort\(-dokumento_reg_data\)&limit\(1000\)$/)
})

test('a unique number written with spaces or none is the same number', async () => {
  const { client, api } = await quick()
  for (const unique_number of ['1192 5002 0018', '119250020018', ' 1192-5002-0018 ']) {
    const answer = await client.call('statyba_documents', { unique_number })
    assert.equal(answer.isError, false, answer.text)
    assert.match(answer.text, /^## Construction documents: unique number 1192-5002-0018, /)
  }
  assert.equal(api.asked('unikalus_numeris="1192-5002-0018"'), 3)
})

test("a plot's documents by its cadastral number, asked as Infostatyba writes it three ways", async () => {
  const { client, api } = await quick()
  const answer = await client.call('statyba_documents', { cadastral_number: '3875/0003:0166' })
  assert.equal(answer.isError, false, answer.text)
  assert.match(
    answer.text,
    /^## Construction documents: cadastral number 3875\/0003:166, 3 found\n/,
  )
  const buildings = buildingsOf(answer.text)
  assert.deepEqual(
    documentsOf(answer.text).map((d) => [
      d.Number,
      buildings.filter((b) => b.Document === d.Number).map((b) => b.Name),
    ]),
    [
      ['ARCCR-20-230508-05569', ['Baseinas', 'Garažas']],
      ['ARCCR-100-220427-07240', ['Garažas', 'Baseinas', 'Pirtis']],
      ['RCCR-100-220427-07181', ['Pirtis', 'Garažas', 'Baseinas']],
    ],
  )
  assert.match(
    api.seen[0] ?? '',
    /^infostatyba\/Statinys\?\(kadastro_nr="3875\/0003:166"\|kadastro_nr="3875\/0003:0166"\|kadastro_nr="3875\/0003:166_"\)&/,
  )
  // The proxy in front of the API refuses an escaped slash: it is sent as it is.
  assert.match(api.raw[0] ?? '', /kadastro_nr=%223875\/0003%3A166%22/)
})

test('a document by its number, in any case, with every building it covers', async () => {
  const { client, api } = await quick()
  const answer = await client.call('statyba_documents', {
    document_number: 'arccr-100-220427-07240',
  })
  assert.equal(answer.isError, false, answer.text)
  assert.equal(answer.text, DECLARATION)
  assert.match(api.seen[0] ?? '', /\?dokumento_reg_nr="ARCCR-100-220427-07240"&/)
})

test('documents at an address, its house number not the start of another', async () => {
  const { client, api } = await quick()
  const rows = savedRows(STATINYS, 'address-silo-g-39-vare')
  // Another house on the street, which a search for the words "Šilo g. 39" finds too.
  api.rows.set(STATINYS, [
    ...rows,
    { ...rows[0], dokumento_reg_nr: 'ARCCR-1-230101-00001', adresas: 'Varėna, Šilo g. 39A' },
  ])
  const answer = await client.call('statyba_documents', { address: 'šilo g. 39', place: 'Varėna' })
  assert.equal(answer.isError, false, answer.text)
  assert.match(answer.text, /^## Construction documents: Šilo g\. 39, Varėna, 3 found\n/)
  assert.deepEqual(
    documentsOf(answer.text).map((d) => d.Number),
    ['ARCCR-20-230508-05569', 'ARCCR-100-220427-07240', 'RCCR-100-220427-07181'],
  )
  assert.match(
    api.seen[0] ?? '',
    /\?adresas\.contains\("Šilo g\. 39"\)&adresas\.contains\("Varė"\)&dokumento_reg_nr!=null&/,
  )
})

test('a key Infostatyba holds no documents for is one sentence saying so, not an error', async () => {
  const { client } = await quick()
  const answer = await client.call('statyba_documents', { unique_number: '1111-2222-3333' })
  assert.equal(answer.isError, false, answer.text)
  assert.equal(answer.text, 'No construction documents for unique number 1111-2222-3333.')
})

test('past the rows one answer reads, the newest documents are answered and said not to be all', async () => {
  const { client, api } = await quick()
  const [row] = savedRows(STATINYS, 'unique-1192-5002-0018').filter((r) => r.dokumento_reg_nr)
  api.rows.set(
    STATINYS,
    Array.from({ length: 1000 }, (_, i) => ({
      ...row,
      dokumento_reg_nr: `LRS-11-180627-${String(i).padStart(5, '0')}`,
    })),
  )
  const answer = await client.call('statyba_documents', HOUSE)
  assert.equal(answer.isError, false, answer.text)
  assert.match(
    answer.text,
    /^## Construction documents: unique number 1192-5002-0018, 50 answered; there are more\n/,
  )
  assert.equal(documentsOf(answer.text).length, 50)
})

test('bad arguments are refused before the API is asked', async () => {
  const { client, api } = await quick()
  for (const args of [
    {},
    { unique_number: '1192-5002-0018', cadastral_number: '1101/0003:210' },
    { unique_number: '1192-5002' },
    { unique_number: 119250020018 },
    { unique_number: '0000-0000-0000' },
    { cadastral_number: '1101-0003-210' },
    { document_number: 'LRS 11 "x' },
    { address: 'Šilo g. 39' },
    { place: 'Varėna' },
    { address: 'Šilo g. 39, Varėna', place: 'Varėna' },
    { address: 'Šilo g. 39', place: 'r. sav.' },
    { address: 'x'.repeat(101), place: 'Varėna' },
    { unique_number: '1192-5002-0018', place: 'Varėna' },
  ]) {
    const answer = await client.call('statyba_documents', args)
    assert.equal(answer.isError, true, `${JSON.stringify(args)} answered ${answer.text}`)
  }
  assert.equal(api.seen.length, 0)
})

test('a row without the kind of record every row has is the API changed, not a gap', async () => {
  const { client, api } = await quick()
  const [row] = savedRows(STATINYS, 'unique-1192-5002-0018').filter((r) => r.dokumento_reg_nr)
  for (const changed of [
    { ...row, dok_irasas: null },
    { ...row, dokumento_reg_data: 20180627 },
  ]) {
    api.rows.set(STATINYS, [changed])
    const answer = await client.call('statyba_documents', HOUSE)
    assert.equal(answer.isError, true, answer.text)
    assert.match(answer.text, /not its rows/)
  }
})

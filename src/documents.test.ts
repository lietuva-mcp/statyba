import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { savedRows } from '#test/fake-api'
import { closeWorlds, quick } from '#test/world'

afterEach(closeWorlds)

const STATINYS = 'infostatyba/Statinys'

/** Voveraičių g. 3, Alytus: a house rebuilt under a permit, then declared finished. */
const HOUSE = { unique_number: '1192-5002-0018' }

type Building = Record<string, unknown> & { plots: Record<string, unknown>[] }
type Document = Record<string, unknown> & { buildings: Building[] }

function documentsOf(json: Record<string, unknown>): Document[] {
  return json.documents as Document[]
}

test("a building's documents by its unique number, newest first, each with what it covers", async () => {
  const { client, api } = await quick()
  const answer = await client.call('statyba_documents', HOUSE)
  assert.equal(answer.isError, false, answer.text)
  assert.deepEqual(answer.json.query, HOUSE)
  assert.equal(answer.json.complete, true)
  assert.match(String(answer.json.source), /data\.gov\.lt\/datasets\/1000, CC BY 4\.0/)
  const documents = documentsOf(answer.json)
  // The rows the open data holds with no document number name no document: they are not answered.
  assert.deepEqual(
    documents.map((d) => d.number),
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
    number: 'LRS-11-180627-00009',
    date: '2018-06-27',
    type: 'Leidimas rekonstruoti statinį (- ius)',
    kind: 'aktas',
    status: 'Galiojantis',
    entry_date: null,
    project: {
      name: 'Vienbučio gyvenamojo namo, Voveraičių g. 3, Alytaus m., rekonstravimo projektas',
      number: '05/2018',
      year: 2018,
    },
    buildings: [
      {
        unique_number: '1192-5002-0018',
        name: 'Gyvenamasis namas',
        purpose: 'Gyvenamoji (vieno buto pastatai)',
        new_purpose: null,
        category: 'Neypatingasis',
        works: 'Statinio rekonstravimas',
        built: 1925,
        address: 'Alytus, Voveraičių g. 3',
        plots: [{ cadastral_number: '1101/0003:210', registration: 'Registruotas', status: null }],
      },
    ],
  })
  assert.equal(documents[2]?.entry_date, '2019-06-12')
  assert.equal(documents[6]?.date, null)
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
    assert.deepEqual(answer.json.query, HOUSE)
  }
  assert.equal(api.asked('unikalus_numeris="1192-5002-0018"'), 3)
})

test("a plot's documents by its cadastral number, asked as Infostatyba writes it three ways", async () => {
  const { client, api } = await quick()
  const answer = await client.call('statyba_documents', { cadastral_number: '3875/0003:0166' })
  assert.equal(answer.isError, false, answer.text)
  assert.deepEqual(answer.json.query, { cadastral_number: '3875/0003:166' })
  const documents = documentsOf(answer.json)
  assert.deepEqual(
    documents.map((d) => [d.number, d.buildings.map((b) => b.name)]),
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
  const [document] = documentsOf(answer.json)
  assert.equal(document?.number, 'ARCCR-100-220427-07240')
  assert.equal(
    document?.type,
    'Deklaracija apie statybos užbaigimą / paskirties keitimą (tik registruojama)',
  )
  assert.deepEqual(
    document?.buildings.map((b) => [b.unique_number, b.name, b.purpose]),
    [
      ['4400-2840-5954', 'Garažas', 'Garažas (esantis namų valdoje)'],
      ['4400-5478-8154', 'Baseinas', 'Kiti pastatai, skirti pagalbinio ūkio reikmėms'],
      ['4400-2840-5954', 'Pirtis', 'Pirtis (sauna)'],
    ],
  )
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
  assert.deepEqual(answer.json.query, { address: 'Šilo g. 39', place: 'Varėna' })
  assert.deepEqual(
    documentsOf(answer.json).map((d) => d.number),
    ['ARCCR-20-230508-05569', 'ARCCR-100-220427-07240', 'RCCR-100-220427-07181'],
  )
  assert.match(
    api.seen[0] ?? '',
    /\?adresas\.contains\("Šilo g\. 39"\)&adresas\.contains\("Varė"\)&dokumento_reg_nr!=null&/,
  )
})

test('a key Infostatyba holds no documents for is an empty list, not an error', async () => {
  const { client } = await quick()
  const answer = await client.call('statyba_documents', { unique_number: '1111-2222-3333' })
  assert.equal(answer.isError, false, answer.text)
  assert.deepEqual(answer.json.documents, [])
  assert.equal(answer.json.complete, true)
})

test('past the rows one answer reads, the newest documents are answered and complete is false', async () => {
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
  assert.equal(answer.json.complete, false)
  assert.equal(documentsOf(answer.json).length, 50)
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

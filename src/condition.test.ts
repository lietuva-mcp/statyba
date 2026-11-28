import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { closeWorlds, quick } from '#test/world'

afterEach(closeWorlds)

type Inspection = Record<string, unknown> & { risks: Record<string, unknown>[] }
type Building = Record<string, unknown> & {
  element_wear: Record<string, unknown>[]
  inspections: Inspection[]
}

function buildingsOf(json: Record<string, unknown>): Building[] {
  return json.buildings as Building[]
}

test("a building's risk scores at its address, by inspection, newest first", async () => {
  const { client, api } = await quick()
  const answer = await client.call('statyba_building_condition', {
    address: 'Aukštakalnio g. 8',
    place: 'Utena',
  })
  assert.equal(answer.isError, false, answer.text)
  assert.deepEqual(answer.json.query, { address: 'Aukštakalnio g. 8', place: 'Utena' })
  assert.equal(answer.json.complete, true)
  assert.match(String(answer.json.source), /data\.gov\.lt\/datasets\/4143, CC BY 4\.0/)
  // Aukštakalnio g. 80 to 88 hold "Aukštakalnio g. 8" too, and are other buildings.
  const buildings = buildingsOf(answer.json)
  assert.equal(buildings.length, 1)
  const [building] = buildings
  assert.deepEqual(
    { ...building, inspections: building?.inspections.map((i) => [i.document, i.risks.length]) },
    {
      address: 'Utenos rajono sav., Utena, Aukštakalnio g. 8, LT-28177',
      built: 1992,
      wear_score: null,
      risk_score: 8.9,
      as_of: '2025-10-31',
      element_wear: [],
      inspections: [
        ['NSA-2026-0009921-01', 19],
        ['KAA-2026-0003037-01', 19],
      ],
    },
  )
  const [latest] = building?.inspections ?? []
  assert.equal(latest?.type, 'Observation')
  assert.equal(latest?.date, '2026-09-16')
  assert.deepEqual(latest?.risks[0], {
    element: 'Išorinės sienos',
    category: 'Mechaninis atsparumas ir pastovumas',
    risk_score: 5,
    score: 1,
    max_score: 10,
    critical: false,
  })
  assert.equal(api.seen.length, 3)
  assert.match(
    api.seen[0] ?? '',
    /^pastatu_duomenu_bankas\/PastatoRizikaNusidevejimas\?adresas\.contains\("Aukštakalnio g\. 8"\)&adresas\.contains\("Uten"\)&/,
  )
  for (const query of api.seen.slice(1)) {
    assert.match(query, /\?\(objekto_id="41f1033aaa1492d"\)&/)
  }
})

test("a building's element wear: each element's service life and wear", async () => {
  const { client } = await quick()
  const answer = await client.call('statyba_building_condition', {
    address: 'Leipalingio g. 6A',
    place: 'Kaunas',
  })
  assert.equal(answer.isError, false, answer.text)
  const [building] = buildingsOf(answer.json)
  assert.equal(building?.wear_score, 81)
  assert.equal(building?.risk_score, null)
  assert.deepEqual(building?.inspections, [])
  assert.equal(building?.element_wear.length, 12)
  assert.deepEqual(building?.element_wear[0], {
    element: 'Išorinės sienos',
    service_life_years: 50,
    wear: 4,
    assessed: '2026-06-30',
  })
})

test('an address with no assessed building is an empty list, and its elements are not asked for', async () => {
  const { client, api } = await quick()
  const answer = await client.call('statyba_building_condition', {
    address: 'Voveraičių g. 3',
    place: 'Alytus',
  })
  assert.equal(answer.isError, false, answer.text)
  assert.deepEqual(answer.json.buildings, [])
  assert.equal(api.seen.length, 1)
})

test('bad arguments are refused before the API is asked', async () => {
  const { client, api } = await quick()
  for (const args of [
    {},
    { address: 'Aukštakalnio g. 8' },
    { unique_number: '1192-5002-0018' },
    { address: 'Aukštakalnio g. 8', place: '' },
  ]) {
    const answer = await client.call('statyba_building_condition', args)
    assert.equal(answer.isError, true, `${JSON.stringify(args)} answered ${answer.text}`)
  }
  assert.equal(api.seen.length, 0)
})

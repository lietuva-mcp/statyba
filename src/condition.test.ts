import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { groupsIn, labelsIn, sourceIn, tableAfter } from '#test/markdown'
import { closeWorlds, quick } from '#test/world'

afterEach(closeWorlds)

/** The `####` headings an answer holds, in order: each building's element wear and inspections. */
function partsIn(text: string): string[] {
  return text
    .split('\n')
    .filter((line) => line.startsWith('#### '))
    .map((line) => line.slice(5))
}

/** The label lines under a `####` heading, by label. */
function labelsUnder(text: string, heading: string): Map<string, string> {
  return labelsIn(text.replace(`#### ${heading}`, `### ${heading}`), heading)
}

test("a building's risk scores at its address, by inspection, newest first", async () => {
  const { client, api } = await quick()
  const answer = await client.call('statyba_building_condition', {
    address: 'Aukštakalnio g. 8',
    place: 'Utena',
  })
  assert.equal(answer.isError, false, answer.text)
  assert.match(answer.text, /^## Building condition: Aukštakalnio g\. 8, Utena, 1 found\n/)
  assert.match(
    sourceIn(answer.text),
    /data\.gov\.lt\/datasets\/4143\), CC BY 4\.0, read 2026-11-28\._$/,
  )
  // Aukštakalnio g. 80 to 88 hold "Aukštakalnio g. 8" too, and are other buildings.
  const address = 'Utenos rajono sav., Utena, Aukštakalnio g. 8, LT-28177'
  assert.deepEqual(groupsIn(answer.text), [address])
  assert.deepEqual(
    labelsIn(answer.text, address),
    new Map([
      ['Built', '1992'],
      ['Wear score', '—'],
      ['Risk score', '8.9'],
      ['Recorded', '2025-10-31'],
    ]),
  )
  // No element wear assessed: no table of it.
  assert.deepEqual(partsIn(answer.text), [
    'Inspection NSA-2026-0009921-01',
    'Inspection KAA-2026-0003037-01',
  ])
  assert.equal(tableAfter(answer.text, '#### Inspection NSA-2026-0009921-01').length, 19)
  assert.equal(tableAfter(answer.text, '#### Inspection KAA-2026-0003037-01').length, 19)
  const latest = labelsUnder(answer.text, 'Inspection NSA-2026-0009921-01')
  assert.equal(latest.get('Type'), 'Observation')
  assert.equal(latest.get('Date'), '2026-09-16')
  assert.deepEqual(tableAfter(answer.text, '#### Inspection NSA-2026-0009921-01')[0], {
    Element: 'Išorinės sienos',
    Category: 'Mechaninis atsparumas ir pastovumas',
    'Risk score': '5',
    Score: '1',
    'Max score': '10',
    Critical: 'no',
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
  const [building = ''] = groupsIn(answer.text)
  const scores = labelsIn(answer.text, building)
  assert.equal(scores.get('Wear score'), '81')
  assert.equal(scores.get('Risk score'), '—')
  // No inspections: no table of them.
  assert.deepEqual(partsIn(answer.text), ['Element wear'])
  const wear = tableAfter(answer.text, '#### Element wear')
  assert.equal(wear.length, 12)
  assert.deepEqual(wear[0], {
    Element: 'Išorinės sienos',
    'Service life (years)': '50',
    Wear: '4',
    Assessed: '2026-06-30',
  })
})

test('an address with no assessed building is one sentence, and its elements are not asked for', async () => {
  const { client, api } = await quick()
  const answer = await client.call('statyba_building_condition', {
    address: 'Voveraičių g. 3',
    place: 'Alytus',
  })
  assert.equal(answer.isError, false, answer.text)
  assert.equal(answer.text, 'No assessed building at Voveraičių g. 3, Alytus.')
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

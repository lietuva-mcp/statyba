import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { savedRows } from '#test/fake-api'
import { assertNotJson, namesIn, tableAfter } from '#test/markdown'
import { closeWorlds, quick } from '#test/world'

afterEach(closeWorlds)

/** Fields that would hold a natural person: an expert, an owner, a builder, a name or a personal code. */
const PERSONAL =
  /atestat|gavej|vard|pavard|asmens|statytoj|savinink|ekspert|expert|owner|builder|person/i

const CALLS: [string, Record<string, unknown>][] = [
  ['statyba_documents', { unique_number: '1192-5002-0018' }],
  ['statyba_documents', { cadastral_number: '3875/0003:166' }],
  ['statyba_energy_certificates', { address: 'Rotušės a. 1', place: 'Kaunas' }],
  ['statyba_energy_certificates', { certificate_number: 'KG-0483-09439' }],
  ['statyba_building_condition', { address: 'Aukštakalnio g. 8', place: 'Utena' }],
]

test('no answer has a field for a natural person', async () => {
  const { client } = await quick()
  for (const [tool, args] of CALLS) {
    const answer = await client.call(tool, args)
    assert.equal(answer.isError, false, answer.text)
    assert.deepEqual(
      namesIn(answer.text).filter((name) => PERSONAL.test(name)),
      [],
      tool,
    )
  }
})

test('no answer is JSON: each is Markdown, or one sentence where nothing is found', async () => {
  const { client } = await quick()
  for (const [tool, args] of [
    ...CALLS,
    ['statyba_documents', { unique_number: '1111-2222-3333' }],
    ['statyba_energy_certificates', { certificate_number: 'KG-0000-00000' }],
    ['statyba_building_condition', { address: 'Voveraičių g. 3', place: 'Alytus' }],
    ['statyba_documents', {}],
  ] as const) {
    assertNotJson((await client.call(tool, args)).text)
  }
})

// The certificates' open data names the certifying expert by their attestation number: a person, so never asked for.
test("a certificate's expert is never asked for nor answered, though the API would send their number", async () => {
  const { client, api } = await quick()
  const sent = savedRows('pen_sertifikatai/Sertifikatas', 'address-rotuses-a-1-kaun')
  assert.equal(sent[0]?.atestatas, 309, 'the saved answer no longer holds the expert')
  const answer = await client.call('statyba_energy_certificates', {
    address: 'Rotušės a. 1',
    place: 'Kaunas',
  })
  assert.equal(answer.isError, false, answer.text)
  assert.doesNotMatch(api.seen[0] ?? '', /atestatas/)
  assert.doesNotMatch(answer.text, /atestat|"309"|:309\b|\| 309 \|/)
})

test("a phone, e-mail address or personal code in a project's name is removed, its numbers kept", async () => {
  const { client, api } = await quick()
  const rows = savedRows('infostatyba/Statinys', 'unique-1192-5002-0018')
  api.rows.set(
    'infostatyba/Statinys',
    rows.map((row) => ({
      ...row,
      projekto_pavadinimas:
        'Gyvenamojo namo (unik. Nr. 1192-5002-0018, sklypo kad. Nr. 1101/0003:210) rekonstravimas, užsakovas ' +
        '38001010000, tel. +370 612 34567 arba 8 612 34568, el. p. jonas@example.com',
    })),
  )
  const answer = await client.call('statyba_documents', { unique_number: '1192-5002-0018' })
  assert.equal(answer.isError, false, answer.text)
  const [document] = tableAfter(answer.text, '### Documents')
  assert.equal(
    document?.Project,
    'Gyvenamojo namo (unik. Nr. 1192-5002-0018, sklypo kad. Nr. 1101/0003:210) rekonstravimas, užsakovas ' +
      '[personal code removed], tel. [phone removed] arba [phone removed], el. p. [email removed]',
  )
})

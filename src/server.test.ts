import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { afterEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { configFrom } from '#config'
import { ConfigError } from '#errors/config-error'
import { serverFor } from '#serve'
import { closeWorlds, quick, TEST_PACE_MS, world } from '#test/world'
import { VERSION } from '#version'

afterEach(closeWorlds)

const HOUSE = { unique_number: '1192-5002-0018' }

const MALFORMED = ['', 'a b', '-example.com', 'x) Mozilla/5.0 (', 'x'.repeat(101)]

test('the API is told who is asking, never as a browser, and who runs the server when someone hosts it', async () => {
  const own = await quick()
  await own.client.call('statyba_building_condition', {
    address: 'Aukštakalnio g. 8',
    place: 'Utena',
  })
  assert.equal(own.api.agents.length, 3)
  for (const agent of own.api.agents) {
    assert.match(
      agent,
      /^lietuva-mcp-statyba\/\d+\.\d+\.\d+ \(\+https:\/\/github\.com\/lietuva-mcp\/statyba\)$/,
    )
  }
  const hosted = await world(TEST_PACE_MS, { LIETUVA_MCP_OPERATOR: 'example.com' })
  await hosted.client.call('statyba_documents', HOUSE)
  assert.equal(
    hosted.api.agents[0],
    `lietuva-mcp-statyba/${VERSION} (+https://github.com/lietuva-mcp/statyba; operated by example.com)`,
  )
})

test('an operator name that could forge the user agent is refused', () => {
  for (const operator of MALFORMED) {
    assert.throws(() => configFrom({ LIETUVA_MCP_OPERATOR: operator }), ConfigError, operator)
  }
})

test('a malformed operator stops the server at start, saying why', () => {
  const started = spawnSync(
    process.execPath,
    [fileURLToPath(new URL('main.ts', import.meta.url))],
    {
      env: { ...process.env, LIETUVA_MCP_OPERATOR: 'a b' },
      input: '{"jsonrpc":"2.0","id":1,"method":"ping"}\n',
      encoding: 'utf8',
      timeout: 10_000,
    },
  )
  assert.equal(started.status, 1)
  assert.equal(started.stdout, '')
  assert.match(
    started.stderr,
    /^statyba-mcp: LIETUVA_MCP_OPERATOR must be a name such as example\.com/,
  )
})

test('tools/list lists the three tools, read-only, each with its input schema', async () => {
  const { client } = await quick()
  const listed = await client.request('tools/list', {})
  type Listed = {
    name: string
    description: string
    inputSchema: { type: string; properties: Record<string, unknown> }
    annotations: { readOnlyHint: boolean; destructiveHint: boolean }
  }
  const tools = (listed.result as { tools: Listed[] }).tools
  assert.deepEqual(
    tools.map((t) => [t.name, Object.keys(t.inputSchema.properties)]),
    [
      [
        'statyba_documents',
        ['unique_number', 'cadastral_number', 'document_number', 'address', 'place'],
      ],
      ['statyba_energy_certificates', ['certificate_number', 'address', 'place']],
      ['statyba_building_condition', ['address', 'place']],
    ],
  )
  for (const tool of tools) {
    assert.equal(tool.inputSchema.type, 'object')
    assert.equal(tool.annotations.readOnlyHint, true)
    assert.equal(tool.annotations.destructiveHint, false)
    assert.ok(tool.description.length > 200, tool.name)
  }
})

test('initialize names the server and credits SSVA and the licence', async () => {
  const { client } = await quick()
  const answer = await client.request('initialize', { protocolVersion: '2025-11-25' })
  const result = answer.result as Record<string, unknown>
  assert.equal(result.protocolVersion, '2025-11-25')
  assert.deepEqual(result.serverInfo, { name: 'statyba', version: VERSION })
  assert.match(String(result.instructions), /Statybos sektoriaus vystymo agentūra/)
  assert.match(String(result.instructions), /CC BY 4\.0/)
})

test('an API that is no origin stops the server being built', () => {
  for (const api of ['', 'get.data.gov.lt', 'https://', 'mailto:someone']) {
    assert.throws(() => serverFor({ ...configFrom({}), api }), /origin/, api)
  }
})

test('malformed JSON-RPC is answered with an error, and the server keeps serving', async () => {
  const { client } = await quick()
  client.send('{not json')
  client.send('[1, 2]')
  client.send('{"jsonrpc":"2.0","id":"no-method"}')
  const unknown = await client.request('resources/list', {})
  assert.equal((unknown.error as { code: number }).code, -32601)
  const noTool = await client.request('tools/call', { name: 'nope', arguments: {} })
  assert.equal((noTool.error as { code: number }).code, -32602)
  const ping = await client.request('ping', {})
  assert.deepEqual(ping.result, {})
  assert.deepEqual(
    client.unasked.map((message) => [message.id, (message.error as { code: number }).code]),
    [
      [null, -32700],
      [null, -32600],
      ['no-method', -32600],
    ],
  )
})

test('the version the server answers with is the one package.json publishes', async () => {
  const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
  assert.equal(VERSION, pkg.version)
  assert.equal(pkg.name, '@lietuva-mcp/statyba')
})

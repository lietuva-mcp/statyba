import { configFrom } from '#config'
import { serverFor } from '#serve'
import { Client } from '#test/client'
import { FakeApi } from '#test/fake-api'

export type World = { client: Client; api: FakeApi }

/** The pace a test's server keeps: short, so a suite of calls stays quick. */
export const TEST_PACE_MS = 1

/** The day a test's answers say they were read: noon, so it is that day in every time zone a test runs in. */
export const READ_ON = '2026-11-28'

const READ_AT = new Date(2026, 10, 28, 12)

const worlds: World[] = []

/** The server under test, initialized, over a fake of the API; env is the whole environment it starts with. */
export async function world(pace: number, env: Record<string, string>): Promise<World> {
  const api = await FakeApi.start()
  const config = { ...configFrom(env), api: api.origin, pace, clock: () => READ_AT }
  const client = new Client(serverFor(config))
  await client.request('initialize', { protocolVersion: '2025-06-18', capabilities: {} })
  const made = { client, api }
  worlds.push(made)
  return made
}

/** The usual world: the test pace, nobody operating it. */
export function quick(): Promise<World> {
  return world(TEST_PACE_MS, {})
}

/** Closes every world a test made; each test file runs it after each test. */
export async function closeWorlds(): Promise<void> {
  for (const made of worlds.splice(0)) {
    await made.client.close()
    await made.api.close()
  }
}

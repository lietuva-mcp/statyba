import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { configFrom } from '#config'
import { BusyError } from '#errors/busy-error'
import { MAX_QUEUE_MS, PACE_MS, Pacer } from '#site/pacer'
import { ANSWER_LIMIT, TIMEOUT_MS } from '#statyba/spinta'
import { FakeSite } from '#test/fake-site'
import { tableAfter } from '#test/markdown'
import { closeWorlds, quick, world } from '#test/world'

afterEach(closeWorlds)

const HOUSE = { unique_number: '1192-5002-0018' }

async function documents(client: Awaited<ReturnType<typeof quick>>['client']) {
  return await client.call('statyba_documents', HOUSE)
}

test('the API refusing is an error, sent once and never retried', async () => {
  for (const status of [400, 403, 404, 429, 503]) {
    const { client, api } = await quick()
    api.refusing = status
    const answer = await documents(client)
    assert.equal(answer.isError, true, answer.text)
    assert.equal(
      answer.text,
      `the open-data API answered HTTP ${status}, asked once; it is not asked again`,
    )
    assert.equal(api.seen.length, 1, `${status} was asked ${api.seen.length} times`)
  }
})

// The API answers 500 now and then, its firewall's "blocked" page, the same request a moment later answering.
test('a server fault is asked once more and answered when it passes', async () => {
  for (const fault of [500, 502, 504]) {
    const { client, api } = await quick()
    api.failing = 1
    api.fault = fault
    const answer = await documents(client)
    assert.equal(answer.isError, false, `${fault}: ${answer.text}`)
    assert.equal(tableAfter(answer.text, '### Documents').length, 7)
    assert.equal(api.seen.length, 2, `${fault} was not asked again once`)
    assert.equal(api.seen[0], api.seen[1])
  }
})

test('a server fault twice in a row is an error and not asked a third time', async () => {
  const { client, api } = await quick()
  api.failing = 5
  const answer = await documents(client)
  assert.equal(answer.isError, true, answer.text)
  assert.match(answer.text, /failed with HTTP 500 twice in a row/)
  assert.equal(api.seen.length, 2)
})

test('a refusal after a fault says the request was sent twice', async () => {
  const { client, api } = await quick()
  api.failing = 1
  api.thenRefusing = 429
  const answer = await documents(client)
  assert.equal(answer.isError, true, answer.text)
  assert.match(answer.text, /HTTP 429, asked twice, the first a server fault/)
  assert.equal(api.seen.length, 2)
})

test('an answer of another shape is an error, never rows it does not hold, and is not asked again', async () => {
  for (const body of [
    '<html><body>The URL you requested has been blocked</body></html>',
    '{"rows":[]}',
    '{"_data":{}}',
    '{"_data":null}',
    '[]',
    'null',
    '{"_data":[7]}',
    '{"_data":[{"dokumento_reg_nr":7,"dok_irasas":"aktas"}]}',
  ]) {
    const { client, api } = await quick()
    api.answering = body
    const answer = await documents(client)
    assert.equal(answer.isError, true, `${body} answered ${answer.text}`)
    assert.match(answer.text, /^the open-data API answered something that is not its rows/)
    assert.equal(api.seen.length, 1, 'an unreadable answer was asked again')
  }
})

test('an answer past the size limit is an error saying so', async () => {
  const { client, api } = await quick()
  api.answering = `{"_data":[],"padding":"${'x'.repeat(ANSWER_LIMIT)}"}`
  const answer = await documents(client)
  assert.equal(answer.isError, true, answer.text)
  assert.match(answer.text, /larger than the 12 MB this server reads/)
})

// Leaving the read's loop is what cancels the stream: an answer that never ends is cut, not read on for ever.
test('an answer that never ends is cut off at the size limit, not read to its end', async () => {
  const { client, api } = await quick()
  api.endless = true
  const started = performance.now()
  const answer = await documents(client)
  assert.equal(answer.isError, true, answer.text)
  assert.match(answer.text, /larger than the 12 MB/)
  assert.ok(performance.now() - started < 5_000, 'the endless answer was read on')
  const until = performance.now() + 2_000
  while (!api.cut && performance.now() < until) await sleep(5)
  assert.equal(api.cut, true, 'the answer was not cut off')
  assert.equal(api.seen.length, 1, 'an answer past the limit was asked again')
})

test('a redirect on the API is followed, in its own turn', async () => {
  const { client, api } = await world(PACE_MS, {})
  api.redirecting = '/datasets/gov/ssva/infostatyba/Statinys?unikalus_numeris="1192-5002-0018"'
  api.redirects = 1
  const answer = await documents(client)
  assert.equal(answer.isError, false, answer.text)
  assert.equal(tableAfter(answer.text, '### Documents').length, 7)
  assert.equal(api.seen.length, 2)
  const [first = 0, second = 0] = api.arrived
  assert.ok(second - first >= PACE_MS - 5, 'the redirect was not paced')
})

test('a redirect off the API is refused, and the other origin never asked', async () => {
  const elsewhere = await FakeSite.start((_request, response) => response.end('{"_data":[]}'))
  try {
    const { client, api } = await quick()
    api.redirecting = `${elsewhere.origin}/datasets/gov/ssva/infostatyba/Statinys`
    api.redirects = 1
    const answer = await documents(client)
    assert.equal(answer.isError, true, answer.text)
    assert.match(answer.text, /redirected the request away from its own address/)
    assert.equal(api.seen.length, 1)
    assert.equal(elsewhere.seen.length, 0)
  } finally {
    await elsewhere.close()
  }
})

test('a redirect loop is given up after 3 redirects', async () => {
  const { client, api } = await quick()
  api.redirecting = '/datasets/gov/ssva/infostatyba/Statinys?again'
  api.redirects = Number.POSITIVE_INFINITY
  const answer = await documents(client)
  assert.equal(answer.isError, true, answer.text)
  assert.match(answer.text, /redirected the request more than 3 times/)
  assert.equal(api.seen.length, 4)
})

test('an API that cannot be reached says so', async () => {
  const { client, api } = await quick()
  await api.close()
  const answer = await documents(client)
  assert.equal(answer.isError, true, answer.text)
  assert.match(answer.text, /could not be reached/)
})

test('the API is asked at most once per pace, a fault asked again in its turn, the first at once', async () => {
  const { client, api } = await world(PACE_MS, {})
  api.failing = 1
  const started = performance.now()
  await documents(client)
  await documents(client)
  const [first = Number.POSITIVE_INFINITY, ...rest] = api.arrived
  assert.equal(rest.length, 2, api.seen.join(' '))
  assert.ok(first - started < PACE_MS, 'the first request waited')
  rest.forEach((at, i) => {
    // Held to the first call, not to the request before: one that arrives late shortens the gap after it, never this.
    const since = at - started
    assert.ok(
      since >= PACE_MS * (i + 1) - 1,
      `request ${i + 2} came ${since.toFixed(0)} ms after the first call`,
    )
  })
})

test('the API is paced at 250 ms and given 45 s an answer: it reads a whole table for each', () => {
  assert.equal(PACE_MS, 250)
  assert.equal(TIMEOUT_MS, 45_000)
  assert.equal(configFrom({}).pace, PACE_MS)
  assert.equal(configFrom({}).api, 'https://get.data.gov.lt')
})

// One agent's burst would otherwise book minutes of turns and queue every other call behind it.
test('a turn further off than the queue is refused at once and books nothing', async () => {
  const pacer = new Pacer(MAX_QUEUE_MS / 2 + 100)
  const waiting = new AbortController()
  const booked = [pacer.wait(waiting.signal), pacer.wait(waiting.signal)]
  const started = performance.now()
  await assert.rejects(pacer.wait(waiting.signal), BusyError)
  assert.ok(performance.now() - started < 50, 'refusing was not at once')
  await sleep(300)
  // Had the refused call booked its turn, this one's would be past the queue too.
  const next = pacer.wait(waiting.signal)
  const refused = await Promise.race([
    next.then(
      () => false,
      (error: unknown) => error instanceof BusyError,
    ),
    sleep(50, false),
  ])
  assert.equal(refused, false, 'the refused call booked a turn')
  waiting.abort()
  await Promise.allSettled([...booked, next])
})

test('a call the client cancels stops waiting for its turn and is not answered', async () => {
  const { client } = await world(PACE_MS, {})
  await documents(client)
  const pending = documents(client)
  await sleep(20)
  client.notify('notifications/cancelled', { requestId: client.lastId })
  const answered = await Promise.race([pending.then(() => true), sleep(PACE_MS).then(() => false)])
  assert.equal(answered, false, 'the cancelled call was answered')
  const ping = await client.request('ping', {})
  assert.deepEqual(ping.result, {})
})

test('a call the client cancels while the API holds its answer is dropped mid-request', async () => {
  const { client, api } = await quick()
  let release = () => {}
  api.holding = new Promise((resolve) => {
    release = resolve
  })
  const pending = documents(client)
  await api.firstRequest()
  client.notify('notifications/cancelled', { requestId: client.lastId })
  const answered = await Promise.race([pending.then(() => true), sleep(300).then(() => false)])
  assert.equal(answered, false, 'the cancelled call was answered')
  assert.equal(api.seen.length, 1, 'asked on after the cancelling')
  release()
})

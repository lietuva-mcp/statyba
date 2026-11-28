import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { setTimeout as sleep } from 'node:timers/promises'
import { FakeSite, json, page, redirect } from '#test/fake-site'

/** The API's own answers, saved from get.data.gov.lt (2026-11-28) by fixtures' capture, by model and key. */
const FIXTURES = new URL('../../fixtures/', import.meta.url)

const PREFIX = '/datasets/gov/ssva/'

/** The answer the API gives where no row matches, as it gave it for a certificate nobody holds. */
const NOTHING = readFileSync(
  new URL('pen_sertifikatai/Sertifikatas/number-none.json', FIXTURES),
  'utf8',
)

/**
 * Which saved answer answers a query, by its model and the first string literal in its filter: the key asked for (a
 * number, the street and house of an address, a building's id).
 */
const SAVED: Record<string, Record<string, string>> = {
  'infostatyba/Statinys': {
    '1192-5002-0018': 'unique-1192-5002-0018',
    '4400-2840-5954': 'unique-4400-2840-5954',
    '3875/0003:166': 'cadastral-3875-0003-166',
    'ARCCR-100-220427-07240': 'document-ARCCR-100-220427-07240',
    'Šilo g. 39': 'address-silo-g-39-vare',
  },
  'pen_sertifikatai/Sertifikatas': {
    'Rotušės a. 1': 'address-rotuses-a-1-kaun',
    'Ateities tak. 3': 'address-ateities-tak-3-taura',
    'Voveraičių g. 3': 'address-voveraiciu-g-3-alyt',
    'KG-0483-09439': 'number-KG-0483-09439',
  },
  'pastatu_duomenu_bankas/PastatoRizikaNusidevejimas': {
    'Aukštakalnio g. 8': 'address-aukstakalnio-g-8-uten',
    'Leipalingio g. 6A': 'address-leipalingio-g-6a-kaun',
  },
  'pastatu_duomenu_bankas/PastatoElementoNusidevejimas': {
    '41f1033aaa1492d': 'object-41f1033aaa1492d',
    '4ba8b434477f2c6': 'object-4ba8b434477f2c6',
  },
  'pastatu_duomenu_bankas/PastatoElementoRizika': {
    '41f1033aaa1492d': 'object-41f1033aaa1492d',
    '4ba8b434477f2c6': 'object-4ba8b434477f2c6',
  },
}

/** A saved answer's rows, for a test to build an answer of its own from. */
export function savedRows(model: string, name: string): Record<string, unknown>[] {
  const body = JSON.parse(readFileSync(new URL(`${model}/${name}.json`, FIXTURES), 'utf8'))
  return body._data
}

/** What the API answered for this model and key, or what it answers where nothing matches. */
function saved(model: string, key: string): string {
  const name = SAVED[model]?.[key]
  if (name === undefined) return NOTHING
  return readFileSync(new URL(`${model}/${name}.json`, FIXTURES), 'utf8')
}

/** data.gov.lt's API on 127.0.0.1, answering the saved answers, every query recorded. */
export class FakeApi {
  /** Each query as dataset/Model?filter, its escapes decoded. */
  readonly seen: string[] = []
  /** Each query's path and filter as sent, before its escapes are decoded. */
  readonly raw: string[] = []
  /** When each request arrived, by performance.now(). */
  readonly arrived: number[] = []
  /** The status every request is answered with instead of rows, when not 0. */
  refusing = 0
  /** How many requests in a row are answered fault before rows are, as the real API does now and then. */
  failing = 0
  fault = 500
  /** The status answered once failing runs out, instead of rows, when not 0. */
  thenRefusing = 0
  /** A body answered to every request in place of rows: an outage page, or an API that changed its shape. */
  answering: string | null = null
  /** Rows answered to a model's every query in place of the saved ones, by model. */
  readonly rows = new Map<string, unknown[]>()
  /** Where requests are redirected to, and how many of them are; a location starting "/" is on this API. */
  redirecting: string | null = null
  redirects = 0
  /** While set, every request is held until it settles: an API that hangs. */
  holding: Promise<void> | null = null
  /** While set, every answer is a body that never ends, sent as fast as the client reads it. */
  endless = false
  /** Whether an endless answer was cut off by the client before it ended. */
  cut = false
  private site: FakeSite | null = null

  static async start(): Promise<FakeApi> {
    const api = new FakeApi()
    api.site = await FakeSite.start((request, response) => api.serve(request, response))
    return api
  }

  get origin(): string {
    return this.site?.origin ?? ''
  }

  get agents(): string[] {
    return this.site?.agents ?? []
  }

  /** Once a request has arrived; past two seconds without one, the test fails rather than hangs. */
  async firstRequest(): Promise<void> {
    const until = performance.now() + 2_000
    while (this.seen.length === 0) {
      if (performance.now() > until) assert.fail('the API was never asked')
      await sleep(5)
    }
  }

  /** How many queries held fragment, decoded. */
  asked(fragment: string): number {
    return this.seen.filter((q) => q.includes(fragment)).length
  }

  close(): Promise<void> {
    return this.site?.close() ?? Promise.resolve()
  }

  private serve(request: IncomingMessage, response: ServerResponse): void {
    const target = request.url ?? '/'
    const at = target.indexOf('?')
    const raw = at < 0 ? '' : target.slice(at + 1)
    const model = (at < 0 ? target : target.slice(0, at)).replace(PREFIX, '')
    let query: string
    try {
      query = decodeURIComponent(raw)
    } catch {
      page(response, 400, '')
      return
    }
    this.seen.push(`${model}?${query}`)
    this.raw.push(target)
    this.arrived.push(performance.now())
    if (this.holding === null) {
      this.answer(response, model, query)
      return
    }
    void this.holding.then(() => {
      if (!response.destroyed) this.answer(response, model, query)
    })
  }

  private answer(response: ServerResponse, model: string, query: string): void {
    if (this.redirecting !== null && this.redirects-- > 0) redirect(response, this.redirecting)
    else if (this.refusing !== 0) page(response, this.refusing, '')
    // Counted down only once past a refusal, so a fault's count is the faults answered.
    else if (this.failing-- > 0) page(response, this.fault, BLOCKED_PAGE)
    else if (this.thenRefusing !== 0) page(response, this.thenRefusing, '')
    else if (this.answering !== null) page(response, 200, this.answering)
    else if (this.endless) this.forever(response)
    else if (this.rows.has(model)) json(response, JSON.stringify({ _data: this.rows.get(model) }))
    else json(response, saved(model, /"([^"]*)"/.exec(query)?.[1] ?? ''))
  }

  /** A JSON answer that never ends: rows of padding for as long as the client keeps reading. */
  private forever(response: ServerResponse): void {
    response.writeHead(200, { 'content-type': 'application/json' })
    response.on('close', () => {
      if (!response.writableEnded) this.cut = true
    })
    const row = `{"adresas":"${'x'.repeat(64 * 1024)}"},`
    const more = () => {
      while (!response.destroyed && response.write(row)) {
        // Written until the socket's buffer is full; drain calls back for more.
      }
    }
    response.on('drain', more)
    response.write('{"_data":[')
    more()
  }
}

/** The page the API's firewall answers a fault with now and then, its text as it was (2026-11-28). */
const BLOCKED_PAGE =
  '<html><body>The URL you requested has been blocked. URL: get.data.gov.lt/datasets/gov/ssva/infostatyba/' +
  'Statinys Attack ID: 20000047</body></html>'

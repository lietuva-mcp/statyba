import { FaultError } from '#errors/fault-error'
import { RedirectedError } from '#errors/redirected-error'
import { RefusedError } from '#errors/refused-error'
import { TooLargeError } from '#errors/too-large-error'
import { TooManyRedirectsError } from '#errors/too-many-redirects-error'
import { UnreachableError } from '#errors/unreachable-error'
import { UnreadableError } from '#errors/unreadable-error'
import { isRecord, messageOf } from '#mcp/server'
import { Pacer } from '#site/pacer'

/** Well past any answer these queries ask for (a thousand rows of construction documents is about 1 MB). */
export const ANSWER_LIMIT = 12 * 1024 * 1024
export const MAX_REDIRECTS = 3

/**
 * How long one request may take. Infostatyba's 6.6 million rows have no index the filters use, so the API reads the
 * whole table for each: 4 to 24 s a query (2026-11-28), where another API's 20 s would give up on answers on their way.
 */
export const TIMEOUT_MS = 45_000

/**
 * The statuses the API answers now and then by itself, the same request answering a moment later (2026-11-28: a 500
 * whose page says its firewall blocked the request, about one in twenty): asked once more. A 429 or 503 is the API
 * refusing, and is not.
 */
const FAULTS: readonly number[] = [500, 502, 504]

/** Where SSVA's datasets are in the API. */
const NAMESPACE = '/datasets/gov/ssva/'

/** One of SSVA's models, as dataset/Model, and a filter over it in Spinta's syntax, its literals made by quoted. */
export type Query = { model: string; filter: string }

/** One row of an answer as its reader takes it, or an UnreadableError for a row of another shape. */
export type RowReader<T> = (row: unknown) => T

/**
 * The open-data API (Spinta), asked for a model's rows one paced request at a time. No cookie is kept, so no call
 * carries another's, and a redirect is followed only within the API's origin, in its own turn.
 */
export class Spinta {
  private readonly api: URL
  private readonly pacer: Pacer
  private readonly userAgent: string

  constructor(api: URL, pace: number, userAgent: string) {
    this.api = api
    this.pacer = new Pacer(pace)
    this.userAgent = userAgent
  }

  /** The rows query answers, each read by row. A fault is asked once more, in its turn; a refusal never is. */
  async rows<T>(query: Query, row: RowReader<T>, signal: AbortSignal): Promise<T[]> {
    const target = this.targetOf(query)
    try {
      return rowsOf(await this.read(target, signal)).map(row)
    } catch (error) {
      if (!(error instanceof RefusedError) || !FAULTS.includes(error.status)) throw error
    }
    try {
      return rowsOf(await this.read(target, signal)).map(row)
    } catch (error) {
      if (!(error instanceof RefusedError)) throw error
      if (FAULTS.includes(error.status)) throw new FaultError(error.status)
      throw new RefusedError(error.status, 2)
    }
  }

  private targetOf(query: Query): URL {
    const target = new URL(this.api)
    target.pathname = `${this.api.pathname.replace(/\/$/, '')}${NAMESPACE}${query.model}`
    target.search = query.filter
    return target
  }

  /** The body the API answers target with, through at most MAX_REDIRECTS redirects on its own origin. */
  private async read(target: URL, signal: AbortSignal): Promise<string> {
    let at = target
    for (let redirects = 0; ; redirects++) {
      await this.pacer.wait(signal)
      const response = await this.fetch(at, signal)
      if (response.status >= 300 && response.status < 400) {
        await response.body?.cancel()
        const next = redirected(response.headers.get('location'), at)
        if (next === null || next.origin !== target.origin) throw new RedirectedError()
        if (redirects === MAX_REDIRECTS) throw new TooManyRedirectsError(MAX_REDIRECTS)
        at = next
        continue
      }
      if (response.status !== 200) {
        await response.body?.cancel()
        throw new RefusedError(response.status, 1)
      }
      return await limited(response, signal)
    }
  }

  private async fetch(at: URL, signal: AbortSignal): Promise<Response> {
    try {
      return await fetch(at, {
        headers: { 'user-agent': this.userAgent, accept: 'application/json' },
        redirect: 'manual',
        signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
      })
    } catch (error) {
      throw unreachable(error, signal)
    }
  }
}

function redirected(location: string | null, from: URL): URL | null {
  if (location === null) return null
  try {
    return new URL(location, from)
  } catch {
    return null
  }
}

async function limited(response: Response, signal: AbortSignal): Promise<string> {
  const chunks: Uint8Array[] = []
  let size = 0
  if (response.body === null) return ''
  try {
    for await (const chunk of response.body) {
      size += chunk.byteLength
      // Leaving the loop cancels the stream: the iterator holds its lock, so cancel() itself would throw.
      if (size > ANSWER_LIMIT) throw new TooLargeError(ANSWER_LIMIT)
      chunks.push(chunk)
    }
  } catch (error) {
    throw error instanceof TooLargeError ? error : unreachable(error, signal)
  }
  return Buffer.concat(chunks).toString('utf8')
}

/** The caller giving up is theirs to see as it is; anything else failing the request is the API out of reach. */
function unreachable(error: unknown, signal: AbortSignal): unknown {
  if (signal.aborted) return error
  const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error
  return new UnreachableError(messageOf(cause))
}

/** The _data an answer holds, its rows: anything else is not Spinta's answer, and no rows in its place would be. */
function rowsOf(body: string): unknown[] {
  let page: unknown
  try {
    page = JSON.parse(body)
  } catch {
    throw new UnreadableError()
  }
  if (!isRecord(page) || !Array.isArray(page._data)) throw new UnreadableError()
  return page._data
}

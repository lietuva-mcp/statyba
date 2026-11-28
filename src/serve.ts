import type { Config } from '#config'
import { ConfigError } from '#errors/config-error'
import { McpServer } from '#mcp/server'
import { Spinta } from '#statyba/spinta'
import { certificatesTool, conditionTool, documentsTool } from '#statyba/tools'
import { VERSION } from '#version'

const INSTRUCTIONS =
  'Construction in Lithuania from the open data of Statybos sektoriaus vystymo agentūra (SSVA) on get.data.gov.lt: ' +
  "statyba_documents reads a building's, plot's or address's permits and other construction documents in " +
  'Infostatyba, statyba_energy_certificates its energy performance certificates, and statyba_building_condition ' +
  "its assessed wear and risk. A building's unique number and a plot's cadastral number find documents only; " +
  'certificates and condition are found by address. The data is CC BY 4.0: name Statybos sektoriaus vystymo ' +
  'agentūra as its source, as every answer does.'

/** The server config describes. Every tool shares one API client, so they share one pace. */
export function serverFor(config: Config): McpServer {
  const api = new Spinta(originOf(config.api), config.pace, config.userAgent)
  const reading = { api, clock: config.clock }
  return new McpServer({ name: 'statyba', version: VERSION, instructions: INSTRUCTIONS }, [
    documentsTool(reading),
    certificatesTool(reading),
    conditionTool(reading),
  ])
}

/** The API as a URL, refused at start where it is no origin, where otherwise every call would be "unreachable". */
function originOf(api: string): URL {
  let url: URL | null = null
  try {
    url = new URL(api)
  } catch {
    // Said below, with the rest.
  }
  if (url === null || url.host === '') {
    throw new ConfigError(`the API must be an origin such as https://get.data.gov.lt, not "${api}"`)
  }
  return url
}

import { ArgumentError } from '#errors/argument-error'
import { addressFrom } from '#statyba/address'
import { quoted } from '#statyba/fields'

/** What a call looks for: the Spinta filter finding it, the key as an answer names it, and which rows' addresses are it. */
export type Lookup = {
  filter: string
  /** The key as written back: "unique number 1192-5002-0018", or an address with its place. */
  searched: string
  /** Whether a row's address is the one asked for; every row is, for a key that is no address. */
  holds: (written: string | null) => boolean
}

/** How one key of a tool's arguments becomes its lookup, given all the arguments (an address takes its place too). */
export type KeyReader = (args: Record<string, unknown>) => Lookup

/** Real numbers for the tools to show: Voveraičių g. 3, Alytus, a house rebuilt under a permit. */
export const EXAMPLE_UNIQUE_NUMBER = '1192-5002-0018'
export const EXAMPLE_CADASTRAL_NUMBER = '1101/0003:210'
export const EXAMPLE_DOCUMENT_NUMBER = 'ARCCR-100-220427-07240'
export const EXAMPLE_CERTIFICATE_NUMBER = 'PR-0309-03790'

/** A building's unique number in the Real Estate Register: twelve digits in fours, however they were written. */
const UNIQUE_NUMBER = /^(\d{4})[\s-]?(\d{4})[\s-]?(\d{4})$/

/** A land plot's cadastral number: cadastral area, block, and the plot's number in it. */
const CADASTRAL_NUMBER = /^(\d{4})\s*\/\s*(\d{4})\s*:\s*(\d{1,4})$/

/**
 * An Infostatyba document's number: its type's code, then digits, as in LRS-11-180627-00009, or an older one's, as in
 * LN/0227240 or LN-I190606155626413 (2026-11-28).
 */
const DOCUMENT_NUMBER = /^[A-Z0-9]{1,10}(?:[-/][A-Z0-9]{1,20}){1,5}$/

/** The number Infostatyba writes for a building the Real Estate Register has not given one: no building's. */
const NO_UNIQUE_NUMBER = '0000-0000-0000'

/** An energy performance certificate's number: its building purpose's code, the expert's number, its own. */
const CERTIFICATE_NUMBER = /^[A-Z]{2}-\d{1,6}-\d{1,8}$/

function stringArg(args: Record<string, unknown>, name: string): string {
  const value = args[name]
  if (typeof value !== 'string') throw new ArgumentError(`${name} must be text`)
  return value.trim()
}

export function uniqueNumber(args: Record<string, unknown>): Lookup {
  const parts = UNIQUE_NUMBER.exec(stringArg(args, 'unique_number'))
  if (parts === null) {
    throw new ArgumentError(
      `unique_number must be a building's unique number of 12 digits, such as ${EXAMPLE_UNIQUE_NUMBER}`,
    )
  }
  const number = parts.slice(1).join('-')
  if (number === NO_UNIQUE_NUMBER) {
    throw new ArgumentError(
      `${NO_UNIQUE_NUMBER} is no building's number: Infostatyba writes it for hundreds not yet registered`,
    )
  }
  return {
    filter: `unikalus_numeris=${quoted(number)}`,
    searched: `unique number ${number}`,
    holds: () => true,
  }
}

/**
 * A plot by its cadastral number. Infostatyba writes a plot's own number three ways, as typed, padded with zeros to
 * four digits and padded with underscores (5233/0007:74, 5233/0007:0074, 5233/0007:74__): all three are asked for.
 */
export function cadastralNumber(args: Record<string, unknown>): Lookup {
  const parts = CADASTRAL_NUMBER.exec(stringArg(args, 'cadastral_number'))
  if (parts === null) {
    throw new ArgumentError(
      `cadastral_number must be a land plot's cadastral number, such as ${EXAMPLE_CADASTRAL_NUMBER}`,
    )
  }
  const [, area = '', block = '', plot = ''] = parts
  const bare = plot.replace(/^0+(?=\d)/, '')
  const number = `${area}/${block}:${bare}`
  const written = new Set([bare, bare.padStart(4, '0'), bare.padEnd(4, '_')])
  const filter = [...written].map((p) => `kadastro_nr=${quoted(`${area}/${block}:${p}`)}`)
  return {
    filter: `(${filter.join('|')})`,
    searched: `cadastral number ${number}`,
    holds: () => true,
  }
}

export function documentNumber(args: Record<string, unknown>): Lookup {
  const number = stringArg(args, 'document_number').replace(/\s+/g, '').toUpperCase()
  if (!DOCUMENT_NUMBER.test(number)) {
    throw new ArgumentError(
      `document_number must be an Infostatyba document's number, such as ${EXAMPLE_DOCUMENT_NUMBER}`,
    )
  }
  return {
    filter: `dokumento_reg_nr=${quoted(number)}`,
    searched: `document number ${number}`,
    holds: () => true,
  }
}

export function certificateNumber(args: Record<string, unknown>): Lookup {
  const number = stringArg(args, 'certificate_number').toUpperCase()
  if (!CERTIFICATE_NUMBER.test(number)) {
    throw new ArgumentError(
      `certificate_number must be an energy performance certificate's number, such as ${EXAMPLE_CERTIFICATE_NUMBER}`,
    )
  }
  return {
    filter: `nr=${quoted(number)}`,
    searched: `certificate number ${number}`,
    holds: () => true,
  }
}

export function address(args: Record<string, unknown>): Lookup {
  if (args.place === undefined || args.place === null) {
    throw new ArgumentError('an address needs its place too, such as place "Varėna"')
  }
  const found = addressFrom(args.address, args.place)
  return {
    filter: found.filter,
    searched: `${found.address}, ${found.place}`,
    holds: (written) => written !== null && found.holds(written),
  }
}

/**
 * The lookup a call's one key asks for: exactly one of keys, by its name, is given (place goes with address).
 * Left out or null, an argument is not given.
 */
export function lookupFrom(args: Record<string, unknown>, keys: Record<string, KeyReader>): Lookup {
  const names = Object.keys(keys)
  const given = names.filter((name) => args[name] !== undefined && args[name] !== null)
  const [name] = given
  const read = name === undefined ? undefined : keys[name]
  if (given.length !== 1 || read === undefined) {
    throw new ArgumentError(`give exactly one of ${names.join(', ')}`)
  }
  if (name !== 'address' && args.place !== undefined && args.place !== null) {
    throw new ArgumentError('place goes with address only')
  }
  return read(args)
}

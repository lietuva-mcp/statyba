import { ArgumentError } from '#errors/argument-error'
import { quoted } from '#statyba/fields'

export const MAX_ADDRESS = 100
export const MAX_PLACE = 60

/** What a word ends at: Unicode's white space, as text typed or pasted holds it. */
const SPACE = /[\s\u00a0\u2000-\u200a\u202f\u205f\u3000]+/

/**
 * Words that name a kind of place rather than the place: "Vilniaus r. sav." is the district by "Vilniaus" alone, and
 * the datasets write the kind three ways (r. sav., rajono sav., m. sav.).
 */
const KIND_OF_PLACE =
  /^(?:[a-ząčęėįšųūž]{1,5}\.|rajono|rajonas|savivaldybė|savivaldybės|miesto|miestas|kaimas|kaimo|seniūnija|seniūnijos)$/

/** A letter or a digit: what a house number or a name must not run on into. */
const WORD = '[\\p{L}\\p{N}]'

/** An address and the place it is in, as the person gave them, and how a dataset's own address is matched to them. */
export type Address = {
  /** The street and house number, such as "Šilo g. 39", or a village's house, such as "Rukaičiai 4". */
  address: string
  /** The town, village or municipality, such as "Varėna". */
  place: string
  /** The Spinta filter finding the rows whose address holds both: case and the place's ending as the API has them. */
  filter: string
  /** Whether a dataset's address is this one: its house number not the start of another's (39 is not 39A nor 391). */
  holds: (written: string) => boolean
}

/**
 * An address and place from a call's arguments. The street keeps its case, as the address register writes it; the
 * place is matched by each word's stem, so "Varėna" finds the datasets' "Varėna" and "Varėnos m." alike.
 */
export function addressFrom(address: unknown, place: unknown): Address {
  const street = words(address, 'address', MAX_ADDRESS)
  if (street.includes(',')) {
    throw new ArgumentError(
      'address is the street and house number only, such as "Šilo g. 39"; the town goes in place',
    )
  }
  const town = words(place, 'place', MAX_PLACE)
  const stems = stemsOf(town)
  if (stems.length === 0) {
    throw new ArgumentError('place must name a town, village or municipality, such as "Varėna"')
  }
  const own = hyphened(capitalised(street))
  // A flat's address is its building's and the flat's number (3-44): the datasets write the hyphen with spaces round
  // it too (3 - 44), so the API is asked for the building, and the flat is matched here.
  const building = own.replace(FLAT, '$1')
  const filter = [building, ...stems].map((s) => `adresas.contains(${quoted(s)})`).join('&')
  const pattern = new RegExp(`(?<!${WORD})${escaped(own)}(?!${WORD})`, 'u')
  return { address: own, place: town, filter, holds: (written) => pattern.test(hyphened(written)) }
}

/** A house number's flat, at the end of an address: 3-44, 172-11A. */
const FLAT = /(\d\p{L}?)-[\p{L}\p{N}]+$/u

/** The text with every hyphen between a number and what follows written as the register writes it, without spaces. */
function hyphened(text: string): string {
  return text.replace(/(\d\p{L}?)\s*-\s*(?=[\p{L}\p{N}])/gu, '$1-')
}

/** The text as one line of words, checked: a quote or backslash dropped, as no address needs one. */
function words(value: unknown, name: string, max: number): string {
  if (typeof value !== 'string') throw new ArgumentError(`${name} must be text`)
  const text = value
    .replace(/["\\]/g, '')
    .split(SPACE)
    .filter((w) => w !== '')
    .join(' ')
  const length = [...text].length
  if (length < 2 || length > max) {
    throw new ArgumentError(`${name} must be 2 to ${max} characters`)
  }
  return text
}

/**
 * Each word of a place as the start every case of it shares: Lithuanian names change their ending, not their stem
 * (Varėna, Varėnos; Kaunas, Kauno; Šiauliai, Šiaulių). A short word is kept whole.
 */
function stemsOf(place: string): string[] {
  return place
    .split(' ')
    .filter((word) => !KIND_OF_PLACE.test(word.toLowerCase()))
    .map((word) => {
      const letters = [...capitalised(word)]
      const cut = letters.length >= 6 ? 2 : letters.length >= 4 ? 1 : 0
      return letters.slice(0, letters.length - cut).join('')
    })
}

function capitalised(text: string): string {
  const [first = '', ...rest] = [...text]
  return first.toLocaleUpperCase('lt') + rest.join('')
}

function escaped(text: string): string {
  // A hyphen is no syntax outside a class, and escaped it is an error in a Unicode pattern.
  return text.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&')
}

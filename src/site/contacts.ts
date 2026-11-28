const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g

/**
 * A phone: a "+" and 8 to 15 digits, or 9 to 16 from a leading 0, or a Lithuanian one written from its 8 (8 612
 * 34567), spaces, dots, hyphens or brackets between them. A unique number (4400-2840-5954), a cadastral number
 * (1101/0003:210) or a year reads otherwise and stays.
 */
const PHONE =
  /\+\d(?:[\s.()-]{0,2}\d){7,14}\b|\(?\b0(?:[\s.()-]{0,2}\d){8,15}\b|(?<![\w/:-])8(?:[\s.()-]{0,2}\d){8}(?![\w/:-])/g

/** A Lithuanian personal code: its sex and century, birth date, and four digits, written as one number. */
const PERSONAL_CODE =
  /(?<![\w/:-])[1-6]\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{4}(?![\w/:-])/g

/** Text people wrote, with the phones, e-mail addresses and personal codes they put in it removed. */
export function withoutContacts(text: string): string {
  return text
    .replace(EMAIL, '[email removed]')
    .replace(PERSONAL_CODE, '[personal code removed]')
    .replace(PHONE, '[phone removed]')
}

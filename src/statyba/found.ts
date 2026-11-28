/** How many results an answer holds, as its heading ends: all there are, or the first of more. */
export function howMany(count: number, complete: boolean): string {
  return complete ? `${count} found` : `${count} answered; there are more`
}

/** The one sentence a search that found nothing answers: what was searched, and whether every row was read. */
export function noneFound(what: string, complete: boolean): string {
  return complete ? `No ${what}.` : `No ${what} in the rows read; there are more.`
}

/** A yes-or-no value as the answer writes it. */
export function yesNo(value: boolean): string {
  return value ? 'yes' : 'no'
}

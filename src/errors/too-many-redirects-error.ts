import { ToolError } from '#errors/tool-error'

/** A redirect past the last one followed: a loop, or a chain no answer needs. */
export class TooManyRedirectsError extends ToolError {
  override name = 'TooManyRedirectsError'
  constructor(followed: number) {
    super(
      `the open-data API redirected the request more than ${followed} times, so it was given up`,
    )
  }
}

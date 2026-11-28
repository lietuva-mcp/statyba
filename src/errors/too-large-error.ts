import { ToolError } from '#errors/tool-error'

/** An answer past the size this server reads, so an answer cannot fill its memory. */
export class TooLargeError extends ToolError {
  override name = 'TooLargeError'
  constructor(limit: number) {
    super(
      `the open-data API's answer is larger than the ${limit / (1024 * 1024)} MB this server reads, so it was not read`,
    )
  }
}

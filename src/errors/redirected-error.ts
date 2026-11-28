import { ToolError } from '#errors/tool-error'

/** A redirect off the API's origin: following it would answer, as SSVA's data, something nobody asked for. */
export class RedirectedError extends ToolError {
  override name = 'RedirectedError'
  constructor() {
    super(
      'the open-data API redirected the request away from its own address, so it was not followed',
    )
  }
}

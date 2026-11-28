import { ToolError } from '#errors/tool-error'

export class UnreachableError extends ToolError {
  override name = 'UnreachableError'
  constructor(cause: string) {
    super(`the open-data API could not be reached (${cause})`)
  }
}

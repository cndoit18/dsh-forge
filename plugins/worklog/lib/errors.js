/** Stable user-facing error type for Worklog operations. */
export class WorklogError extends Error {
  /**
   * @param {string} code - stable machine-readable failure code.
   * @param {string} message - localized user-facing explanation.
   */
  constructor(code, message) {
    super(message)
    this.name = 'WorklogError'
    this.code = code
  }
}

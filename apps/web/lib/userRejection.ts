import { BaseError, UserRejectedRequestError } from "viem"

/** True when the user cancelled in the wallet (no message needed). */
export function isUserRejection(error: unknown): boolean {
  return error instanceof BaseError && !!error.walk((e) => e instanceof UserRejectedRequestError)
}

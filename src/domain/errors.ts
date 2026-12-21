export type DomainErrorCode =
  | "INVALID_INPUT"
  | "NOT_FOUND"
  | "UNSUPPORTED_CITY"
  | "OUT_OF_DELIVERY_AREA"
  | "RESTAURANT_CLOSED"
  | "DIET_CONFLICT"
  | "ALLERGEN_CONFLICT"
  | "CART_RESTAURANT_CONFLICT"
  | "CART_EMPTY"
  | "CONFIRMATION_INVALID"
  | "CONFIRMATION_EXPIRED"
  | "CONFIRMATION_USED"
  | "CART_CHANGED"
  | "HIGH_VALUE_CONFIRMATION_REQUIRED"
  | "CANNOT_CANCEL"
  | "CANNOT_REMEMBER";

/**
 * A business-rule failure. The message is written for the end user (and the
 * agent relaying it); `code` is stable so callers and tests can branch on it.
 */
export class DomainError extends Error {
  constructor(
    readonly code: DomainErrorCode,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "DomainError";
  }
}

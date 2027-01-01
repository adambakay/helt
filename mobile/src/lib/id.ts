const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

/**
 * Idempotency key matching the server's `[A-Za-z0-9_-]{1,64}`. Uniqueness only needs to hold
 * across one person's sessions, so a timestamp plus 12 random characters is ample.
 */
export function createId(prefix = "m"): string {
  let random = "";
  for (let i = 0; i < 12; i++) random += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  return `${prefix}_${Date.now().toString(36)}_${random}`;
}

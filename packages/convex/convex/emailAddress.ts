/** The email component's normalization: lowercase, NFC; trimmed here too. */
export function normalizeEmail(email: string) {
  return email.trim().toLowerCase().normalize("NFC");
}

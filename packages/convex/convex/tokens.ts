/** A URL-safe random secret of `bytes` random bytes. */
export function randomToken(bytes: number) {
  const data = crypto.getRandomValues(new Uint8Array(bytes))
  let binary = ""
  for (const byte of data) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
}

/** Hex SHA-256, for storing secrets only as hashes. */
export async function sha256(value: string) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value)
  )
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0")
  ).join("")
}

/** bcrypt only incorporates the first 72 UTF-8 bytes of a password. */
export function portalPasswordFitsBcrypt(password: string): boolean {
  return new TextEncoder().encode(password).byteLength <= 72;
}

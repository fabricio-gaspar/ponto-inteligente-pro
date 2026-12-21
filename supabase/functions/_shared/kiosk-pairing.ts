/** Generate an eight-digit pairing code using the platform's secure RNG. */
export function numericPairingCode(
  fill: (bytes: Uint8Array<ArrayBuffer>) => Uint8Array<ArrayBuffer> = (bytes) =>
    crypto.getRandomValues(bytes),
): string {
  let code = "";
  while (code.length < 8) {
    for (const value of fill(new Uint8Array(16))) {
      // Discard the incomplete final bucket so every digit is equally likely.
      if (value >= 250) continue;
      code += String(value % 10);
      if (code.length === 8) return code;
    }
  }
  return code;
}

export type ReferenceSource = "admin" | "punch";

export interface TemplateContext {
  organizationId: string;
  employeeId: string;
  referenceDigest: string;
  source: ReferenceSource;
}

export function validFaceVector(value: unknown): value is number[] {
  if (
    !Array.isArray(value) || value.length !== 512 ||
    value.some((item) =>
      typeof item !== "number" || !Number.isFinite(item) || Math.abs(item) > 1
    )
  ) return false;
  const norm = Math.sqrt(value.reduce((sum, item) => sum + item * item, 0));
  return Number.isFinite(norm) && norm >= 0.99 && norm <= 1.01;
}

export async function sha256String(value: string): Promise<string> {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return Array.from(
    new Uint8Array(bytes),
    (byte) => byte.toString(16).padStart(2, "0"),
  ).join("");
}

function asBase64(bytes: Uint8Array): string {
  return btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""));
}

function fromBase64(value: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(value), (character) => character.charCodeAt(0));
}

function additionalData(context: TemplateContext): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(JSON.stringify([
    "uniface-template-v1",
    context.organizationId,
    context.employeeId,
    context.referenceDigest,
    context.source,
  ]));
}

async function importKey(secret: string): Promise<CryptoKey> {
  if (!/^[0-9a-f]{64}$/i.test(secret)) {
    throw new Error("Chave biométrica indisponível.");
  }
  const bytes = Uint8Array.from(
    secret.match(/../g)!,
    (pair) => Number.parseInt(pair, 16),
  );
  return crypto.subtle.importKey("raw", bytes, "AES-GCM", false, [
    "encrypt",
    "decrypt",
  ]);
}

export async function encryptFaceVector(
  vector: number[],
  secret: string,
  context: TemplateContext,
): Promise<string> {
  if (!validFaceVector(vector)) throw new Error("Referência facial inválida.");
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: additionalData(context) },
    await importKey(secret),
    new TextEncoder().encode(JSON.stringify(vector)),
  );
  return `v1.${asBase64(iv)}.${asBase64(new Uint8Array(encrypted))}`;
}

export async function decryptFaceVector(
  value: string,
  secret: string,
  context: TemplateContext,
): Promise<number[]> {
  const parts = value.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") {
    throw new Error("Referência facial inválida.");
  }
  const iv = fromBase64(parts[1]);
  if (iv.length !== 12) throw new Error("Referência facial inválida.");
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv, additionalData: additionalData(context) },
    await importKey(secret),
    fromBase64(parts[2]),
  );
  const vector: unknown = JSON.parse(new TextDecoder().decode(plain));
  if (!validFaceVector(vector)) throw new Error("Referência facial inválida.");
  return vector;
}

/** Compare exact origins. Browser CORS is not an authentication mechanism. */
export function configuredOrigins(value: string | undefined): string[] {
  return (value || "").split(",").map((entry) =>
    entry.trim().replace(/\/$/, "")
  )
    .filter((entry) => {
      try {
        const url = new URL(entry);
        return (url.protocol === "https:" || (url.protocol === "http:" &&
          (url.hostname === "localhost" || url.hostname === "127.0.0.1"))) &&
          url.origin === entry;
      } catch {
        return false;
      }
    });
}

export function allowedOrigin(
  origin: string | null,
  configured: string[],
): boolean {
  return origin === null || configured.includes(origin);
}

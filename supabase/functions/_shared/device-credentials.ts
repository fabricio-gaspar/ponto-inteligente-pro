const TERMINAL_COOKIE = "__Host-ponto-terminal";
function cookieValue(req: Request): string | null {
  const entry = req.headers.get("cookie")?.split(";").map((part) => part.trim())
    .find((part) => part.startsWith(`${TERMINAL_COOKIE}=`));
  return entry ? entry.slice(TERMINAL_COOKIE.length + 1) : null;
}
export function hasTerminalCookie(req: Request): boolean {
  return cookieValue(req) !== null;
}
/** Defense in depth for browser cookies; credential and tenant checks still apply. */
export function isForeignBrowserDeviceRequest(req: Request): boolean {
  // Explicit device headers take precedence over cookies in readDeviceCredentials.
  if (req.headers.has("x-device-id") || req.headers.has("x-device-secret")) {
    return false;
  }
  const site = req.headers.get("sec-fetch-site")?.toLowerCase();
  return hasTerminalCookie(req) && !!site && site !== "same-origin" &&
    site !== "none";
}
export function hasDeviceCredentials(req: Request): boolean {
  return req.headers.has("x-device-id") || req.headers.has("x-device-secret") ||
    cookieValue(req) !== null;
}
export function readDeviceCredentials(
  req: Request,
): { publicId: string; secret: string } | null {
  let publicId: string | undefined;
  let secret: string | undefined;
  if (req.headers.has("x-device-id") || req.headers.has("x-device-secret")) {
    publicId = req.headers.get("x-device-id") || undefined;
    secret = req.headers.get("x-device-secret") || undefined;
  } else {
    const pieces = cookieValue(req)?.split(".");
    if (pieces?.length === 2) [publicId, secret] = pieces;
  }
  if (
    !publicId || !secret || !/^[0-9a-f-]{36}$/i.test(publicId) ||
    !/^[0-9a-f]{64}$/.test(secret)
  ) return null;
  return { publicId, secret };
}

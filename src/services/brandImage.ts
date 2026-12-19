/** Only embedded raster images are accepted for branding. */
export function safeBrandImage(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 1_500_000) return null;
  const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match) return null;
  try {
    const header = atob(match[2].slice(0, 24));
    const valid = match[1] === 'png' ? header.startsWith('\x89PNG\r\n\x1a\n')
      : match[1] === 'jpeg' ? header.startsWith('\xff\xd8\xff')
      : header.startsWith('RIFF') && header.slice(8, 12) === 'WEBP';
    return valid ? value : null;
  } catch { return null; }
}

export function isBrandImageFile(file: File): boolean {
  return ['image/png', 'image/jpeg', 'image/webp'].includes(file.type);
}

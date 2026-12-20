import { defaultAppearance } from '@/hooks/useAppearanceConfig';

/** Preserve the configured hue while keeping white controls and clock marks legible. */
export function kioskAccent(primary: string): string | undefined {
  if (primary === defaultAppearance.primaryColor) return undefined;
  const match = /^(\d{1,3}) (\d{1,3})% (\d{1,3})%$/.exec(primary);
  if (!match) return undefined;
  const hue = Number(match[1]);
  const saturation = Number(match[2]);
  let lightness = Number(match[3]);
  if (hue > 360 || saturation > 100 || lightness > 100) return undefined;
  const luminance = (light: number) => {
    const s = saturation / 100; const l = light / 100;
    const channel = (n: number) => {
      const k = (n + hue / 30) % 12;
      const raw = l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
      return raw <= 0.04045 ? raw / 12.92 : ((raw + 0.055) / 1.055) ** 2.4;
    };
    return .2126 * channel(0) + .7152 * channel(8) + .0722 * channel(4);
  };
  while (lightness > 0 && luminance(lightness) > .183) lightness -= 1;
  return `hsl(${hue} ${saturation}% ${lightness}%)`;
}

/** #RRGGBB or #RRGGBBAA → [r, g, b, a(0..1)] */
function parseHex(hex: string): [number, number, number, number] {
  const m = /^#([0-9a-fA-F]{6})([0-9a-fA-F]{2})?$/.exec(hex);
  if (!m) throw new Error(`Not a #RRGGBB(AA) color: "${hex}"`);
  const rgb = m[1];
  const a = m[2] ? parseInt(m[2], 16) / 255 : 1;
  return [
    parseInt(rgb.slice(0, 2), 16),
    parseInt(rgb.slice(2, 4), 16),
    parseInt(rgb.slice(4, 6), 16),
    a,
  ];
}

function toHex(rgb: number[]): string {
  return (
    "#" +
    rgb
      .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0"))
      .join("")
  );
}

/** Color with alpha → opaque #rrggbb drawn over an opaque background */
export function flattenOver(color: string, background: string): string {
  const [r, g, b, a] = parseHex(color);
  const [br, bg, bb, ba] = parseHex(background);
  if (ba !== 1) throw new Error(`Background must be opaque: "${background}"`);
  return toHex([r * a + br * (1 - a), g * a + bg * (1 - a), b * a + bb * (1 - a)]);
}

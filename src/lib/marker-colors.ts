/**
 * The colours an advance marker can wear.
 *
 * Six samples so the form is not a wall of swatches, plus any colour from the
 * device's own picker. Plain red is not a sample: red already means overdue and
 * "not covered" in Pondex, and a red marker would read as a warning.
 *
 * One stored hex makes three colours on screen, mixed by the browser against
 * the theme so they work in light AND dark mode: a pale row tint, a border, and
 * a text colour pulled toward the page's own text colour so it stays readable
 * whatever hex the Admin picked.
 */

export const MARKER_SAMPLES = [
  { name: 'Blue', hex: '#2563eb' },
  { name: 'Teal', hex: '#0d9488' },
  { name: 'Green', hex: '#16a34a' },
  { name: 'Amber', hex: '#d97706' },
  { name: 'Violet', hex: '#7c3aed' },
  { name: 'Pink', hex: '#db2777' },
] as const

export const DEFAULT_MARKER_HEX = MARKER_SAMPLES[0].hex

export function isMarkerHex(value: string): boolean {
  return /^#[0-9a-f]{6}$/.test(value)
}

export function markerColorName(hex: string): string {
  return MARKER_SAMPLES.find((sample) => sample.hex === hex)?.name ?? `Custom ${hex.toUpperCase()}`
}

export type MarkerTones = { dot: string; tint: string; line: string; ink: string }

export function markerTones(hex: string): MarkerTones {
  return {
    dot: hex,
    tint: `color-mix(in oklab, ${hex} 9%, var(--card))`,
    line: `color-mix(in oklab, ${hex} 32%, transparent)`,
    ink: `color-mix(in oklab, ${hex} 62%, var(--foreground))`,
  }
}

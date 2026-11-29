/**
 * Illustrations switched from colour pictures to black-and-white line drawings on 29 Nov 2026
 * (live at about 13:27 Danish time; a few minutes' margin so nothing old slips through). Every
 * image key ends in its creation time in base 36, and newer keys also carry "-line-".
 */
export const LINE_STYLE_SINCE = Date.parse('2026-11-29T12:32:00Z')

export function isLineDrawing(url: string | null | undefined): boolean {
  if (!url) return false
  if (url.includes('-line-')) return true
  const m = /-([0-9a-z]+)\.jpg$/i.exec(url)
  const made = m ? parseInt(m[1], 36) : NaN
  return Number.isFinite(made) && made >= LINE_STYLE_SINCE
}

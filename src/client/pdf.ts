import type { SavedSet } from '../shared/domain'
import { type FontBytes, pointTablePdf,
  substitutePdf,
  cardPdf, studentPdf, teacherPdf } from '../shared/pdfcore'

let fonts: Promise<FontBytes> | null = null
function loadFonts(): Promise<FontBytes> {
  fonts ??= Promise.all([
    fetch('/fonts/LiberationSans-Regular.ttf').then((r) => r.arrayBuffer()),
    fetch('/fonts/LiberationSans-Bold.ttf').then((r) => r.arrayBuffer()),
  ]).then(([regular, bold]) => ({ regular, bold }))
  return fonts
}

/** Fetches the illustrations used in a set (JPEG bytes by URL). */
export async function loadImages(s: SavedSet): Promise<Map<string, Uint8Array>> {
  const urls = [...new Set(s.tasks.map((t) => t.illustration).filter((u): u is string => Boolean(u)))]
  const out = new Map<string, Uint8Array>()
  await Promise.all(
    urls.map(async (u) => {
      try {
        const r = await fetch(u)
        if (r.ok) out.set(u, new Uint8Array(await r.arrayBuffer()))
      } catch {
        /* skip pictures that cannot be fetched */
      }
    }),
  )
  return out
}

export const buildStudentPdf = async (s: SavedSet, qrPng?: Uint8Array, withPictures = true) =>
  studentPdf(s, await loadFonts(), { qrPng, images: withPictures ? await loadImages(s) : undefined })
export const buildTeacherPdf = async (s: SavedSet) => teacherPdf(s, await loadFonts())
export const buildPointTablePdf = async (s: SavedSet) => pointTablePdf(s, await loadFonts())
export const buildSubstitutePdf = async (s: SavedSet) => substitutePdf(s, await loadFonts())
export const buildCardPdf = async (c: import('../shared/cards').Card) => cardPdf(c, await loadFonts())

/**
 * Plain file names: some systems refuse "·" and "–", and Chrome falls back to "download" for names
 * like "4. kl..pdf" (dots right before the extension), which titles such as "… 3. og 4. kl." produce.
 */
export function safeFilename(name: string): string {
  const m = /^(.*?)(\.[a-z0-9]+)$/i.exec(name)
  const base = (m ? m[1] : name)
    .replace(/[·•–—]/g, '-')
    .replace(/[\\/:*?"<>|%~]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/(- )+/g, '- ')
    .replace(/\.{2,}/g, '.')
    .replace(/[.\s-]+$/, '')
    .trim()
  return `${base || 'Opgavesaet'}${m ? m[2] : ''}`
}

export function downloadPdf(bytes: Uint8Array, filename: string) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' }))
  const a = document.createElement('a')
  a.href = url
  // plain punctuation in file names: some systems refuse "·" and "–" and fall back to "download"
  a.download = safeFilename(filename)
  document.body.append(a)
  a.click()
  // keep the link a moment: removing it at once sometimes makes Chrome forget the file name
  setTimeout(() => a.remove(), 2000)
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export const buildVisualTasksPdf = async (
  title: string,
  tasks: { task: import('../shared/domain').Task; remember?: { heading: string; text: string; example: string; visual?: import('../shared/visuals').Visual } }[],
) => (await import('../shared/pdfcore')).visualTasksPdf(title, tasks, await loadFonts())

import type { Config, Context } from '@netlify/functions'
import { getImage } from './_lib/images'

/** Serves stored illustrations. Public (student pages and PDFs use them); keys are unguessable. */
export default async (_req: Request, context: Context): Promise<Response> => {
  const key = context.params?.key ?? ''
  if (!/^[A-Za-z0-9_-]+\.jpg$/.test(key)) return new Response('Not found', { status: 404 })
  const bytes = await getImage(key)
  if (!bytes) return new Response('Not found', { status: 404 })
  return new Response(bytes as unknown as BodyInit, {
    headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=31536000, immutable' },
  })
}

export const config: Config = { path: '/api/img/:key' }

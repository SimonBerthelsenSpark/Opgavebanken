/**
 * Runs the Netlify Functions on a plain Node server (port 8787) for local work without the Netlify
 * CLI, e.g. offline or in CI. Vite proxies /api to it (see vite.config.ts). Usage:
 *   npx tsx --env-file=.env scripts/local-api.ts
 */
import { createServer } from 'node:http'
import adminStats from '../netlify/functions/admin-stats.mts'
import card from '../netlify/functions/card.mts'
import generate from '../netlify/functions/generate.mts'
import illustrate from '../netlify/functions/illustrate.mts'
import img from '../netlify/functions/img.mts'
import plan from '../netlify/functions/plan.mts'

const routes: Record<string, (req: Request) => Promise<Response>> = { '/api/plan': plan, '/api/generate': generate, '/api/admin-stats': adminStats, '/api/illustrate': illustrate, '/api/card': card }

createServer(async (req, res) => {
  const path = req.url?.split('?')[0] ?? ''
  if (path.startsWith('/api/img/')) {
    const response = await img(new Request(`http://localhost${req.url}`), { params: { key: path.slice(9) } } as never)
    res.writeHead(response.status, Object.fromEntries(response.headers))
    res.end(Buffer.from(await response.arrayBuffer()))
    return
  }
  const fn = routes[path]
  if (!fn) {
    res.writeHead(404).end()
    return
  }
  const chunks: Buffer[] = []
  for await (const c of req) chunks.push(c as Buffer)
  const request = new Request(`http://localhost${req.url}`, {
    method: req.method,
    headers: req.headers as Record<string, string>,
    body: req.method === 'POST' ? Buffer.concat(chunks) : undefined,
  })
  const response = await fn(request)
  res.writeHead(response.status, Object.fromEntries(response.headers))
  res.end(Buffer.from(await response.arrayBuffer()))
}).listen(8787, '127.0.0.1', () => console.log('Local API on http://127.0.0.1:8787'))

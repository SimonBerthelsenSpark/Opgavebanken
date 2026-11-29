import type { Config } from '@netlify/functions'
import { z } from 'zod'
import { isAdminEmail } from '../../src/shared/admin'
import { requireUser } from './_lib/auth'
import { guard } from './_lib/guard'
import { handler, streamJson } from './_lib/http'
import { generateImage, imagePrompt, putImage } from './_lib/images'

const bodySchema = z.object({
  taskId: z.string().min(1).max(80).regex(/^[A-Za-z0-9_-]+$/),
  title: z.string().min(1).max(200),
  intro: z.string().max(3000),
  topic: z.string().max(120),
  area: z.string().max(80),
  grade: z.number().int().min(1).max(12),
})

/** Makes an illustration for a task in the house style and stores it; returns its public URL. */
export default handler(async (req, body) => {
  const user = await requireUser(req)
  const input = bodySchema.parse(body)
  await guard(user.uid, `img-${input.taskId}-${Date.now()}`, { admin: isAdminEmail(user.email), kind: 'image' })
  return streamJson(async () => {
    const bytes = await generateImage(imagePrompt(input), Number(process.env.FUNCTION_BUDGET_MS ?? 55_000) - 3000)
    const key = `${input.taskId}-line-${Date.now().toString(36)}.jpg`
    await putImage(key, bytes)
    return { url: `/api/img/${key}` }
  })
})

export const config: Config = { path: '/api/illustrate' }

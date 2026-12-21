import type { Config } from '@netlify/functions'
import { isAdminEmail } from '../../src/shared/admin'
import { type CardContent, cardContentSchema, type CardRequest, cardRequestSchema, checkCard } from '../../src/shared/cards'
import { requireUser } from './_lib/auth'
import { guard } from './_lib/guard'
import { handler, streamJson } from './_lib/http'
import { type Msg, structuredCall } from './_lib/openai'
import { cardPrompt, repairPrompt } from './_lib/prompts'
import { cardJsonSchema } from './_lib/schemas'

const BUDGET_MS = Number(process.env.FUNCTION_BUDGET_MS ?? 55_000)

/** Makes a tankekort for one topic, checks every calculation, and repairs once if needed. */
export default handler(async (req, body) => {
  const started = Date.now()
  const user = await requireUser(req)
  const input = cardRequestSchema.parse(body)
  await guard(user.uid, `card-${input.requestId}`, { admin: isAdminEmail(user.email) })
  return streamJson(() => make(input, started))
})

function evaluate(raw: unknown): { card: CardContent | null; problems: string[]; checked: number } {
  const r = raw as Record<string, any>
  const candidate = {
    ...r,
    figure: r?.figure
      ? { ...r.figure, shapes: (r.figure.shapes ?? []).map((s: any) => ({ ...s, points: (s.points ?? []).map((p: number[]) => [Number(p?.[0]) || 0, Number(p?.[1]) || 0]) })) }
      : null,
  }
  const parsed = cardContentSchema.safeParse(candidate)
  if (!parsed.success)
    return {
      card: null,
      checked: 0,
      problems: [`Ugyldige felter: ${parsed.error.issues.slice(0, 4).map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`],
    }
  const { issues, checked } = checkCard(parsed.data)
  return { card: parsed.data, checked, problems: issues.filter((i) => i.level === 'error').map((i) => i.message) }
}

async function make(input: CardRequest, started: number) {
  const { system, user } = cardPrompt(input)
  const messages: Msg[] = [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ]
  const first = await structuredCall<unknown>({ name: 'card', schema: cardJsonSchema, messages, timeoutMs: BUDGET_MS - 2000 })
  let result = evaluate(first)
  const remaining = BUDGET_MS - (Date.now() - started)
  if (result.problems.length && remaining > 20_000) {
    try {
      const second = await structuredCall<unknown>({
        name: 'card',
        schema: cardJsonSchema,
        messages: [...messages, { role: 'assistant', content: JSON.stringify(first) }, { role: 'user', content: repairPrompt(result.problems.join('\n')) }],
        timeoutMs: remaining - 1500,
      })
      const retry = evaluate(second)
      if (retry.card && (!result.card || retry.problems.length <= result.problems.length)) result = retry
    } catch (e) {
      console.warn('Card repair failed', e)
    }
  }
  if (!result.card) throw Object.assign(new Error('Tankekortet kunne ikke laves korrekt. Prøv igen.'), { status: 422 })
  return { card: result.card, checked: result.checked, problems: result.problems }
}

export const config: Config = { path: '/api/card' }

import { getStore } from '@netlify/blobs'
import { AiError } from './openai'

/** Test AI: a small placeholder JPEG, so the whole flow (storage, PDF, Word) can be tested without a key. */
const MOCK_JPEG = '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tTvNXkTKW0YhiLR5G9uSVbsQowcdn/Pz+xsbrU72KysoGnuJm2pGvUn+g7kngDmvofw3oNv4a0SHTbdvM2ZaSUqFMjnqxx+Q64AAycVlVlZWLpq7uatFFFch0BRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAV4z41+Gtxo/2jVNIHnacvztDkmSAc5/3lHrnIB56Fq9moqozcXoTKKkfLdFe5+Jfhpo+vzSXcDNp97K255YxuRycZLIT14PQjkknNcFqXwo8SWc2LNINQjZm2tHKEYAdCwfGCfQE9Dz69UakWYODRxNFav/CL+If+gDqf/gJJ/hU9n4K8TX0xih0S8Vgu7M8fkrj6vgZ56davmXcmzMOrFjY3Wp3sVlZQNPcTNtSNepP9B3JPAHNegaR8Hb6bZJq+oRWyHYxhgHmPj+JSTgKR0yNw/Ln0fQfDel+GrQ2+m2/l78GWRjueQgYyT+fAwBk4AzWcqqWxapt7mH4E8CL4VWW7u5ln1GZTGTGT5caZBwM4yTgEkj2HcnsaKK5W23dm6VtEFFFFIYUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUVw1FeV/aP938f+Ad/1L+9+B3NFcNRR/aP938f+AH1L+9+B3NFcNRR/aP938f+AH1L+9+B3NFcNRR/aP8Ad/H/AIAfUv734Hc0Vw1FH9o/3fx/4AfUv734Hc0Vw1FH9o/3fx/4AfUv734Hc0Vw1FH9o/3fx/4AfUv734Hc0Vw1FH9o/wB38f8AgB9S/vfgdzRXDUUf2j/d/H/gB9S/vfgdzRXDUUf2j/d/H/gB9S/vfgdzRXDUUf2j/d/H/gB9S/vfgdzRXDUUf2j/AHfx/wCAH1L+9+B3NFcNRR/aP938f+AH1L+9+B3NFcNRR/aP938f+AH1L+9+B3NFcNRR/aP938f+AH1L+9+B3NFcNRR/aP8Ad/H/AIAfUv734Hc0Vw1FH9o/3fx/4AfUv734Hc0Vw1FH9o/3fx/4AfUv734Hc0Vw1FH9o/3fx/4AfUv734BRRRXlHeFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFAH/9k='

const AGE: [number, string][] = [
  [3, 'young children aged 6–9'],
  [6, 'children aged 10–12'],
  [9, 'teenagers aged 13–15'],
  [12, 'older teenagers aged 16–19 (upper secondary school)'],
]

/**
 * The house style: our own, not anybody else's. Bold ink lines, flat vivid colour and a saffron
 * "marker stroke" running through every picture, matching the AImforA palette.
 */
export function imagePrompt(t: { title: string; intro: string; topic: string; area: string; grade: number }): string {
  const age = AGE.find(([g]) => t.grade <= g)?.[1] ?? AGE[3][1]
  const text = `${t.title}. ${t.intro}`.replace(/\\[a-z]+\{([^{}]*)\}\{([^{}]*)\}/g, '$1/$2').replace(/\s+/g, ' ').slice(0, 600)
  return [
    'Create a bold, bright editorial illustration for a Danish school maths task.',
    'Style: confident hand-inked outlines in deep navy (#1E2B3A), flat vivid colour fields, a warm saffron-yellow (#ECA53E) brush stroke sweeping behind the main subject like a highlighter mark, a few cheerful accent colours (teal, coral, leaf green), subtle paper grain, lots of clean white space around the scene. Modern Scandinavian picture-book feel: energetic, warm and playful, strong contrast.',
    `Show the everyday situation in this task (written in Danish): «${text}». If the task is abstract, show a playful visual metaphor for the topic "${t.topic}" (${t.area}) instead, e.g. a balance scale for equations or dice for probability.`,
    `People, if any: ${age}, diverse, friendly, Danish everyday settings.`,
    'Absolutely no text, letters, digits, numbers, labels, formulas, speech bubbles, logos or brand names anywhere in the image. Do not show measurements or the answer.',
    'Wide 3:2 composition, subject centred, white background at the edges.',
  ].join('\n')
}

export async function generateImage(prompt: string, timeoutMs: number): Promise<Uint8Array> {
  if (process.env.MOCK_AI === '1') return Uint8Array.from(Buffer.from(MOCK_JPEG, 'base64'))
  const key = process.env.OPENAI_API_KEY
  if (!key) throw new AiError('OPENAI_API_KEY mangler på serveren.', 500)
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetch('https://api.openai.com/v1/images/generations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model: process.env.OPENAI_IMAGE_MODEL || 'gpt-image-2.6-flare',
        prompt,
        size: '1536x1024',
        quality: process.env.OPENAI_IMAGE_QUALITY || 'medium',
        output_format: 'jpeg',
        output_compression: 82,
        n: 1,
      }),
      signal: ctrl.signal,
    })
    const json = (await res.json().catch(() => null)) as { data?: { b64_json?: string }[]; error?: { message?: string } } | null
    if (!res.ok) {
      console.error('OpenAI image error', res.status, json?.error?.message)
      if (res.status === 429) throw new AiError('OpenAI har travlt eller kvoten er brugt. Prøv igen om lidt.', 429)
      if (res.status === 400) throw new AiError('Billedet blev afvist af OpenAI. Prøv en anden opgave.', 422)
      throw new AiError(`OpenAI afviste billedet (${res.status}).`)
    }
    const b64 = json?.data?.[0]?.b64_json
    if (!b64) throw new AiError('OpenAI sendte intet billede.')
    return Uint8Array.from(Buffer.from(b64, 'base64'))
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw new AiError('Billedet tog for lang tid. Prøv igen.', 504)
    throw e
  } finally {
    clearTimeout(timer)
  }
}

const memory = new Map<string, Uint8Array>()

/** Illustrations live in Netlify Blobs (in memory outside Netlify, e.g. tests). */
export async function putImage(key: string, bytes: Uint8Array): Promise<void> {
  try {
    await getStore('illustrations').set(key, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer)
  } catch {
    memory.set(key, bytes)
  }
}

export async function getImage(key: string): Promise<Uint8Array | null> {
  try {
    const v = await getStore('illustrations').get(key, { type: 'arrayBuffer' })
    return v ? new Uint8Array(v) : null
  } catch {
    return memory.get(key) ?? null
  }
}

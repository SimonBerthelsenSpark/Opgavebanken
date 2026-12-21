import { AREAS, DIFFICULTIES } from '../../../src/shared/domain'
import { LEVEL_KEYS } from '../../../src/shared/levels'
import { VISUAL_KINDS } from '../../../src/shared/visuals'

/** JSON Schemas for OpenAI Structured Outputs (strict mode: every key required, no extra keys). */

const str = { type: 'string' }
const int = { type: 'integer' }
const num = { type: 'number' }
const bool = { type: 'boolean' }
const obj = (properties: Record<string, unknown>) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
})
const arr = (items: unknown) => ({ type: 'array', items })

export const planJsonSchema = obj({
  fit: obj({
    status: { type: 'string', enum: ['passer', 'for_svaert', 'for_let', 'uklart'] },
    explanation: str,
    suggestedLevels: arr({ type: 'string', enum: LEVEL_KEYS }),
  }),
  items: arr(
    obj({
      title: str,
      angle: str,
      difficulty: { type: 'string', enum: [...DIFFICULTIES] },
      area: { type: 'string', enum: [...AREAS] },
      topic: str,
      needsFigure: bool,
    }),
  ),
})

const shape = obj({
  kind: { type: 'string', enum: ['polygon', 'circle', 'segment', 'function', 'point'] },
  expression: str,
  points: arr(arr(num)),
  radius: num,
  sideLabels: arr(str),
  rightAngles: arr(int),
  dashed: bool,
  label: str,
})

const axes = obj({ xMin: num, xMax: num, yMin: num, yMax: num, xStep: num, yStep: num, xLabel: str, yLabel: str })

const figure = obj({
  unit: str,
  grid: bool,
  axes: { anyOf: [axes, { type: 'null' }] },
  shapes: arr(shape),
  caption: str,
})

const part = obj({
  question: str,
  answer: str,
  solution: str,
  points: int,
  criteria: arr(obj({ points: int, description: str })),
  check: obj({
    expression: str,
    value: { type: ['number', 'null'] },
    unit: str,
  }),
})

export const tasksJsonSchema = obj({
  tasks: arr(
    obj({
      title: str,
      intro: str,
      figure: { anyOf: [figure, { type: 'null' }] },
      parts: arr(part),
      area: { type: 'string', enum: [...AREAS] },
      topic: str,
      difficulty: { type: 'string', enum: [...DIFFICULTIES] },
      minutes: int,
    }),
  ),
})

const check = obj({ expression: str, value: { type: ['number', 'null'] }, unit: str })

export const cardJsonSchema = obj({
  title: str,
  definition: str,
  keywords: arr(str),
  boxes: arr(obj({ heading: str, text: str, example: str, check, visual: obj({ kind: { type: 'string', enum: [...VISUAL_KINDS] }, a: num, b: num, c: num, values: arr(num), labels: arr(str) }) })),
  pitfalls: arr(str),
  tryIt: arr(obj({ question: str, answer: str, check })),
  figure: { anyOf: [figure, { type: 'null' }] },
})

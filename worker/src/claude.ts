/**
 * Calls Claude with the user's own Anthropic key. Model is fixed to Claude Sonnet 5.5.
 * Server-side fallbacks are on: if Sonnet 5.5's safety classifier declines a request,
 * the API retries it on a fallback model instead of returning a refusal.
 */
import Anthropic from '@anthropic-ai/sdk'
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod'
import { z } from 'zod'

export const MODEL = 'claude-sonnet-5-5'

export class Refused extends Error {}

const Nutrition = z.object({
  name: z.string().describe('食物名稱，繁體中文，多樣食物用頓號分開'),
  unit: z.string().describe('這些營養數字對應的份量，例如「1 份」、「100 g」'),
  protein: z.number().describe('蛋白質 g'),
  carbs: z.number().describe('碳水化合物 g'),
  fat: z.number().describe('脂肪 g'),
  kcal: z.number().describe('熱量 kcal'),
  note: z.string().describe('一句話說明估算的不確定處，繁體中文'),
})

const Advice = z.object({
  tips: z.array(z.string()).describe('2 到 3 點具體建議，每點一句，繁體中文'),
})

const PlanWeek = z.object({
  days: z.array(
    z.object({
      day: z.number().describe('DAY 幾'),
      date: z.string().describe('那一天的日期，例如 12/14；沒寫就空字串'),
      lifts: z.array(
        z.object({
          row: z.number().describe('這個動作在試算表的列號（每行開頭的 R 後面那個數字）'),
          name: z.string().describe('動作名稱，照原文'),
          weight: z.string().describe('重量欄，照原文，例如 50 - 50 - 45、BW、-9'),
          reps: z.string().describe('次數欄，照原文'),
          sets: z.string().describe('組數欄，照原文'),
        }),
      ),
    }),
  ),
})
export type PlanWeek = z.infer<typeof PlanWeek>

export type Nutrition = z.infer<typeof Nutrition>
export type Advice = z.infer<typeof Advice>

type Image = { data: string; mediaType: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif' }

const img = (i: Image) =>
  ({ type: 'image', source: { type: 'base64', media_type: i.mediaType, data: i.data } }) as const

async function ask<T extends z.ZodType>(
  apiKey: string,
  schema: T,
  content: Anthropic.Beta.BetaContentBlockParam[],
): Promise<z.infer<T>> {
  const client = new Anthropic({ apiKey })
  const msg = await client.beta.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'medium', format: betaZodOutputFormat(schema) },
    messages: [{ role: 'user', content }],
  })
  if (msg.stop_reason === 'refusal') throw new Refused('refusal')
  if (msg.parsed_output == null) throw new Error('no-output')
  return msg.parsed_output as z.infer<T>
}

export function estimateMeal(apiKey: string, images: Image[]): Promise<Nutrition> {
  return ask(apiKey, Nutrition, [
    ...images.map(img),
    {
      type: 'text',
      text: `這${images.length > 1 ? ` ${images.length} 張` : ''}是同一餐的照片。估算整餐的營養：蛋白質、碳水、脂肪（公克）和熱量（大卡）。同一樣食物出現在多張照片裡只算一次。看不清楚的部分用台灣常見份量估計。`,
    },
  ])
}

export function readLabel(apiKey: string, image: Image): Promise<Nutrition> {
  return ask(apiKey, Nutrition, [
    img(image),
    {
      type: 'text',
      text: '這是食品包裝上的營養標示。讀出產品名稱、每一份的份量，以及每一份的蛋白質、碳水、脂肪和熱量。只照標示上的數字，不要自己估。',
    },
  ])
}

export function checkForm(
  apiKey: string,
  frames: string[],
  lift: string,
  set: string,
): Promise<Advice> {
  return ask(apiKey, Advice, [
    ...frames.map((data) => img({ data, mediaType: 'image/jpeg' })),
    {
      type: 'text',
      text: `這 ${frames.length} 張是同一組「${lift}」的錄影截圖，照時間順序從頭到尾平均截取。${set}\n從畫面看得到的地方給 2 到 3 點動作建議，例如槓鈴路徑、關節角度、身體穩定、整組前後動作有沒有走樣。看不出來的就不要猜。`,
    },
  ])
}

/** Reads one week block of the program tab, given as numbered lines, into days and lifts. */
export function readPlan(apiKey: string, week: string, lines: string): Promise<PlanWeek> {
  return ask(apiKey, PlanWeek, [
    {
      type: 'text',
      text: `下面是一份重訓課表的「${week}」，每行是試算表的一列，格式是「R列號: 儲存格 | 儲存格 | …」。\n找出每一天（DAY 1 到 DAY 7）和那一天的每個動作。體重列、欄位標題列、每週回顧和空白列都不是動作。重量、次數、組數照原文抄，不要換算。\n\n${lines}`,
    },
  ])
}

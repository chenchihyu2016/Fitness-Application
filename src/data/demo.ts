/**
 * Demo data from the design (W4 · DAY 3). Used until the app reads the user's own sheet.
 */
import type { Food, WeekPlan } from './types'

export const DEMO_PLAN: WeekPlan = {
  week: 'W4',
  range: '12/14 – 12/20',
  days: [
    { day: 1, date: '12/14', lifts: [] },
    {
      day: 3,
      date: '12/16',
      lifts: [
        {
          name: '肩關節內外轉',
          plan: '課表 2 kg · 10–15 下 × 2 組',
          w: [2, 2],
          r: [12, 12],
          rest: 60,
          last: { date: '12/9', w: [2, 2], r: [12, 10] },
        },
        {
          name: '槓鈴划船',
          plan: '課表 50 - 50 - 45 kg · 10 下 × 3 組',
          w: [50, 50, 45],
          r: [10, 10, 10],
          rest: 150,
          last: { date: '12/9', w: [47.5, 47.5, 45], r: [10, 10, 10] },
        },
        {
          name: '中立握滑輪下拉',
          plan: '課表 自體重 · 10 - 10 - 6+4 下 × 3 組',
          w: [0, 0, 0],
          r: [10, 10, 10],
          bw: true,
          rest: 120,
          last: { date: '12/9', w: [0, 0, 0], r: [10, 8, 6] },
        },
        {
          name: '槓鈴胸推',
          plan: '課表 70 kg · 5 下 × 1 組',
          w: [70],
          r: [5],
          rest: 180,
          last: { date: '12/9', w: [67.5], r: [5] },
        },
        {
          name: '槓鈴胸推',
          plan: '課表 60 - 62.5 - 62.5 - 62.5 kg · 5 下 × 4 組',
          w: [60, 62.5, 62.5, 62.5],
          r: [5, 5, 5, 5],
          rest: 150,
          last: { date: '12/9', w: [60, 60, 62.5, 62.5], r: [5, 5, 5, 4] },
        },
        {
          name: '臉拉',
          plan: '課表 27 - 32 - 32 kg · 12 下 × 3 組',
          w: [27, 32, 32],
          r: [12, 12, 12],
          rest: 75,
          last: null,
        },
        {
          name: '單邊前鋸肌訓練',
          plan: '課表 10 kg × 2 · 10 - 12 - 12 下 × 3 組',
          w: [10, 10, 10],
          r: [10, 12, 12],
          rest: 75,
          last: { date: '12/2', w: [10, 10, 10], r: [10, 10, 12] },
        },
      ],
    },
    { day: 4, date: '12/17', lifts: [] },
    { day: 6, date: '12/19', lifts: [] },
  ],
}

/** One food per row, nutrition per serving. The real list lives in the 常吃餐點 tab. */
export const DEMO_SAVED: Food[] = [
  { name: '香蕉', unit: '1 根', p: 1, c: 27, f: 0, k: 105 },
  { name: '乳清蛋白', unit: '1 匙 30 g', p: 24, c: 3, f: 2, k: 120 },
  { name: '魚油', unit: '1 顆', p: 0, c: 0, f: 1, k: 10 },
  { name: '無糖豆漿', unit: '1 杯 400 ml', p: 14, c: 6, f: 8, k: 150 },
  { name: '茶葉蛋', unit: '1 顆', p: 7, c: 1, f: 5, k: 75 },
  { name: '雞胸肉', unit: '100 g', p: 23, c: 0, f: 2, k: 115 },
]

/** How often each saved food was eaten at each meal, for the demo. */
export const DEMO_MEAL_HISTORY: Record<string, Record<string, number>> = {
  早餐: { 香蕉: 12, 乳清蛋白: 10, 魚油: 9, 無糖豆漿: 6 },
  午餐: { 雞胸肉: 8, 茶葉蛋: 3 },
  晚餐: { 雞胸肉: 5, 魚油: 4 },
  下午茶: { 乳清蛋白: 7, 茶葉蛋: 6, 香蕉: 4 },
}

/** What the demo shows instead of a real AI answer. */
export const DEMO_MEAL: Food = {
  name: '雞胸便當、燙青菜、半碗飯',
  unit: '1 份',
  p: 38,
  c: 62,
  f: 12,
  k: 510,
}
export const DEMO_LABEL: Food & { perPack: number } = {
  name: '即食雞胸肉（煙燻）',
  unit: '100 g',
  p: 23,
  c: 2,
  f: 3,
  k: 125,
  perPack: 1,
}
export const DEMO_FORM_TIPS = [
  '槓鈴落點偏向鎖骨，可以再往胸口下緣放一點。',
  '下放時手肘張得比較開，試著收到和身體約 45 度。',
]

/** What 請 AI 重新讀課表 shows in the demo. */
export const DEMO_PLAN_READ = [
  { day: 1, date: '12/14', lifts: 7 },
  { day: 3, date: '12/16', lifts: 7 },
  { day: 4, date: '12/17', lifts: 6 },
  { day: 6, date: '12/19', lifts: 6 },
]

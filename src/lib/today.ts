import { t } from '../i18n'
import { md } from './format'

/** 12/16 週三 */
export function dateLabel(d = new Date()): string {
  return t('common.date', { date: md(d), wd: t('common.weekdays')[d.getDay()] })
}

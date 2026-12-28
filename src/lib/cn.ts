import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export type NumberLocale = 'en' | 'zh-CN'

const numberFormatters = new Map<string, Intl.NumberFormat>()

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs))
}

export function formatNumber(n?: number | null, locale: NumberLocale = 'en'): string {
  if (n === undefined || n === null || !Number.isFinite(n)) return '—'
  const intlLocale = locale === 'zh-CN' ? 'zh-CN' : 'en-US'
  let fmt = numberFormatters.get(intlLocale)
  if (!fmt) {
    fmt = new Intl.NumberFormat(intlLocale)
    numberFormatters.set(intlLocale, fmt)
  }
  return fmt.format(n)
}

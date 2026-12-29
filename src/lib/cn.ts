import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export type NumberLocale = 'en' | 'zh-CN' | (string & {})

const numberFormatters = new Map<string, Intl.NumberFormat>()

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs))
}

export function formatNumber(n?: number | null, locale: NumberLocale = 'en'): string {
  if (n === undefined || n === null || !Number.isFinite(n)) return '—'
  const intlLocale = locale === 'en' ? 'en-US' : locale || 'en-US'
  let fmt = numberFormatters.get(intlLocale)
  if (!fmt) {
    try {
      fmt = new Intl.NumberFormat(intlLocale)
    } catch {
      fmt = new Intl.NumberFormat('en-US')
    }
    numberFormatters.set(intlLocale, fmt)
  }
  return fmt.format(n)
}

import { useState } from 'react'
import { Languages } from 'lucide-react'
import { Button } from './Button.js'
import { Tooltip } from './Controls.js'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from './DropdownMenu.js'

export interface LocaleOption<T extends string = string> {
  value: T
  label: string
}

export const DEFAULT_LOCALE_OPTIONS: readonly LocaleOption<'en' | 'zh-CN'>[] = [
  { value: 'en', label: 'English' },
  { value: 'zh-CN', label: '简体中文' },
]

export interface AppLocaleMenuProps<T extends string = string> {
  locale: T
  options?: readonly LocaleOption<T>[]
  onLocaleChange: (next: T) => void
  label?: string
  triggerClassName?: string
  align?: 'start' | 'center' | 'end'
}

/**
 * Controlled interface locale switcher dropdown menu with radio selection, default EN/ZH presets, and tooltip.
 */
export function AppLocaleMenu<T extends string = string>({
  locale,
  options,
  onLocaleChange,
  label = 'Language',
  triggerClassName,
  align = 'end',
}: AppLocaleMenuProps<T>) {
  const [open, setOpen] = useState(false)
  const resolvedOptions = (options ?? DEFAULT_LOCALE_OPTIONS) as readonly LocaleOption<T>[]

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <Tooltip content={label} side="bottom" disabled={open}>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label={label} className={triggerClassName}>
            <Languages className="h-4 w-4" aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
      </Tooltip>
      <DropdownMenuContent align={align} className="min-w-[9rem]">
        <DropdownMenuRadioGroup value={locale} onValueChange={(v) => onLocaleChange(v as T)}>
          {resolvedOptions.map((opt) => (
            <DropdownMenuRadioItem key={opt.value} value={opt.value}>
              {opt.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

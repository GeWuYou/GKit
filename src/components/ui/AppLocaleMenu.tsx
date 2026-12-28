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

export interface AppLocaleMenuProps<T extends string = string> {
  locale: T
  options: readonly LocaleOption<T>[]
  onLocaleChange: (next: T) => void
  label: string
  triggerClassName?: string
  align?: 'start' | 'center' | 'end'
}

/**
 * Controlled interface locale switcher dropdown menu with radio selection and tooltip.
 */
export function AppLocaleMenu<T extends string = string>({
  locale,
  options,
  onLocaleChange,
  label,
  triggerClassName,
  align = 'end',
}: AppLocaleMenuProps<T>) {
  const [open, setOpen] = useState(false)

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
          {options.map((opt) => (
            <DropdownMenuRadioItem key={opt.value} value={opt.value}>
              {opt.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

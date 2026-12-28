import * as SliderPrimitive from '@radix-ui/react-slider'
import { cn } from '../../lib/cn.js'

export interface AppSliderProps {
  value: number
  min: number
  max: number
  step?: number
  ariaLabel: string
  onValueChange: (value: number) => void
  disabled?: boolean
  className?: string
  testId?: string
}

export function AppSlider({
  value,
  min,
  max,
  step = 0.01,
  ariaLabel,
  onValueChange,
  disabled,
  className,
  testId,
}: AppSliderProps) {
  return (
    <SliderPrimitive.Root
      data-testid={testId}
      value={[value]}
      min={min}
      max={max}
      step={step}
      disabled={disabled}
      onValueChange={(vals) => {
        if (vals[0] !== undefined) {
          onValueChange(vals[0])
        }
      }}
      className={cn(
        'relative flex h-5 w-full touch-none select-none items-center data-[disabled]:opacity-50',
        className,
      )}
    >
      <SliderPrimitive.Track className="relative h-1.5 w-full grow overflow-hidden rounded-full bg-[var(--app-surface-muted)]">
        <SliderPrimitive.Range className="absolute h-full bg-[var(--app-primary)]" />
      </SliderPrimitive.Track>
      <SliderPrimitive.Thumb
        aria-label={ariaLabel}
        className="block h-4 w-4 rounded-full border-2 border-[var(--app-primary)] bg-[var(--app-surface)] shadow-[var(--app-shadow-card)] transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-ring)]"
      />
    </SliderPrimitive.Root>
  )
}

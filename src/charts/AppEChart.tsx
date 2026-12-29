import { useEffect, useMemo, useRef } from 'react'
import * as echarts from 'echarts/core'
import type { ECharts, EChartsCoreOption } from 'echarts/core'
import { BarChart, LineChart, PieChart } from 'echarts/charts'
import { AriaComponent, GridComponent, LegendComponent, TitleComponent, TooltipComponent } from 'echarts/components'
import { SVGRenderer } from 'echarts/renderers'
import { useMediaQuery } from '../hooks/useMediaQuery.js'
import { cn } from '../lib/cn.js'

echarts.use([
  SVGRenderer,
  LineChart,
  BarChart,
  PieChart,
  GridComponent,
  TitleComponent,
  TooltipComponent,
  LegendComponent,
  AriaComponent,
])

export interface AppEChartClickParams {
  name?: string
  seriesName?: string
  seriesIndex?: number
  dataIndex?: number
  value?: unknown
  data?: unknown
}

export interface AppEChartProps {
  option: EChartsCoreOption
  className?: string
  /** Chart viewport height in CSS pixels. Defaults to `260`. */
  height?: number
  ariaLabel?: string
  /** Merge `aria: { enabled: true }` by default into ECharts options. Defaults to `true`. */
  ariaEnabled?: boolean
  /**
   * Whether the chart contains interactive elements (tooltips, legend toggles, click handlers).
   * Interactive charts use `role="region"` (avoiding the `role="img"` descendant trap);
   * non-interactive charts use `role="img"`. Auto-detected from `onPointClick` / ECharts options when omitted.
   */
  interactive?: boolean
  /** ECharts `setOption` `replaceMerge` target(s). Defaults to `['series']` to preserve user legend toggles. */
  replaceMerge?: string | string[]
  onWidthChange?: (width: number) => void
  onPointClick?: (params: AppEChartClickParams) => void
  onChartReady?: (chart: ECharts) => void
}

const DEFAULT_REPLACE_MERGE = ['series']

/**
 * Accessible SVG-rendered Apache ECharts wrapper with `AriaComponent` enabled by default,
 * `replaceMerge: ['series']` to preserve interactive legend toggles across data updates,
 * `ResizeObserver` responsiveness, and safe non-browser/happy-dom guards.
 */
export function AppEChart({
  option,
  className,
  height = 260,
  ariaLabel,
  ariaEnabled = true,
  interactive,
  replaceMerge = DEFAULT_REPLACE_MERGE,
  onWidthChange,
  onPointClick,
  onChartReady,
}: AppEChartProps) {
  const prefersReducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)', false)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const chartRef = useRef<ECharts | null>(null)
  const clickHandlerRef = useRef(onPointClick)
  clickHandlerRef.current = onPointClick
  const widthHandlerRef = useRef(onWidthChange)
  widthHandlerRef.current = onWidthChange
  const readyHandlerRef = useRef(onChartReady)
  readyHandlerRef.current = onChartReady
  const initialHeightRef = useRef(height)

  const isInteractive = useMemo(() => {
    if (interactive !== undefined) return interactive
    if (onPointClick) return true
    if (!option || typeof option !== 'object') return false
    const record = option as Record<string, unknown>
    return Boolean(record.tooltip || record.legend || record.dataZoom || record.toolbox || record.brush)
  }, [interactive, onPointClick, option])

  const accessibleRoleRef = useRef({ isInteractive, ariaLabel })
  accessibleRoleRef.current = { isInteractive, ariaLabel }

  const syncAccessibleRole = () => {
    const el = containerRef.current
    if (!el) return
    const { isInteractive: interactiveMode, ariaLabel: label } = accessibleRoleRef.current
    if (!interactiveMode) return
    const generatedLabel = el.getAttribute('aria-label')
    const effectiveLabel = label || generatedLabel
    if (effectiveLabel) {
      el.setAttribute('role', 'region')
      el.setAttribute('aria-label', effectiveLabel)
      if (label && generatedLabel && generatedLabel !== label) {
        el.setAttribute('aria-description', generatedLabel)
      } else if (!label) {
        el.removeAttribute('aria-description')
      }
    } else {
      el.removeAttribute('role')
      el.removeAttribute('aria-label')
      el.removeAttribute('aria-description')
    }
  }

  const mergedOption = useMemo<EChartsCoreOption>(() => {
    let next: EChartsCoreOption = option
    if (ariaEnabled) {
      const rawAria =
        next && typeof next === 'object' && 'aria' in next && next.aria && typeof next.aria === 'object'
          ? (next.aria as Record<string, unknown>)
          : undefined
      next = {
        ...next,
        aria: {
          enabled: true,
          ...rawAria,
        },
      }
    }
    if (prefersReducedMotion) {
      next = {
        ...next,
        animation: false,
      }
    }
    return next
  }, [option, ariaEnabled, prefersReducedMotion])

  useEffect(() => {
    const el = containerRef.current
    if (!el) return

    let instance: ECharts | null = null
    try {
      const width = el.clientWidth > 0 ? el.clientWidth : 600
      const resolvedHeight = el.clientHeight > 0 ? el.clientHeight : initialHeightRef.current
      if (el.clientWidth > 0) {
        widthHandlerRef.current?.(el.clientWidth)
      }
      instance = echarts.init(el, undefined, {
        renderer: 'svg',
        width,
        height: resolvedHeight,
      })
      chartRef.current = instance
      instance.on('click', (params: unknown) => {
        if (clickHandlerRef.current && params && typeof params === 'object') {
          clickHandlerRef.current(params as AppEChartClickParams)
        }
      })
      instance.on('rendered', syncAccessibleRole)
      readyHandlerRef.current?.(instance)
    } catch {
      chartRef.current = null
      return
    }

    let observer: ResizeObserver | null = null
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => {
        const currentChart = chartRef.current
        const currentEl = containerRef.current
        if (!currentChart || !currentEl) return
        const nextWidth = currentEl.clientWidth
        const nextHeight = currentEl.clientHeight
        if (nextWidth > 0) {
          widthHandlerRef.current?.(nextWidth)
        }
        if (nextWidth > 0 && nextHeight > 0) {
          try {
            currentChart.resize({ width: nextWidth, height: nextHeight })
          } catch {
            // Guard non-browser test environments
          }
        }
      })
      observer.observe(el)
    }

    return () => {
      observer?.disconnect()
      try {
        instance?.dispose()
      } catch {
        // Guard non-browser test environments
      }
      chartRef.current = null
    }
  }, [])

  useEffect(() => {
    const chart = chartRef.current
    const el = containerRef.current
    if (!chart || !el) return
    const nextWidth = el.clientWidth > 0 ? el.clientWidth : 600
    try {
      chart.resize({ width: nextWidth, height })
    } catch {
      // Guard non-browser test environments
    }
  }, [height])

  useEffect(() => {
    const chart = chartRef.current
    if (!chart) return
    try {
      chart.setOption(mergedOption, { replaceMerge, lazyUpdate: false })
      syncAccessibleRole()
    } catch {
      // Guard non-browser test environments
    }
  }, [mergedOption, replaceMerge, isInteractive, ariaLabel])

  return (
    <div
      ref={containerRef}
      role={isInteractive ? (ariaLabel ? 'region' : undefined) : 'img'}
      aria-label={ariaLabel}
      className={cn('w-full min-w-0 overflow-hidden select-none', className)}
      style={{ height: `${height}px` }}
    />
  )
}

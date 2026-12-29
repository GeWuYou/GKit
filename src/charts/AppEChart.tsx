import { useEffect, useMemo, useRef } from 'react'
import * as echarts from 'echarts/core'
import type { ECharts, EChartsCoreOption } from 'echarts/core'
import { BarChart, LineChart, PieChart } from 'echarts/charts'
import { AriaComponent, GridComponent, LegendComponent, TitleComponent, TooltipComponent } from 'echarts/components'
import { SVGRenderer } from 'echarts/renderers'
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
  replaceMerge = DEFAULT_REPLACE_MERGE,
  onWidthChange,
  onPointClick,
  onChartReady,
}: AppEChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const chartRef = useRef<ECharts | null>(null)
  const clickHandlerRef = useRef(onPointClick)
  clickHandlerRef.current = onPointClick
  const widthHandlerRef = useRef(onWidthChange)
  widthHandlerRef.current = onWidthChange
  const readyHandlerRef = useRef(onChartReady)
  readyHandlerRef.current = onChartReady
  const initialHeightRef = useRef(height)

  const mergedOption = useMemo<EChartsCoreOption>(() => {
    if (!ariaEnabled) return option
    const rawAria =
      option && typeof option === 'object' && 'aria' in option && option.aria && typeof option.aria === 'object'
        ? (option.aria as Record<string, unknown>)
        : undefined
    return {
      ...option,
      aria: {
        enabled: true,
        ...rawAria,
      },
    }
  }, [option, ariaEnabled])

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
    } catch {
      // Guard non-browser test environments
    }
  }, [mergedOption, replaceMerge])

  return (
    <div
      ref={containerRef}
      role="img"
      aria-label={ariaLabel}
      className={cn('w-full min-w-0 overflow-hidden select-none', className)}
      style={{ height: `${height}px` }}
    />
  )
}

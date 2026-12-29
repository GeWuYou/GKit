import type { EChartsCoreOption } from 'echarts/core'
import type { BaseChartPalette } from './useChartPalette.js'

export type TimeSeriesPoint =
  | readonly [number | string | Date, number | null]
  | Readonly<{
      timestamp: number | string | Date
      value: number | null
    }>

export interface TimeSeriesSeries {
  /** Display name rendered in legend and axis tooltip. */
  readonly name: string
  /** Ordered time-series data points (`[timestamp, value]` or `{ timestamp, value }`). */
  readonly data: readonly TimeSeriesPoint[]
  /** Optional semantic color override (e.g. resolved from `useChartPalette()`). */
  readonly color?: string
  /** Render a dashed stroke (useful for baseline or threshold series). */
  readonly dashed?: boolean
  /** Per-series area fill override (inherits `showArea` when omitted). */
  readonly showArea?: boolean
  /** Per-series curve smoothing override (inherits `smooth` when omitted). */
  readonly smooth?: boolean | number
}

export interface CreateTimeSeriesOptionInput {
  readonly series: readonly TimeSeriesSeries[]
  /** Optional unit suffix appended to axis & tooltip values when `formatValue` is omitted (e.g. `'ms'`, `'%'`, `'req/s'`). */
  readonly unit?: string
  /** Optional custom numeric value formatter shared by Y-axis labels and axis tooltips. */
  readonly formatValue?: (value: number) => string
  /** Resolved semantic chart palette from `useChartPalette()` / `readChartPalette()`. */
  readonly palette: BaseChartPalette
  /** Fill translucent area beneath lines using palette color + numeric opacity. Defaults to `false`. */
  readonly showArea?: boolean
  /** Display legend below the chart. Defaults to `series.length > 1`. */
  readonly showLegend?: boolean
  /** Line smoothing (`boolean` or tension number `0..1`). Defaults to `false`. */
  readonly smooth?: boolean | number
  /** Optional Y-axis lower bound. */
  readonly yAxisMin?: number | 'dataMin' | ((extent: { min: number; max: number }) => number)
  /** Optional Y-axis upper bound. */
  readonly yAxisMax?: number | 'dataMax' | ((extent: { min: number; max: number }) => number)
}

function normalizePoint(point: TimeSeriesPoint): readonly [number | string, number | null] {
  if (Array.isArray(point)) {
    const rawTs = point[0]
    const ts = rawTs instanceof Date ? rawTs.getTime() : rawTs
    return [ts, point[1]]
  }
  const record = point as Readonly<{ timestamp: number | string | Date; value: number | null }>
  const ts = record.timestamp instanceof Date ? record.timestamp.getTime() : record.timestamp
  return [ts, record.value]
}

function isTimeLikeTimestamp(value: number | string | Date): boolean {
  if (typeof value === 'number' || value instanceof Date) return true
  return /^\d{4}-\d{2}-\d{2}/.test(value) && !Number.isNaN(Date.parse(value))
}

function resolveAxisType(series: readonly TimeSeriesSeries[]): 'time' | 'category' {
  let seenAny = false
  for (const item of series) {
    for (const point of item.data) {
      seenAny = true
      const rawTs = Array.isArray(point) ? point[0] : (point as { timestamp: number | string | Date }).timestamp
      if (isTimeLikeTimestamp(rawTs)) return 'time'
    }
  }
  return seenAny ? 'category' : 'time'
}

/**
 * Builds a semantic-token-backed Apache ECharts line/area time-series option using `BaseChartPalette`
 * (zero raw hex/color literals — relies purely on resolved palette tokens and numeric opacity).
 */
export function createTimeSeriesOption({
  series,
  unit,
  formatValue,
  palette,
  showArea = false,
  showLegend,
  smooth = false,
  yAxisMin,
  yAxisMax,
}: CreateTimeSeriesOptionInput): EChartsCoreOption {
  const paletteCycle = [
    palette.primary,
    palette.info,
    palette.success,
    palette.warning,
    palette.secondary,
    palette.danger,
  ].filter((token) => token.length > 0)

  const fallbackColor = palette.primary || palette.fg
  const shouldShowLegend = showLegend ?? series.length > 1
  const xAxisType = resolveAxisType(series)

  const formatNumeric = (value: number): string => {
    if (formatValue) return formatValue(value)
    if (!unit) return String(value)
    return unit === '%' ? `${value}%` : `${value} ${unit}`
  }

  const builtSeries = series.map((item, idx) => {
    const color =
      item.color || (paletteCycle.length > 0 ? paletteCycle[idx % paletteCycle.length] : undefined) || fallbackColor
    const normalized = item.data.map(normalizePoint)
    const enableArea = item.showArea ?? showArea

    return {
      name: item.name,
      type: 'line' as const,
      data: normalized,
      smooth: item.smooth ?? smooth,
      showSymbol: normalized.length <= 1,
      symbolSize: 5,
      itemStyle: {
        color,
      },
      lineStyle: {
        color,
        width: 2,
        ...(item.dashed ? { type: 'dashed' as const } : {}),
      },
      ...(enableArea
        ? {
            areaStyle: {
              color,
              opacity: 0.14,
            },
          }
        : {}),
    }
  })

  return {
    ...(paletteCycle.length > 0 ? { color: paletteCycle } : {}),
    textStyle: {
      color: palette.fg,
      fontFamily: palette.fontUi,
    },
    grid: {
      top: 16,
      right: 16,
      bottom: shouldShowLegend ? 36 : 16,
      left: 12,
      containLabel: true,
    },
    tooltip: {
      trigger: 'axis',
      backgroundColor: palette.surfaceRaised || palette.surface,
      borderColor: palette.border,
      borderWidth: 1,
      textStyle: {
        color: palette.fg,
        fontFamily: palette.fontUi,
        fontSize: 12,
      },
      axisPointer: {
        type: 'line',
        lineStyle: {
          color: palette.fgFaint || palette.border,
          type: 'dashed',
        },
      },
      valueFormatter: (raw: unknown) => {
        if (typeof raw === 'number' && Number.isFinite(raw)) {
          return formatNumeric(raw)
        }
        return raw === null || raw === undefined ? '—' : String(raw)
      },
    },
    legend: shouldShowLegend
      ? {
          show: true,
          bottom: 0,
          itemWidth: 12,
          itemHeight: 8,
          textStyle: {
            color: palette.fgMuted,
            fontFamily: palette.fontUi,
            fontSize: 12,
          },
        }
      : { show: false },
    xAxis: {
      type: xAxisType,
      boundaryGap: xAxisType === 'category',
      axisLine: {
        lineStyle: {
          color: palette.border,
        },
      },
      axisTick: {
        lineStyle: {
          color: palette.border,
        },
      },
      axisLabel: {
        color: palette.fgMuted,
        fontFamily: palette.fontUi,
        fontSize: 11,
      },
    },
    yAxis: {
      type: 'value',
      ...(yAxisMin !== undefined ? { min: yAxisMin } : {}),
      ...(yAxisMax !== undefined ? { max: yAxisMax } : {}),
      axisLabel: {
        color: palette.fgMuted,
        fontFamily: palette.fontUi,
        fontSize: 11,
        formatter: (value: number) => formatNumeric(value),
      },
      splitLine: {
        lineStyle: {
          color: palette.border,
          opacity: 0.65,
          type: 'dashed',
        },
      },
    },
    series: builtSeries,
  }
}

import { useMemo, useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react'
import { Button } from '../src/index.js'
import {
  AppBackdropSwitcher,
  AppCompareLightbox,
  EXTENDED_MEDIA_BACKDROPS,
  MediaViewportCanvas,
  SplitCurtainCompare,
  type MediaBackdropId,
  type MediaComparePin,
} from '../src/media/index.js'
import { AppEChart, useChartPalette } from '../src/charts/index.js'
import { formatBytes, formatDateTime, formatDuration, formatPercent } from '../src/format/index.js'

const meta: Meta = {
  title: 'GKit/MediaAndChartsV7',
}

export default meta

const BEFORE_SVG = `data:image/svg+xml;utf8,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200" viewBox="0 0 320 200"><rect width="320" height="200" fill="#2563eb"/><circle cx="160" cy="100" r="56" fill="#e5e5e5"/><text x="160" y="106" text-anchor="middle" font-family="sans-serif" font-size="18" fill="#1b2030">BEFORE</text></svg>',
)}`

const AFTER_SVG = `data:image/svg+xml;utf8,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200" viewBox="0 0 320 200"><rect width="320" height="200" fill="#16805a"/><circle cx="160" cy="100" r="56" fill="#ffffff"/><text x="160" y="106" text-anchor="middle" font-family="sans-serif" font-size="18" fill="#1b2030">AFTER</text></svg>',
)}`

function MediaAndChartsV7Showcase() {
  const [backdrop, setBackdrop] = useState<MediaBackdropId>('checker')
  const [lightboxOpen, setLightboxOpen] = useState(false)
  const [pins, setPins] = useState<MediaComparePin[]>([{ id: 'pin-1', x: 0.4, y: 0.5, label: '1' }])
  const palette = useChartPalette()

  const chartOption = useMemo(
    () => ({
      tooltip: { trigger: 'axis' },
      legend: { data: ['Throughput', 'Latency'] },
      xAxis: { type: 'category', data: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'] },
      yAxis: { type: 'value' },
      series: [
        {
          name: 'Throughput',
          type: 'bar',
          data: [12, 19, 15, 22, 28],
          itemStyle: { color: palette.primary || '#2563eb' },
        },
        { name: 'Latency', type: 'line', data: [4, 6, 5, 3, 4], itemStyle: { color: palette.success || '#14704d' } },
      ],
    }),
    [palette.primary, palette.success],
  )

  return (
    <div className="space-y-6 bg-[var(--app-bg)] p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <AppBackdropSwitcher
          value={backdrop}
          onChange={setBackdrop}
          presets={EXTENDED_MEDIA_BACKDROPS}
          ariaLabel="Backdrop"
        />
        <Button data-testid="qa-open-compare-lightbox" size="sm" onClick={() => setLightboxOpen(true)}>
          Open Compare Lightbox
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="app-surface-card space-y-2 p-4" data-testid="qa-media-viewport-card">
          <h2 className="text-sm font-semibold text-[var(--app-fg)]">MediaViewportCanvas</h2>
          <MediaViewportCanvas backdrop={backdrop} className="h-[260px]" ariaLabel="Asset viewport canvas">
            <img src={AFTER_SVG} alt="Current asset specimen" width={320} height={200} />
          </MediaViewportCanvas>
        </section>

        <section className="app-surface-card space-y-2 p-4" data-testid="qa-split-curtain-card">
          <h2 className="text-sm font-semibold text-[var(--app-fg)]">SplitCurtainCompare</h2>
          <SplitCurtainCompare
            before={<img src={BEFORE_SVG} alt="Before specimen" width={320} height={200} />}
            after={<img src={AFTER_SVG} alt="After specimen" width={320} height={200} />}
            beforeLabel="Before"
            afterLabel="After"
            backdrop={backdrop}
            className="h-[260px]"
          />
        </section>
      </div>

      <section className="app-surface-card space-y-2 p-4" data-testid="qa-echart-card">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[var(--app-fg)]">AppEChart &amp; Format Subpath</h2>
          <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--app-fg-muted)]">
            <span>UTC: {formatDateTime('2026-04-10T12:30:00Z', { locale: 'en', timeZone: 'UTC' })}</span>
            <span>Duration: {formatDuration(185)}</span>
            <span>Size: {formatBytes(2_621_440, 'en')}</span>
            <span>Pass: {formatPercent(98.4)}</span>
          </div>
        </div>
        <AppEChart option={chartOption} height={220} ariaLabel="Weekly throughput and latency chart" />
      </section>

      <AppCompareLightbox
        open={lightboxOpen}
        onOpenChange={setLightboxOpen}
        asset={{
          id: 'asset-1',
          name: 'specimen-preview.svg',
          subtitle: 'assets/specimen-preview.svg',
          afterUrl: AFTER_SVG,
          beforeUrl: BEFORE_SVG,
        }}
        pins={pins}
        onPinAdd={(coords) =>
          setPins((prev) => [...prev, { id: `pin-${prev.length + 1}`, ...coords, label: String(prev.length + 1) }])
        }
        headerExtra={<span className="text-xs text-[var(--app-fg-muted)]">v0.8.0</span>}
        sidePanel={
          <div className="space-y-2 text-xs text-[var(--app-fg-muted)]" data-testid="qa-compare-side-panel">
            <div className="font-semibold text-[var(--app-fg)]">Pins ({pins.length})</div>
            <div>Click canvas (&lt;4px) to drop a review pin.</div>
          </div>
        }
        footerExtra={<span className="text-xs text-[var(--app-fg-muted)]">Total pins: {pins.length}</span>}
        footerActions={
          <Button size="sm" variant="outline" onClick={() => setLightboxOpen(false)}>
            Mark Reviewed
          </Button>
        }
      />
    </div>
  )
}

export const Default: StoryObj = {
  render: () => <MediaAndChartsV7Showcase />,
}

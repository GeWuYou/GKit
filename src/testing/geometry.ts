import type { Page } from '@playwright/test'

export const DEFAULT_GEOMETRY_TOLERANCE_PX = 2

export interface GeometryRect {
  readonly left: number
  readonly top: number
  readonly width: number
  readonly height: number
}

/**
 * Verifies that an empty-state element is horizontally and vertically centered
 * inside its content viewport within `tolerance` CSS pixels (default `2`).
 */
export function emptyStateGeometryFindings(
  viewport: GeometryRect,
  content: GeometryRect,
  tolerance = DEFAULT_GEOMETRY_TOLERANCE_PX,
): string[] {
  const findings: string[] = []
  if (viewport.width <= 0 || viewport.height <= 0 || content.width <= 0 || content.height <= 0) {
    return ['Empty state needs a measurable viewport and visible content.']
  }

  const viewportCenterX = viewport.left + viewport.width / 2
  const contentCenterX = content.left + content.width / 2
  if (Math.abs(contentCenterX - viewportCenterX) > tolerance) {
    findings.push(
      `Empty state is not horizontally centered within ${tolerance}px (delta ${Math.abs(contentCenterX - viewportCenterX).toFixed(1)}px).`,
    )
  }

  const viewportCenterY = viewport.top + viewport.height / 2
  const contentCenterY = content.top + content.height / 2
  if (Math.abs(contentCenterY - viewportCenterY) > tolerance) {
    findings.push(
      `Empty state is not vertically centered within ${tolerance}px (delta ${Math.abs(contentCenterY - viewportCenterY).toFixed(1)}px).`,
    )
  }

  return findings
}

export interface SkeletonFootprint {
  readonly width: number
  readonly height: number
  readonly left: number
  readonly top: number
  readonly skeletonCount: number
  readonly contentCount: number
  readonly horizontalOverflow: number
  readonly skeletonSpanHeight?: number
  readonly usesSpaceBetween?: boolean
}

export interface SkeletonCoverageEvaluationInput {
  readonly containerHeight: number
  readonly skeletonCount: number
  readonly skeletonSpanHeight: number
  readonly usesSpaceBetween: boolean
  readonly minVerticalCoverageRatio?: number
  readonly forbidSpaceBetweenFakeFill?: boolean
}

/**
 * Pure evaluator checking whether skeleton placeholders cover the configured fraction
 * of their loading viewport and do not stretch sparse items via `justify-content: space-between`.
 */
export function evaluateSkeletonCoverageFindings(input: SkeletonCoverageEvaluationInput): string[] {
  const findings: string[] = []
  if (input.minVerticalCoverageRatio !== undefined && input.containerHeight > 0 && input.skeletonCount > 0) {
    const ratio = input.skeletonSpanHeight / input.containerHeight
    if (ratio < input.minVerticalCoverageRatio) {
      findings.push(
        `Skeleton vertical coverage ${(ratio * 100).toFixed(1)}% is below required ${(input.minVerticalCoverageRatio * 100).toFixed(0)}% of container height.`,
      )
    }
  }
  if (input.forbidSpaceBetweenFakeFill && input.usesSpaceBetween && input.skeletonCount <= 3) {
    findings.push(
      `Skeleton container uses justify-content: space-between with only ${input.skeletonCount} item(s), which stretches sparse shapes instead of mirroring real content density.`,
    )
  }
  return findings
}

export interface SkeletonGeometryAuditOptions {
  /** Selector for the loading/content region container. */
  regionSelector: string
  /** Selector for rendered real content nodes inside the region. */
  contentSelector: string
  /** Selector for skeleton shapes. Defaults to `'[data-slot="skeleton"]'`. */
  skeletonSelector?: string
  /** Maximum allowed layout drift in CSS pixels. Defaults to `2`. */
  tolerancePx?: number
  /** Optional minimum ratio (0..1, e.g. `0.8`) of container height spanned by visible skeletons. */
  minVerticalCoverageRatio?: number
  /** Reject `justify-content: space-between` containers stretching <= 3 sparse skeleton items. Defaults to `false`. */
  forbidSpaceBetweenFakeFill?: boolean
  /** Callback that releases the held request / transitions loading -> loaded. */
  release: () => void | Promise<void>
  /** Maximum wait time for the skeleton -> content transition in ms. Defaults to `10000`. */
  timeoutMs?: number
}

export interface SkeletonGeometryAuditResult {
  readonly before: SkeletonFootprint
  readonly after: SkeletonFootprint
  readonly coexisted: boolean
  readonly widthDriftPx: number
  readonly heightDriftPx: number
  readonly leftDriftPx: number
  readonly findings: string[]
}

async function measureRegionFootprint(
  page: Page,
  regionSelector: string,
  skeletonSelector: string,
  contentSelector: string,
): Promise<SkeletonFootprint> {
  return await page.evaluate(
    ({ regionSel, skelSel, contentSel }) => {
      const region = document.querySelector(regionSel)
      if (!region) {
        return {
          width: 0,
          height: 0,
          left: 0,
          top: 0,
          skeletonCount: 0,
          contentCount: 0,
          horizontalOverflow: 0,
        }
      }
      const isVisible = (node: Element) => {
        const rect = node.getBoundingClientRect()
        const style = getComputedStyle(node)
        return rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden' && style.display !== 'none'
      }
      const box = region.getBoundingClientRect()
      const regionStyle = getComputedStyle(region)
      const skeletons = [...region.querySelectorAll(skelSel)].filter(isVisible)
      const contents = [...region.querySelectorAll(contentSel)].filter(isVisible)
      let minTop = Number.POSITIVE_INFINITY
      let maxBottom = Number.NEGATIVE_INFINITY
      for (const el of skeletons) {
        const r = el.getBoundingClientRect()
        minTop = Math.min(minTop, r.top)
        maxBottom = Math.max(maxBottom, r.bottom)
      }
      const skeletonSpanHeight = skeletons.length > 0 ? Math.max(0, maxBottom - minTop) : 0
      return {
        width: box.width,
        height: box.height,
        left: box.left,
        top: box.top,
        skeletonCount: skeletons.length,
        contentCount: contents.length,
        horizontalOverflow: Math.max(0, region.scrollWidth - region.clientWidth),
        skeletonSpanHeight,
        usesSpaceBetween: regionStyle.justifyContent === 'space-between',
      }
    },
    { regionSel: regionSelector, skelSel: skeletonSelector, contentSel: contentSelector },
  )
}

/**
 * Audits a loading -> loaded transition by installing a `MutationObserver` to verify
 * that `[data-slot="skeleton"]` and `contentSelector` never coexist, and measures
 * before/after container footprint drift.
 */
export async function skeletonGeometryAudit(
  page: Page,
  options: SkeletonGeometryAuditOptions,
): Promise<SkeletonGeometryAuditResult> {
  const skeletonSelector = options.skeletonSelector ?? '[data-slot="skeleton"]'
  const tolerancePx = options.tolerancePx ?? DEFAULT_GEOMETRY_TOLERANCE_PX
  const timeoutMs = options.timeoutMs ?? 10_000

  const before = await measureRegionFootprint(page, options.regionSelector, skeletonSelector, options.contentSelector)

  const observerHandle = await page.evaluateHandle(
    ({ regionSel, skelSel, contentSel }) => {
      let coexisted = false
      const inspect = () => {
        const region = document.querySelector(regionSel)
        if (!region) return
        const isVisible = (node: Element) => {
          const rect = node.getBoundingClientRect()
          const style = getComputedStyle(node)
          return rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden' && style.display !== 'none'
        }
        const hasSkeleton = [...region.querySelectorAll(skelSel)].some(isVisible)
        const hasContent = [...region.querySelectorAll(contentSel)].some(isVisible)
        if (hasSkeleton && hasContent) {
          coexisted = true
        }
      }
      const root = document.querySelector(regionSel) ?? document.body
      const observer = new MutationObserver(inspect)
      observer.observe(root, { childList: true, subtree: true, attributes: true })
      inspect()
      return {
        finish: () => {
          inspect()
          observer.disconnect()
          return coexisted
        },
      }
    },
    { regionSel: options.regionSelector, skelSel: skeletonSelector, contentSel: options.contentSelector },
  )

  let coexisted = false
  try {
    await options.release()

    const deadline = Date.now() + timeoutMs
    let after = await measureRegionFootprint(page, options.regionSelector, skeletonSelector, options.contentSelector)
    while (Date.now() < deadline && (after.skeletonCount > 0 || after.contentCount === 0)) {
      await page.waitForTimeout(50)
      after = await measureRegionFootprint(page, options.regionSelector, skeletonSelector, options.contentSelector)
    }

    coexisted = await observerHandle.evaluate((probe) => probe.finish())

    const widthDriftPx = Math.abs(before.width - after.width)
    const heightDriftPx = Math.abs(before.height - after.height)
    const leftDriftPx = Math.abs(before.left - after.left)

    const findings: string[] = []
    if (coexisted) {
      findings.push(
        `Skeleton (${skeletonSelector}) and loaded content (${options.contentSelector}) coexisted during transition.`,
      )
    }
    if (before.skeletonCount === 0) {
      findings.push(`No visible skeleton elements matching "${skeletonSelector}" were observed before release.`)
    }
    if (after.contentCount === 0) {
      findings.push(`No visible content elements matching "${options.contentSelector}" were observed after release.`)
    }
    if (widthDriftPx > tolerancePx) {
      findings.push(
        `Container width drifted by ${widthDriftPx.toFixed(1)}px across skeleton->content transition (tolerance ${tolerancePx}px).`,
      )
    }
    if (leftDriftPx > tolerancePx) {
      findings.push(
        `Container left edge drifted by ${leftDriftPx.toFixed(1)}px across skeleton->content transition (tolerance ${tolerancePx}px).`,
      )
    }
    if (before.horizontalOverflow > tolerancePx || after.horizontalOverflow > tolerancePx) {
      findings.push(
        `Region introduced horizontal overflow (before=${before.horizontalOverflow.toFixed(1)}px, after=${after.horizontalOverflow.toFixed(1)}px).`,
      )
    }
    findings.push(
      ...evaluateSkeletonCoverageFindings({
        containerHeight: before.height,
        skeletonCount: before.skeletonCount,
        skeletonSpanHeight: before.skeletonSpanHeight ?? 0,
        usesSpaceBetween: before.usesSpaceBetween ?? false,
        minVerticalCoverageRatio: options.minVerticalCoverageRatio,
        forbidSpaceBetweenFakeFill: options.forbidSpaceBetweenFakeFill,
      }),
    )

    return {
      before,
      after,
      coexisted,
      widthDriftPx,
      heightDriftPx,
      leftDriftPx,
      findings,
    }
  } finally {
    await observerHandle.dispose()
  }
}

export interface OverlayInsetAuditOptions {
  /** Selector for the overlay/dialog/drawer container to inspect. */
  containerSelector: string
  /** Optional CSS custom property specifying the minimum inline inset (e.g. `'--app-page-pad-x'`). */
  minInsetToken?: string
  /** Optional explicit minimum inline inset in CSS pixels. */
  minInsetPx?: number
  /** Tolerance in CSS pixels. Defaults to `2`. */
  tolerancePx?: number
  /** Descendant selector checked for horizontal overflow past container edges. Defaults to `'*'`. */
  descendantSelector?: string
}

export interface OverlayInsetAuditResult {
  readonly requiredInsetPx: number
  readonly paddingInlineStartPx: number
  readonly paddingInlineEndPx: number
  readonly overflowStartPx: number
  readonly overflowEndPx: number
  readonly findings: string[]
}

/**
 * Verifies that an overlay container maintains its required inline padding/inset clearance
 * and that no visible descendant overflows the container's start or end horizontal edges.
 */
export async function overlayInsetAudit(
  page: Page,
  options: OverlayInsetAuditOptions,
): Promise<OverlayInsetAuditResult> {
  const tolerancePx = options.tolerancePx ?? DEFAULT_GEOMETRY_TOLERANCE_PX
  const descendantSelector = options.descendantSelector ?? '*'

  const measured = await page.evaluate(
    ({ containerSel, minInsetToken, minInsetPx, descSel }) => {
      const container = document.querySelector(containerSel)
      if (!container) {
        return null
      }

      const style = getComputedStyle(container)
      const rootFontSize = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16

      const parseLengthPx = (raw: string): number => {
        const trimmed = raw.trim()
        if (!trimmed) return 0
        if (trimmed.endsWith('rem')) return (Number.parseFloat(trimmed) || 0) * rootFontSize
        if (trimmed.endsWith('px')) return Number.parseFloat(trimmed) || 0
        return Number.parseFloat(trimmed) || 0
      }

      let tokenPx = 0
      if (minInsetToken) {
        const normalized = minInsetToken.startsWith('--') ? minInsetToken : `--${minInsetToken}`
        const val =
          style.getPropertyValue(normalized).trim() ||
          getComputedStyle(document.documentElement).getPropertyValue(normalized).trim()
        tokenPx = parseLengthPx(val)
      }

      const requiredInsetPx = Math.max(tokenPx, minInsetPx ?? 0)
      const paddingInlineStartPx = parseLengthPx(style.paddingInlineStart || style.paddingLeft)
      const paddingInlineEndPx = parseLengthPx(style.paddingInlineEnd || style.paddingRight)

      const containerRect = container.getBoundingClientRect()
      let overflowStartPx = 0
      let overflowEndPx = 0

      for (const node of container.querySelectorAll(descSel)) {
        const nodeStyle = getComputedStyle(node)
        if (nodeStyle.display === 'none' || nodeStyle.visibility === 'hidden') continue
        const rect = node.getBoundingClientRect()
        if (rect.width <= 0 || rect.height <= 0) continue
        overflowStartPx = Math.max(overflowStartPx, containerRect.left - rect.left)
        overflowEndPx = Math.max(overflowEndPx, rect.right - containerRect.right)
      }

      return {
        requiredInsetPx,
        paddingInlineStartPx,
        paddingInlineEndPx,
        overflowStartPx,
        overflowEndPx,
      }
    },
    {
      containerSel: options.containerSelector,
      minInsetToken: options.minInsetToken,
      minInsetPx: options.minInsetPx,
      descSel: descendantSelector,
    },
  )

  if (!measured) {
    return {
      requiredInsetPx: options.minInsetPx ?? 0,
      paddingInlineStartPx: 0,
      paddingInlineEndPx: 0,
      overflowStartPx: 0,
      overflowEndPx: 0,
      findings: [`Overlay container "${options.containerSelector}" was not found.`],
    }
  }

  const findings: string[] = []
  if (measured.paddingInlineStartPx + tolerancePx < measured.requiredInsetPx) {
    findings.push(
      `Overlay start inset (${measured.paddingInlineStartPx.toFixed(1)}px) is below required minimum (${measured.requiredInsetPx.toFixed(1)}px).`,
    )
  }
  if (measured.paddingInlineEndPx + tolerancePx < measured.requiredInsetPx) {
    findings.push(
      `Overlay end inset (${measured.paddingInlineEndPx.toFixed(1)}px) is below required minimum (${measured.requiredInsetPx.toFixed(1)}px).`,
    )
  }
  if (measured.overflowStartPx > tolerancePx) {
    findings.push(
      `Visible descendant overflows overlay start edge by ${measured.overflowStartPx.toFixed(1)}px (tolerance ${tolerancePx}px).`,
    )
  }
  if (measured.overflowEndPx > tolerancePx) {
    findings.push(
      `Visible descendant overflows overlay end edge by ${measured.overflowEndPx.toFixed(1)}px (tolerance ${tolerancePx}px).`,
    )
  }

  return {
    ...measured,
    findings,
  }
}

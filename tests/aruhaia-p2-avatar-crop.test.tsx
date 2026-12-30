import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AppAvatarCropDialog, clampAvatarCropTransform, computeAvatarSourceRect } from '../src/media/index.js'
import { WorkbenchProviders } from '../src/provider/index.js'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('avatarCanvas geometry', () => {
  it('enforces fill-area clamping so the image always covers the crop stencil', () => {
    const imageSize = { width: 800, height: 400 }
    const viewport = 200
    // coverScale = max(200/800, 200/400) = 0.5 -> rendered = 400x200 at zoom=1 -> maxOffsetX=100, maxOffsetY=0
    const clamped = clampAvatarCropTransform({ zoom: 0.5, offsetX: 500, offsetY: -50 }, imageSize, viewport, 1, 4)
    expect(clamped).toEqual({ zoom: 1, offsetX: 100, offsetY: 0 })

    const rect = computeAvatarSourceRect(clamped, imageSize, viewport)
    expect(rect.sx).toBeGreaterThanOrEqual(0)
    expect(rect.sy).toBeGreaterThanOrEqual(0)
    expect(rect.sx + rect.sw).toBeLessThanOrEqual(imageSize.width)
    expect(rect.sy + rect.sh).toBeLessThanOrEqual(imageSize.height)
    expect(rect.sw).toBeCloseTo(400)
    expect(rect.sh).toBeCloseTo(400)
  })
})

describe('AppAvatarCropDialog', () => {
  it('manages File object URL lifecycle, supports keyboard pan/zoom, and exports a cropped Blob', async () => {
    const createSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-avatar')
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})

    const mockBlob = new Blob(['png-bytes'], { type: 'image/png' })
    const drawImage = vi.fn()
    const clearRect = vi.fn()
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      clearRect,
      drawImage,
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      arc: vi.fn(),
      closePath: vi.fn(),
      clip: vi.fn(),
      imageSmoothingEnabled: true,
      imageSmoothingQuality: 'high',
    } as unknown as CanvasRenderingContext2D)
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb) => cb(mockBlob))

    const onConfirm = vi.fn()
    const file = new File(['raw'], 'avatar.png', { type: 'image/png' })

    const { unmount } = render(
      <WorkbenchProviders>
        <AppAvatarCropDialog
          open
          onOpenChange={() => {}}
          source={file}
          viewportSize={200}
          outputSize={256}
          onConfirm={onConfirm}
          testId="avatar-crop"
        />
      </WorkbenchProviders>,
    )

    expect(createSpy).toHaveBeenCalledWith(file)

    const stage = screen.getByTestId('avatar-crop-stage')
    const img = stage.querySelector('img') as HTMLImageElement
    Object.defineProperty(img, 'naturalWidth', { value: 600, configurable: true })
    Object.defineProperty(img, 'naturalHeight', { value: 400, configurable: true })
    fireEvent.load(img)

    // Keyboard zoom in + pan right + reset
    fireEvent.keyDown(stage, { key: '+' })
    expect(Number(stage.getAttribute('data-zoom'))).toBeGreaterThan(1)

    fireEvent.keyDown(stage, { key: 'ArrowRight', shiftKey: true })
    expect(Number(stage.getAttribute('data-offset-x'))).toBeGreaterThan(0)

    fireEvent.click(screen.getByTestId('avatar-crop-confirm'))
    await waitFor(() => {
      expect(onConfirm).toHaveBeenCalledWith(mockBlob)
    })
    expect(drawImage).toHaveBeenCalled()

    fireEvent.keyDown(stage, { key: '0' })
    expect(stage.getAttribute('data-zoom')).toBe('1.00')
    expect(stage.getAttribute('data-offset-x')).toBe('0')

    unmount()
    expect(revokeSpy).toHaveBeenCalledWith('blob:mock-avatar')
  })
})

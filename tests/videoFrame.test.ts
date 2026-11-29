import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { videoFrame } from '@/lib/videoFrame'

// jsdom decodes no video: only the ways of getting nothing can be tried here. A real frame is taken in the browser walk.
beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {})
})
afterEach(() => vi.restoreAllMocks())

describe('a video frame', () => {
  it('is null when the video errors', async () => {
    const make = vi.spyOn(document, 'createElement')
    const got = videoFrame('/clip.mp4', 60_000)
    ;(make.mock.results[0]!.value as HTMLVideoElement).dispatchEvent(new Event('error'))
    await expect(got).resolves.toBeNull()
  })
  it('is null when the video never loads', async () => {
    await expect(videoFrame('/clip.mp4', 10)).resolves.toBeNull()
  })
})

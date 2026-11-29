/**
 * The first frame of a video the browser can show, as a base64 JPEG with a long edge of at most 512 px; null if it
 * cannot be had (a codec this browser does not decode, a load that fails or takes too long). The gateway decodes no
 * video, so this is where a video's thumbnail comes from.
 */
const LONG_EDGE = 512

export function videoFrame(url: string, timeoutMs = 15_000): Promise<string | null> {
  return new Promise((resolve) => {
    const video = document.createElement('video')
    let over = false
    const end = (frame: string | null) => {
      if (over) return
      over = true
      clearTimeout(timer)
      video.removeAttribute('src')
      video.load() // lets the download go
      resolve(frame)
    }
    const timer = setTimeout(() => end(null), timeoutMs)
    video.muted = true
    video.preload = 'auto'
    video.playsInline = true
    video.addEventListener('error', () => end(null))
    // a little way in: the very first frame is often black
    video.addEventListener('loadeddata', () => (video.currentTime = Math.min(0.1, (video.duration || 0.2) / 2)))
    video.addEventListener('seeked', () => {
      try {
        const scale = Math.min(1, LONG_EDGE / Math.max(video.videoWidth, video.videoHeight))
        const canvas = document.createElement('canvas')
        canvas.width = Math.round(video.videoWidth * scale)
        canvas.height = Math.round(video.videoHeight * scale)
        const draw = canvas.getContext('2d')
        if (!draw || !canvas.width || !canvas.height) return end(null)
        draw.drawImage(video, 0, 0, canvas.width, canvas.height)
        end(canvas.toDataURL('image/jpeg', 0.8).split(',')[1] || null)
      } catch {
        end(null)
      }
    })
    video.src = url
  })
}

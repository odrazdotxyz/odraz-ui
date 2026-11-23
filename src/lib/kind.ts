export type Kind = 'dir' | 'image' | 'video' | 'other'

/** What a listing row is, for Photos: a folder, a picture, a video, or something Photos does not show. */
export function kindOf(e: { name: string; isDir?: boolean; mime?: string }): Kind {
  if (e.isDir) return 'dir'
  const m = (e.mime ?? '').split(';')[0] ?? ''
  if (m.startsWith('image/') || /\.(png|jpe?g|gif|webp|avif|heic|bmp)$/i.test(e.name)) return 'image'
  if (m.startsWith('video/') || /\.(mp4|m4v|webm|ogv|mov)$/i.test(e.name)) return 'video'
  return 'other'
}

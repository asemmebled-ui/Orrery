/** What is inside a video or sound file, stream by stream. */
export interface Sound { index: number; codec: string; channels: number; rate: number; /** Bits per second, or 0 when the file does not say. */ bitrate: number; bits: number; language: string }
export interface Media {
  duration: number
  size: number
  video: { index: number; codec: string; width: number; height: number; fps: number; pixels: string; hdr: boolean; square: boolean } | null
  sounds: Sound[]
  subtitles: { index: number; codec: string; language: string }[]
  /** Album art stored as a picture. */
  cover: number | null
  tags: { title: string; artist: string }
}

export type Container = 'mp4' | 'mkv' | 'webm' | 'mov'
export type Codec = 'h264' | 'hevc' | 'vp9'
export const CODEC_NAME: Record<string, string> = {
  h264: 'H.264', hevc: 'H.265', vp9: 'VP9', vp8: 'VP8', av1: 'AV1', mpeg4: 'MPEG-4', mpeg2video: 'MPEG-2', wmv3: 'WMV', vc1: 'VC-1', prores: 'ProRes', mjpeg: 'MJPEG',
  aac: 'AAC', mp3: 'MP3', opus: 'Opus', vorbis: 'Vorbis', flac: 'FLAC', alac: 'Apple Lossless', ac3: 'Dolby Digital', eac3: 'Dolby Digital Plus', wmav2: 'WMA', wmapro: 'WMA'
}
export const codecName = (c: string): string => CODEC_NAME[c] ?? (c.startsWith('pcm') ? 'WAV sound' : c.toUpperCase())

/** Which streams a container can hold as they are, and still play in ordinary programs. */
const TAKES: Record<Container, { video: string[] | null; sound: string[] | null }> = {
  mp4: { video: ['h264', 'hevc', 'av1', 'mpeg4'], sound: ['aac', 'mp3', 'ac3', 'eac3', 'alac'] },
  mov: { video: ['h264', 'hevc', 'mpeg4', 'prores', 'mjpeg'], sound: ['aac', 'mp3', 'ac3', 'alac', 'pcm_s16le', 'pcm_s24le'] },
  mkv: { video: null, sound: null },
  webm: { video: ['vp8', 'vp9', 'av1'], sound: ['opus', 'vorbis'] }
}
export function keepsPicture(m: Media, to: Container): boolean {
  if (!m.video) return true
  const list = TAKES[to].video
  // Ten-bit H.264 is legal in an MP4, but almost nothing plays it.
  return (list === null || list.includes(m.video.codec)) && !(to !== 'mkv' && m.video.codec === 'h264' && !/^yuvj?420p$/.test(m.video.pixels))
}
export const keepsSound = (codec: string, to: Container): boolean => TAKES[to].sound?.includes(codec) ?? true
/** Subtitles made of pictures, as on DVDs. Only MKV can hold them. */
export const isPictureSub = (codec: string): boolean => /pgs|dvd_sub|dvb_sub|xsub|hdmv/.test(codec)

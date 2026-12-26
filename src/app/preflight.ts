import {
  canDecodeVideo, canDecodeAudio, canEncodeVideo, canEncodeAudio, Quality,
} from 'mediabunny'
import type { InputVideoTrack, InputAudioTrack } from 'mediabunny'
import { MediaReader } from '../media/io'

export type Acceleration = 'prefer-hardware' | 'no-preference' | 'prefer-software'
export type ExportPlan = {
  width: number
  height: number
  fps: number
  container: 'mp4' | 'webm'
  videoCodec: 'avc' | 'vp9' | 'vp8'
  audioCodec: 'aac' | 'opus' | null
  videoDecode: Acceleration
  videoEncode: Acceleration
  fullCodecString?: string
  bitrate: number
  audioNote?: string
}

const modes: Acceleration[] = ['prefer-hardware', 'no-preference', 'prefer-software']
const audioQuality = new Quality(192_000)

export function requireMediaContext() {
  if (!globalThis.isSecureContext) {
    throw new Error('Video processing requires a secure context. Open this page using HTTPS or localhost.')
  }
}

function webkitOnApple() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ||
    (/Safari/.test(navigator.userAgent) && !/Chrome|Chromium|Edg|Android/.test(navigator.userAgent))
}

function baselineCodec(width: number, height: number, fps: number) {
  const blocks = Math.ceil(width / 16) * Math.ceil(height / 16)
  const rate = blocks * fps
  const levels = [
    [31, 3600, 108000], [32, 5120, 216000], [40, 8192, 245760],
    [42, 8704, 522240], [51, 36864, 983040], [52, 36864, 2073600],
  ]
  const level = levels.find(([, size, speed]) => blocks <= size && rate <= speed)
  return level ? 'avc1.42c0' + level[0].toString(16).padStart(2, '0') : undefined
}

async function probe(
  config: Record<string, unknown>, operation: () => Promise<boolean>,
) {
  let supported = false
  try { supported = await operation() }
  catch (error) { console.info('[Blaze preflight]', config, { supported: false, error }); return false }
  console.info('[Blaze preflight]', config, { supported })
  return supported
}

export async function selectExportPlan(
  video: InputVideoTrack, audio: InputAudioTrack | null, requestedFps = 60,
): Promise<ExportPlan> {
  requireMediaContext()
  const [width, height, videoCodec, decoderConfig] = await Promise.all([
    video.getDisplayWidth(), video.getDisplayHeight(), video.getCodec(), video.getDecoderConfig(),
  ])
  if (!videoCodec || !decoderConfig) throw new Error('The source video codec is unknown.')
  const scale = Math.min(1, 1280 / width, 720 / height)
  const even = (n: number) => Math.max(2, Math.floor(n / 2) * 2)
  const sizes = [
    { width, height, fps: requestedFps },
    { width: even(width * scale), height: even(height * scale), fps: Math.min(30, requestedFps) },
  ].filter((s, i, all) => i === 0 || s.width !== all[0].width || s.height !== all[0].height || s.fps !== all[0].fps)
  const decodeMode = async (mode: Acceleration) => probe({
    direction: 'decode', codec: videoCodec, hardwareAcceleration: mode,
    width: decoderConfig.codedWidth, height: decoderConfig.codedHeight, fps: requestedFps,
  }, () => canDecodeVideo(videoCodec, { ...decoderConfig, hardwareAcceleration: mode }))
  let selectedDecode: Acceleration | undefined
  if (await decodeMode(modes[0])) selectedDecode = modes[0]

  let audioDecode = true
  const audioSupported: Partial<Record<'aac' | 'opus', boolean>> = {}
  if (audio) {
    const [codec, config, channels, sampleRate] = await Promise.all([
      audio.getCodec(), audio.getDecoderConfig(), audio.getNumberOfChannels(), audio.getSampleRate(),
    ])
    audioDecode = !!codec && !!config && await probe({
      direction: 'decode', codec, hardwareAcceleration: 'automatic (audio)', sampleRate, channels,
    }, () => canDecodeAudio(codec!, config!))
    for (const codec of ['aac', 'opus'] as const) {
      audioSupported[codec] = await probe({
        direction: 'encode', codec, hardwareAcceleration: 'automatic (audio)', sampleRate, channels,
      }, () => canEncodeAudio(codec, { quality: audioQuality, sampleRate, numberOfChannels: channels }))
    }
  }
  type Candidate = Omit<ExportPlan, 'videoDecode' | 'audioNote'>
  const candidates: Candidate[] = []
  // Keep video-only candidates until all valid audio pairings have been considered.
  for (const mode of modes) {
    for (const size of sizes) {
      for (const codec of ['avc', 'vp9', 'vp8'] as const) {
        const fullCodecString = codec === 'avc' && webkitOnApple() ? baselineCodec(size.width, size.height, size.fps) : undefined
        if (codec === 'avc' && webkitOnApple() && !fullCodecString) continue
        const bitrate = Math.max(500_000, Math.round(size.width * size.height * size.fps * 0.0015 / 25))
        const config = { ...size, frameRate: size.fps, quality: new Quality(bitrate),
          hardwareAcceleration: mode, ...(fullCodecString ? { fullCodecString } : {}) }
        const supported = await probe({
          direction: 'encode', codec, hardwareAcceleration: mode, ...size, fullCodecString,
        }, () => canEncodeVideo(codec, config))
        if (!supported) continue
        const audioCodec = codec === 'avc' ? 'aac' : 'opus'
        candidates.push({
          ...size, container: codec === 'avc' ? 'mp4' : 'webm', videoCodec: codec,
          audioCodec: audio && audioDecode && audioSupported[audioCodec] ? audioCodec : null,
          videoEncode: mode, fullCodecString, bitrate,
        })
      }
    }
    // Exhaust both hardware sizes before trying another acceleration mode.
    const withAudio = candidates.find(c => c.audioCodec !== null)
    const videoOnly = candidates[0]
    if (withAudio || (!audio && videoOnly)) {
      const winner = withAudio ?? videoOnly
      if (!selectedDecode) {
        for (const fallback of modes.slice(1)) if (await decodeMode(fallback)) { selectedDecode = fallback; break }
      }
      if (!selectedDecode) throw new Error('The browser cannot decode this video with any acceleration mode.')
      return { ...winner, videoDecode: selectedDecode }
    }
  }
  if (!selectedDecode) {
    for (const mode of modes.slice(1)) if (await decodeMode(mode)) { selectedDecode = mode; break }
  }
  if (!selectedDecode) throw new Error('The browser cannot decode this video with any acceleration mode.')
  if (candidates.length) return {
    ...candidates[0], videoDecode: selectedDecode,
    audioNote: audio ? 'Audio omitted: no compatible audio codec pair is available.' : undefined,
  }
  throw new Error('No supported video and audio encoder combination is available.')
}

export function describePlan(plan: ExportPlan) {
  const audio = plan.audioCodec ?? 'video only'
  return `${plan.width}×${plan.height} · ${plan.fps} fps · ${plan.container.toUpperCase()} / ${plan.videoCodec} + ${audio} · Video decode: ${plan.videoDecode} · Video encode: ${plan.videoEncode} · Audio: automatic${plan.audioNote ? ' · ' + plan.audioNote : ''}`
}

export async function preflightFile(file: Blob): Promise<ExportPlan> {
  requireMediaContext()
  const reader = new MediaReader(file)
  try {
    const [video, audio] = await Promise.all([
      reader.input.getPrimaryVideoTrack(), reader.input.getPrimaryAudioTrack(),
    ])
    if (!video) throw new Error('The file has no video track.')
    return await selectExportPlan(video, audio)
  } finally { reader.close() }
}

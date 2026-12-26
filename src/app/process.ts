import { Mp4OutputFormat, WebMOutputFormat, Quality, AudioSampleSink, VideoSampleSink } from 'mediabunny'
import { MediaReader, MediaWriter } from '../media/io'
import { ShaderChain } from './gpu'
import type { Layer } from './effects'
import { MultiPitchWorker } from './multipitch-client'
import { readAudioClip, audioChunks } from './multipitch-audio'
import { parsePitches } from './multipitch'
import { clipFrames, frameTiming, audioBounds } from './timeline'
import { requireMediaContext, selectExportPlan } from './preflight'
import type { ExportPlan } from './preflight'

export type ProcessOptions = {
  plan?: ExportPlan
  layers: Layer[]
  pitches: number[]
  repetitions: number
  duration: number
  reverse: boolean
  signal: AbortSignal
  progress: (fraction: number, message: string) => void
}

export async function processVideo(file: File, options: ProcessOptions): Promise<{ blob: Blob; extension: string }> {
  const { signal, progress, repetitions, duration } = options
  const check = () => { if (signal.aborted) throw new DOMException('Processing canceled', 'AbortError') }
  if (!Number.isInteger(repetitions) || repetitions < 1 || repetitions > 1000 ||
      !Number.isFinite(duration) || duration < 0) throw new Error('Invalid export settings.')
  requireMediaContext()
  const reader = new MediaReader(file)
  let writer: MediaWriter | undefined
  let shader: ShaderChain | undefined
  let pitchWorker: MultiPitchWorker | undefined
  const stop = () => {
    reader.close()
    pitchWorker?.close()
    if (writer) void writer.cancel().catch(() => {})
  }
  signal.addEventListener('abort', stop, { once: true })
  try {
    check()
    const pitches = parsePitches(options.pitches)
    progress(0, 'Inspecting media and encoder support…')
    const [videoTrack, audioTrack] = await Promise.all([
      reader.input.getPrimaryVideoTrack(), reader.input.getPrimaryAudioTrack(),
    ])
    if (!videoTrack) throw new Error('The file has no video track.')
    const plan = options.plan ?? await selectExportPlan(videoTrack, audioTrack)
    const { fps, width, height } = plan
    const [start, end, sourceWidth, sourceHeight] = await Promise.all([
      videoTrack.getFirstTimestamp(), videoTrack.computeDuration(),
      videoTrack.getDisplayWidth(), videoTrack.getDisplayHeight(),
    ])
    const frames = clipFrames(end - start, duration, fps)
    const clipDuration = frames / fps
    const audioQuality = new Quality(192_000)
    check()
    writer = new MediaWriter(plan.container === 'mp4' ? new Mp4OutputFormat() : new WebMOutputFormat())
    const bitrateFormula = Math.round((plan.width * plan.height * 3 * 0.07) / 100)
    console.log(`Calculated bitrate formula: ${bitrateFormula} (might overestimate or underestimate actual required bitrate)`)
    const videoOut = writer.video({
      codec: plan.videoCodec, quality: new Quality(bitrateFormula),
      hardwareAcceleration: plan.videoEncode,
      ...(plan.fullCodecString ? { fullCodecString: plan.fullCodecString } : {}),
      ...(width !== sourceWidth || height !== sourceHeight ? { transform: { width, height, fit: 'fill' as const } } : {}),
      latencyMode: 'quality',
    }, { frameRate: fps })
    const audioOut = audioTrack && plan.audioCodec ? writer.audio({ codec: plan.audioCodec, quality: audioQuality }) : null
    if (options.layers.length) shader = new ShaderChain(options.layers)
    const videoSink = new VideoSampleSink(videoTrack, { hardwareAcceleration: plan.videoDecode })
    await writer.start()
    let lastUpdate = 0
    const videoJob = async () => {
      try {
        for (let position = 0; position < repetitions; position++) {
          const cycles = options.reverse ? repetitions - position : position + 1
          function* times() { for (let i = 0; i < frames; i++) yield start + i / fps }
          let count = 0
          for await (const frame of videoSink.samplesAtTimestamps(times())) {
            try {
              check()
              if (!frame) throw new Error('A source frame could not be decoded.')
              // Reapply the chain to the previous GPU texture. No intermediate
              // video codec conversion or chroma subsampling occurs here.
              const output = shader ? shader.apply(frame, cycles, count / fps) : frame
              try {
                const timing = frameTiming(position * frames + count, fps)
                output.setTimestamp(timing.timestamp)
                output.setDuration(timing.duration)
                await videoOut.encode(output, { keyFrame: count === 0 })
              } finally { if (output !== frame) output.close() }
            } finally { frame?.close() }
            count++
            const now = performance.now()
            if (now - lastUpdate > 100) {
              progress(0.98 * (position + count / frames) / repetitions,
                `Processing export ${cycles} of ${repetitions}…`)
              lastUpdate = now
              await new Promise<void>(resolve => setTimeout(resolve, 0))
            }
          }
          if (count !== frames) throw new Error('The export has an incomplete frame sequence.')
        }
      } finally { videoOut.close() }
    }
    const audioJob = async () => {
      if (!audioTrack || !audioOut) return
      const sink = new AudioSampleSink(audioTrack)
      try {
        if (pitches.length !== 1 || pitches[0] !== 0) {
          const clip = await readAudioClip(audioTrack, start, clipDuration, check)
          check()
          pitchWorker = new MultiPitchWorker()
          await pitchWorker.init(clip.channels, pitches, clip.sampleRate)
          for (let position = 0; position < repetitions; position++) {
            check()
            const cycles = options.reverse ? repetitions - position : position + 1
            const channels = await pitchWorker.render(cycles)
            for (const sample of audioChunks(channels, clip.sampleRate, position * clipDuration)) {
              try { check(); await audioOut.encode(sample) }
              finally { sample.close() }
            }
          }
          return
        }
        for (let position = 0; position < repetitions; position++) {
          for await (const sample of sink.samples(start - 1, start + clipDuration)) {
            try {
              check()
              const { first, end: endFrame } = audioBounds(sample.timestamp, sample.numberOfFrames, sample.sampleRate, start, clipDuration)
              if (endFrame <= first) continue
              const trimmed = sample.trim(first, endFrame)
              try {
                trimmed.setTimestamp(position * clipDuration + sample.timestamp + first / sample.sampleRate - start)
                await audioOut.encode(trimmed)
              } finally { trimmed.close() }
            } finally { sample.close() }
          }
        }
      } finally { audioOut.close() }
    }
    const jobs = [videoJob(), audioJob()]
    try { await Promise.all(jobs) }
    catch (error) { stop(); await Promise.allSettled(jobs); throw error }
    check()
    progress(0.98, 'Finalizing and checking timing…')
    const buffer = await writer.finish()
    if (!buffer) throw new Error('Export did not produce a buffer.')
    const blob = new Blob([buffer], { type: plan.container === 'mp4' ? 'video/mp4' : 'video/webm' })
    const verify = new MediaReader(blob)
    try {
      const [video, audio] = await Promise.all([verify.input.getPrimaryVideoTrack(), verify.input.getPrimaryAudioTrack()])
      if (!video) throw new Error('Final video track is missing.')
      const expected = repetitions * clipDuration
      const [first, endTime] = await Promise.all([video.getFirstTimestamp(), video.computeDuration()])
      if (Math.abs(first) > 1 / fps || Math.abs(endTime - expected) > 1 / fps + 0.001) {
        throw new Error('Final video timing differs from the planned timeline.')
      }
      if (plan.audioCodec && !audio) throw new Error('Final audio track is missing.')
      if (audio) {
        const [audioFirst, audioEnd] = await Promise.all([audio.getFirstTimestamp(), audio.computeDuration()])
        if (audioFirst < -0.1 || audioEnd > expected + 0.1) throw new Error('Final audio extends beyond the planned timeline.')
      }
    } finally { verify.close() }
    return { blob, extension: plan.container }
  } catch (error) {
    check()
    throw error
  } finally {
    signal.removeEventListener('abort', stop)
    reader.close()
    if (writer && writer.output.state !== 'finalized' && writer.output.state !== 'canceled') await writer.cancel().catch(() => {})
    shader?.close()
    pitchWorker?.close()
  }
}

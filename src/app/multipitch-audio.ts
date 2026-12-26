import { AudioSample, AudioSampleSink } from 'mediabunny'
import type { InputAudioTrack } from 'mediabunny'
import { audioBounds } from './timeline'

/** Decode the selected interval into aligned planar PCM, filling source gaps with silence. */
export async function readAudioClip(
  track: InputAudioTrack, start: number, duration: number, check: () => void,
): Promise<{ channels: Float32Array[]; sampleRate: number }> {
  const [sampleRate, count] = await Promise.all([track.getSampleRate(), track.getNumberOfChannels()])
  const length = Math.round(duration * sampleRate)
  const channels = Array.from({ length: count }, () => new Float32Array(length))
  const sink = new AudioSampleSink(track)
  for await (const sample of sink.samples(start - 1, start + duration)) {
    try {
      check()
      if (sample.sampleRate !== sampleRate || sample.numberOfChannels !== count) {
        throw new Error('MultiPitch requires a constant sample rate and channel count.')
      }
      const { first, end } = audioBounds(sample.timestamp, sample.numberOfFrames, sampleRate, start, duration)
      const offset = Math.round((sample.timestamp + first / sampleRate - start) * sampleRate)
      const size = Math.min(end - first, length - offset)
      if (size <= 0 || offset < 0) continue
      for (let c = 0; c < count; c++) {
        sample.copyTo(channels[c].subarray(offset, offset + size), {
          planeIndex: c, format: 'f32-planar', frameOffset: first, frameCount: size,
        })
      }
    } finally { sample.close() }
  }
  return { channels, sampleRate }
}

/** Produce timestamped PCM chunks without changing the clip's sample count. */
export function* audioChunks(channels: Float32Array[], sampleRate: number, startTime: number) {
  const length = channels[0].length
  for (let offset = 0; offset < length; offset += 4096) {
    const size = Math.min(4096, length - offset)
    const data = new Float32Array(size * channels.length)
    channels.forEach((channel, c) => data.set(channel.subarray(offset, offset + size), c * size))
    yield new AudioSample({
      data, format: 'f32-planar', numberOfChannels: channels.length, sampleRate,
      timestamp: startTime + offset / sampleRate,
    })
  }
}

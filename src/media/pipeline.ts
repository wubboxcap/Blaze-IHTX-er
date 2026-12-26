import type { AudioSample, VideoSample } from 'mediabunny'
import type { AudioDecoderWrapper, AudioEncoderWrapper, VideoDecoderWrapper, VideoEncoderWrapper } from './io'
import type { FrameShader } from './shader'

/** Decode, optionally shade, and encode sequentially with bounded in-flight samples. */
export async function pipeVideo(
  decoder: VideoDecoderWrapper, encoder: VideoEncoderWrapper,
  options: { shader?: FrameShader; start?: number; end?: number } = {},
): Promise<void> {
  try {
    for await (const frame of decoder.decode(options.start, options.end)) {
      try {
        const processed: VideoSample = options.shader ? options.shader.apply(frame) : frame
        try { await encoder.encode(processed) }
        finally { if (processed !== frame) processed.close() }
      } finally { frame.close() }
    }
  } finally { encoder.close() }
}

/** Decode and encode audio using the native codec path selected by MediaBunny. */
export async function pipeAudio(
  decoder: AudioDecoderWrapper, encoder: AudioEncoderWrapper,
  options: { start?: number; end?: number } = {},
): Promise<void> {
  try {
    for await (const sample of decoder.decode(options.start, options.end)) {
      const audio: AudioSample = sample
      try { await encoder.encode(audio) }
      finally { audio.close() }
    }
  } finally { encoder.close() }
}

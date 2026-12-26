import {
  ALL_FORMATS, AudioSampleSink, AudioSampleSource, BlobSource, BufferTarget,
  Input, Output, StreamTarget, VideoSampleSink, VideoSampleSource,
} from 'mediabunny'
import type {
  AudioEncodingConfig, OutputFormat, VideoEncodingConfig,
  VideoSample, AudioSample, VideoTrackMetadata,
} from 'mediabunny'

/** Owns the input and its decoder resources. Dispose after all reads finish. */
export class MediaReader {
  readonly input: Input
  constructor(blob: Blob) {
    this.input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS })
  }

  async video() {
    const track = await this.input.getPrimaryVideoTrack()
    if (!track) throw new Error('No video track')
    return new VideoDecoderWrapper(new VideoSampleSink(track, { hardwareAcceleration: 'prefer-hardware' }))
  }

  async audio() {
    const track = await this.input.getPrimaryAudioTrack()
    if (!track) throw new Error('No audio track')
    return new AudioDecoderWrapper(new AudioSampleSink(track))
  }

  close() { this.input.dispose() }
}

export class VideoDecoderWrapper {
  readonly sink: VideoSampleSink
  constructor(sink: VideoSampleSink) { this.sink = sink }
  decode(start?: number, end?: number) { return this.sink.samples(start, end) }
  getFrame(seconds: number) { return this.sink.getSample(seconds) }
}

export class AudioDecoderWrapper {
  readonly sink: AudioSampleSink
  constructor(sink: AudioSampleSink) { this.sink = sink }
  decode(start?: number, end?: number) { return this.sink.samples(start, end) }
  getSample(seconds: number) { return this.sink.getSample(seconds) }
}

/** Register tracks before start. Await each add to respect encoder and writer backpressure. */
export class MediaWriter {
  readonly target: BufferTarget | StreamTarget
  readonly output: Output
  constructor(format: OutputFormat, target: BufferTarget | StreamTarget = new BufferTarget()) {
    this.target = target
    this.output = new Output({ format, target: this.target })
  }

  video(config: VideoEncodingConfig, metadata?: VideoTrackMetadata) {
    const source = new VideoSampleSource(config)
    this.output.addVideoTrack(source, metadata)
    return new VideoEncoderWrapper(source)
  }

  audio(config: AudioEncodingConfig) {
    const source = new AudioSampleSource(config)
    this.output.addAudioTrack(source)
    return new AudioEncoderWrapper(source)
  }

  start() { return this.output.start() }
  async finish() {
    await this.output.finalize()
    return this.target instanceof BufferTarget ? this.target.buffer : null
  }
  cancel() { return this.output.cancel() }
}

export class VideoEncoderWrapper {
  readonly source: VideoSampleSource
  constructor(source: VideoSampleSource) { this.source = source }
  encode(frame: VideoSample, options?: VideoEncoderEncodeOptions) { return this.source.add(frame, options) }
  close() { this.source.close() }
}

export class AudioEncoderWrapper {
  readonly source: AudioSampleSource
  constructor(source: AudioSampleSource) { this.source = source }
  encode(sample: AudioSample) { return this.source.add(sample) }
  close() { this.source.close() }
}

import InlinePitchWorker from './multipitch.worker?worker&inline'

/** One worker retains the previous pass in floating point. Reverse order recomputes from the source. */
export class MultiPitchWorker {
  private worker = new InlinePitchWorker()
  private nextId = 0
  private pending = new Map<number, { resolve: (channels?: Float32Array[]) => void; reject: (error: Error) => void }>()
  private closed = false
  constructor() {
    this.worker.onmessage = ({ data }: MessageEvent<{ id: number; channels?: Float32Array[]; error?: string }>) => {
      const request = this.pending.get(data.id)
      if (!request) return
      this.pending.delete(data.id)
      if (data.error) request.reject(new Error(data.error))
      else request.resolve(data.channels)
    }
    this.worker.onerror = event => this.close(new Error(event.message || 'MultiPitch worker failed.'))
  }
  private request(message: object, transfer: Transferable[] = []) {
    return new Promise<Float32Array[] | undefined>((resolve, reject) => {
      if (this.closed) { reject(new Error('MultiPitch worker is closed.')); return }
      const id = this.nextId++
      this.pending.set(id, { resolve, reject })
      try { this.worker.postMessage({ ...message, id }, transfer) }
      catch (error) { this.pending.delete(id); reject(error) }
    })
  }
  async init(channels: Float32Array[], pitches: number[], sampleRate: number) {
    await this.request({ type: 'init', channels, pitches, sampleRate }, channels.map(c => c.buffer))
  }
  async render(cycles: number) {
    const channels = await this.request({ type: 'render', cycles })
    if (!channels) throw new Error('Missing MultiPitch output.')
    return channels
  }
  close(error = new Error('MultiPitch processing stopped.')) {
    if (this.closed) return
    this.closed = true
    this.worker.terminate()
    for (const request of this.pending.values()) request.reject(error)
    this.pending.clear()
  }
}

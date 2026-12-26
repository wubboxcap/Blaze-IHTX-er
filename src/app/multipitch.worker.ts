import { transient } from '@audio/shift'
import { mixPitches } from './multipitch'

type Request =
  | { id: number; type: 'init'; channels: Float32Array[]; pitches: number[]; sampleRate: number }
  | { id: number; type: 'render'; cycles: number }
const scope = self as unknown as {
  onmessage: (event: MessageEvent<Request>) => void
  postMessage: (value: unknown, transfer?: Transferable[]) => void
}
let original: Float32Array[] = []
let current: Float32Array[] = []
let pitches: number[] = []
let sampleRate = 44100
let cycle = 0
scope.onmessage = ({ data }) => {
  try {
    if (data.type === 'init') {
      original = data.channels
      current = original
      pitches = data.pitches
      sampleRate = data.sampleRate
      cycle = 0
      scope.postMessage({ id: data.id })
      return
    }
    if (data.cycles < cycle) { current = original; cycle = 0 }
    while (cycle < data.cycles) {
      current = mixPitches(current, pitches, sampleRate, transient)
      cycle++
    }
    const channels = current.map(c => c.slice())
    scope.postMessage({ id: data.id, channels }, channels.map(c => c.buffer))
  } catch (error) {
    scope.postMessage({ id: data.id, error: error instanceof Error ? error.message : String(error) })
  }
}

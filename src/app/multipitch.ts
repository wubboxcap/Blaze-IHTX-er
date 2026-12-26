export function parsePitches(value: unknown): number[] {
  if (!Array.isArray(value) || !value.length ||
      !value.every(p => typeof p === 'number' && Number.isFinite(p) && p >= -72 && p <= 72)) {
    throw new Error('MultiPitch requires at least one pitch from -72 to 72.')
  }
  return [...value]
}

export function mixPitches(
  channels: Float32Array[], pitches: number[], sampleRate: number,
  formant: (data: Float32Array, options: { ratio: number; sampleRate: number }) => Float32Array,
): Float32Array[] {
  const output = channels.map(channel => new Float32Array(channel.length))
  for (const pitch of pitches) {
    const ratio = 2 ** (pitch / 12)
    for (let c = 0; c < channels.length; c++) {
      const shifted = ratio === 1 ? channels[c] : formant(channels[c], { ratio, sampleRate })
      for (let i = 0; i < shifted.length; i++) output[c][i] += shifted[i]
    }
  }
  for (const channel of output) {
    for (let i = 0; i < channel.length; i++) channel[i] = Math.max(-1, Math.min(1, channel[i]))
  }
  return output
}

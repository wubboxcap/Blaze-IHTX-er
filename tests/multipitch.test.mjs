import test from 'node:test'
import assert from 'node:assert/strict'
import { parsePitches, mixPitches } from '../src/app/multipitch.ts'

test('pitch settings validate the full slider range', () => {
  assert.deepEqual(parsePitches([-72, 0, 72]), [-72, 0, 72])
  assert.throws(() => parsePitches([]))
  assert.throws(() => parsePitches([73]))
  assert.throws(() => parsePitches([NaN]))
})
test('mix uses semitone ratios and clamps summed samples', () => {
  const ratios = []
  const out = mixPitches([new Float32Array([0.75, -0.75])], [0, 12, -12], 48000, (data, options) => {
    ratios.push(options.ratio)
    return data
  })
  assert.deepEqual(ratios, [2, 0.5])
  assert.deepEqual([...out[0]], [1, -1])
})

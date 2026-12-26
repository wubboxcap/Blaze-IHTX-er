import test from 'node:test'
import assert from 'node:assert/strict'
import { clipFrames, frameTiming, audioBounds } from '../src/app/timeline.ts'

test('clip duration snaps to frames and is bounded by source', () => {
  assert.equal(clipFrames(10, 0), 600)
  assert.equal(clipFrames(10, 1.5), 90)
  assert.equal(clipFrames(10, 20), 600)
  assert.equal(clipFrames(10, 0.001), 1)
  assert.throws(() => clipFrames(10, -1))
})
test('frame boundaries remain contiguous over long exports', () => {
  for (const i of [0, 1, 59, 60, 1000000]) {
    const current = frameTiming(i)
    const next = frameTiming(i + 1)
    assert.equal(Math.round((current.timestamp + current.duration) * 1e6), Math.round(next.timestamp * 1e6))
  }
  assert.equal(frameTiming(59).timestamp + frameTiming(59).duration, 1)
})
test('audio is clipped to the same source interval', () => {
  assert.deepEqual(audioBounds(1.9, 48000, 48000, 2, 0.5), { first: 4800, end: 28800 })
  assert.deepEqual(audioBounds(2, 48000, 48000, 2, 0.5), { first: 0, end: 24000 })
})

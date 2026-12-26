import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { defaults, fields, parseChain } from '../src/app/effects.ts'
import { adaptShader } from '../src/app/shader-adapter.ts'

test('chains round trip with shader-specific parameters', () => {
  const layers = [defaults('hsl'), defaults('lab'), defaults('invert'), defaults('mirror'), defaults('tv'), defaults('flip'), defaults('pinch'), defaults('swirl'), defaults('wave')]
  assert.deepEqual(parseChain(JSON.parse(JSON.stringify({ version: 2, layers }))), layers)
  assert.deepEqual(fields('lab').map(f => f[0]), ['brightness', 'channelA', 'channelB', 'desaturate'])
  assert.deepEqual(fields('mirror').map(f => f[0]), ['angle'])
  assert.deepEqual(fields('tv').map(f => f[0]), ['lineSync', 'verticalSync', 'detailZoom'])
  assert.deepEqual(fields('flip'), [])
  assert.deepEqual(parseChain({ version: 2, layers: [defaults('mirror')] })[0], defaults('mirror'))
})
test('invalid chains are rejected', () => {
  assert.throws(() => parseChain({ version: 1, layers: [] }))
  assert.throws(() => parseChain({ version: 2, layers: [{ ...defaults(), hue: Infinity }] }))
  assert.throws(() => parseChain({ version: 2, layers: [{ ...defaults(), type: 'unknown' }] }))
  assert.throws(() => parseChain({ version: 3, layers: [{ ...defaults('mirror'), centerX: 2 }] }))
  assert.throws(() => parseChain({ version: 3, layers: [{ ...defaults('flip'), flipVertical: 'yes' }] }))
  assert.throws(() => parseChain({ version: 4, layers: [{ ...defaults('lab'), invertLuminosity: 'yes' }] }))
})
test('supplied shaders adapt to WebGL2 fragment interfaces', () => {
  for (const name of ['HSL Adjust', 'LAB Adjust', 'Invert', 'Mirror', 'TV Simulator', 'Dunaj Flip', 'PinchPunch', 'Swirl', 'Wave']) {
    const source = readFileSync(new URL(`../vfx-shaders/${name}.glsl`, import.meta.url), 'utf8')
    const adapted = adaptShader(source)
    assert.match(adapted, /^#version 300 es/)
    assert.equal((adapted.match(/\bvoid main\s*\(/g) ?? []).length, 1)
    assert.equal((adapted.match(/\bin vec2 v_uv\s*;/g) ?? []).length, 1)
    assert.equal((adapted.match(/\bout vec4 fragColor\s*;/g) ?? []).length, 1)
    assert.doesNotMatch(adapted, /gl_FragColor|texture2D\s*\(|\bvarying\s+vec2/)
  }
})

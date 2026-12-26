export type EffectType = 'hsl' | 'lab' | 'invert' | 'mirror' | 'tv' | 'flip' | 'pinch' | 'swirl' | 'wave'
export type NumericKey = 'hue' | 'saturation' | 'luminance' | 'brightness' | 'channelA' | 'channelB' | 'desaturate' | 'blend' | 'angle' | 'lineSync' | 'verticalSync' | 'detailZoom' | 'strength' | 'scaleX' | 'scaleY' | 'horizFreq' | 'vertFreq' | 'horizAmp' | 'vertAmp' | 'horizPhase' | 'vertPhase'
export type Layer = Record<NumericKey, number> & {
  type: EffectType
  centerX: number
  centerY: number
  background: string
  invertLuminosity: boolean
  flipHorizontal: boolean
  flipVertical: boolean
  proportional: boolean
}
export const effectNames: Record<EffectType, string> = {
  hsl: 'HSL Adjust', lab: 'LAB Adjust', invert: 'Invert', mirror: 'Mirror', tv: 'TV Simulator', flip: 'Dunaj Flip', pinch: 'Pinch / Punch', swirl: 'Swirl', wave: 'Wave',
}
export const defaults = (type: EffectType = 'hsl'): Layer => ({
  type, hue: 0, saturation: 1, luminance: 1, brightness: 1, channelA: 0, channelB: 0, desaturate: 0, blend: 1, angle: 0,
  centerX: 0.5, centerY: 0.5, background: '#000000', invertLuminosity: false,
  lineSync: 1, verticalSync: 1, detailZoom: 1, flipHorizontal: false, flipVertical: false,
  strength: 1, scaleX: 1, scaleY: 1, proportional: true,
  horizFreq: 0, vertFreq: 0, horizAmp: 0, vertAmp: 0, horizPhase: 0, vertPhase: 0,
})
export const fields = (type: EffectType): Array<[NumericKey, string, number, number]> => {
  if (type === 'hsl') return [
    ['hue', 'Hue add', 0, 1], ['saturation', 'Saturation', 0, 2], ['luminance', 'Luminance', 0, 2],
  ]
  if (type === 'lab') return [
    ['brightness', 'Brightness', 0, 2], ['channelA', 'Channel a', -1, 1],
    ['channelB', 'Channel b', -1, 1], ['desaturate', 'Desaturate', 0, 1],
  ]
  if (type === 'invert') return [['blend', 'Blend amount', 0, 1]]
  if (type === 'mirror') return [['angle', 'Mirror angle (degrees)', -180, 180]]
  if (type === 'tv') return [
    ['lineSync', 'Line sync', 0, 1], ['verticalSync', 'Vertical sync', 0, 1], ['detailZoom', 'Detail zoom', 1, 4],
  ]
  if (type === 'pinch' || type === 'swirl') return [
    ['strength', 'Amount', -1, 1], ['scaleX', 'Horizontal scale', 0, 1], ['scaleY', 'Vertical scale', 0, 1],
  ]
  if (type === 'wave') return [
    ['horizFreq', 'Horizontal frequency', 0, 32], ['vertFreq', 'Vertical frequency', 0, 32],
    ['horizAmp', 'Horizontal amplitude', 0, 0.5], ['vertAmp', 'Vertical amplitude', 0, 0.5],
    ['horizPhase', 'Horizontal phase', 0, Math.PI * 2], ['vertPhase', 'Vertical phase', 0, Math.PI * 2],
  ]
  return []
}
export function parseChain(value: unknown): Layer[] {
  if (!value || typeof value !== 'object' || !('version' in value) ||
      (value.version !== 2 && value.version !== 3 && value.version !== 4) ||
      !('layers' in value) || !Array.isArray(value.layers) || value.layers.length > 32) {
    throw new Error('Expected a version 2, 3 or 4 chain with up to 32 layers.')
  }
  return value.layers.map((raw: unknown) => {
    if (!raw || typeof raw !== 'object' || !('type' in raw) ||
        typeof raw.type !== 'string' || !Object.hasOwn(effectNames, raw.type)) throw new Error('Unknown effect type.')
    const layer = defaults(raw.type as EffectType)
    const record = raw as Record<string, unknown>
    for (const [key, , min, max] of fields(layer.type)) {
      const n = record[key]
      if (typeof n !== 'number' || !Number.isFinite(n) || n < min || n > max) throw new Error('Invalid effect argument.')
      layer[key] = n
    }
    if (layer.type === 'lab') {
      if (typeof record.invertLuminosity !== 'boolean') throw new Error('Invalid luminosity inversion setting.')
      layer.invertLuminosity = record.invertLuminosity
    }
    if ((layer.type === 'mirror' && (value.version === 3 || value.version === 4)) || ((layer.type === 'pinch' || layer.type === 'swirl') && value.version === 4)) {
      for (const key of ['centerX', 'centerY'] as const) {
        const n = record[key]
        if (typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n > 1) throw new Error('Invalid mirror position.')
        layer[key] = n
      }
      if (layer.type === 'mirror') {
        if (typeof record.background !== 'string' || !/^#[0-9a-f]{6}$/i.test(record.background)) throw new Error('Invalid background color.')
        layer.background = record.background
      } else {
        if (typeof record.proportional !== 'boolean') throw new Error('Invalid proportional setting.')
        layer.proportional = record.proportional
      }
    }
    if (layer.type === 'flip') {
      if (typeof record.flipHorizontal !== 'boolean' || typeof record.flipVertical !== 'boolean') throw new Error('Invalid flip settings.')
      layer.flipHorizontal = record.flipHorizontal
      layer.flipVertical = record.flipVertical
    }
    return layer
  })
}

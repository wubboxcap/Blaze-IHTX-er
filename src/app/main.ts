import './style.css'
import { defaults, effectNames, fields, parseChain } from './effects'
import type { EffectType, Layer } from './effects'
import { parsePitches } from './multipitch'
import type { ExportPlan } from './preflight'


const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const form = element<HTMLFormElement>('editor')
const source = element<HTMLInputElement>('source')
const layersEl = element<HTMLDivElement>('layers')
const add = element<HTMLButtonElement>('add-layer')
const chainFile = element<HTMLInputElement>('chain-file')
const status = element<HTMLParagraphElement>('status')
const progress = element<HTMLProgressElement>('progress')
const result = element<HTMLVideoElement>('result')
const download = element<HTMLAnchorElement>('download')
const cancel = element<HTMLButtonElement>('cancel')
let layers: Layer[] = [defaults()]
let pitches = [0]
let controller: AbortController | undefined
let planPromise: Promise<ExportPlan> | undefined
let selectionVersion = 0
let resultUrl: string | undefined

function message(text: string) { status.textContent = text }
function button(text: string, label: string, action: () => void, disabled = false) {
  const b = document.createElement('button')
  b.type = 'button'
  b.textContent = text
  b.setAttribute('aria-label', label)
  b.disabled = disabled
  b.addEventListener('click', action)
  return b
}
function positionControl(layer: Layer) {
  const group = document.createElement('div')
  group.className = 'position-control'
  const title = document.createElement('span')
  title.textContent = 'Position'
  const pad = document.createElement('button')
  pad.type = 'button'
  pad.className = 'position-pad'
  const knob = document.createElement('span')
  knob.className = 'position-knob'
  pad.append(knob)
  const value = document.createElement('output')
  const update = () => {
    knob.style.left = `${layer.centerX * 100}%`
    knob.style.top = `${layer.centerY * 100}%`
    const text = `${layer.centerX.toFixed(3)}  ${layer.centerY.toFixed(3)}`
    value.textContent = text
    pad.setAttribute('aria-label', `Effect position ${text}. Use arrow keys to move.`)
  }
  const set = (x: number, y: number) => {
    layer.centerX = Math.min(1, Math.max(0, x))
    layer.centerY = Math.min(1, Math.max(0, y))
    update()
  }
  const move = (event: PointerEvent) => {
    const rect = pad.getBoundingClientRect()
    set((event.clientX - rect.left) / rect.width, (event.clientY - rect.top) / rect.height)
  }
  pad.addEventListener('pointerdown', event => {
    if (pad.disabled) return
    pad.setPointerCapture(event.pointerId)
    move(event)
  })
  pad.addEventListener('pointermove', event => { if (pad.hasPointerCapture(event.pointerId)) move(event) })
  pad.addEventListener('keydown', event => {
    const delta = event.shiftKey ? 0.1 : 0.01
    const directions: Record<string, [number, number]> = {
      ArrowLeft: [-delta, 0], ArrowRight: [delta, 0], ArrowUp: [0, -delta], ArrowDown: [0, delta],
    }
    const direction = directions[event.key]
    if (!direction) return
    event.preventDefault()
    set(layer.centerX + direction[0], layer.centerY + direction[1])
  })
  pad.addEventListener('dblclick', () => set(0.5, 0.5))
  update()
  group.append(title, pad, value)
  return group
}
function renderPitches() {
  const list = element<HTMLDivElement>('pitch-list')
  list.replaceChildren()
  pitches.forEach((pitch, index) => {
    const row = document.createElement('div')
    row.className = 'pitch-row'
    const label = document.createElement('label')
    label.textContent = `Pitch ${index + 1}`
    const slider = document.createElement('input')
    slider.type = 'range'
    slider.min = '-72'; slider.max = '72'; slider.step = '0.0001'
    slider.value = String(pitch)
    const value = document.createElement('input')
    value.type = 'number'
    value.min = '-72'; value.max = '72'; value.step = '0.0001'
    value.required = true
    value.value = pitch.toFixed(4)
    value.setAttribute('aria-label', `Pitch ${index + 1} in semitones`)
    slider.addEventListener('input', () => {
      pitches[index] = slider.valueAsNumber
      value.value = pitches[index].toFixed(4)
    })
    value.addEventListener('input', () => {
      if (value.validity.valid && Number.isFinite(value.valueAsNumber)) {
        pitches[index] = value.valueAsNumber
        slider.value = String(pitches[index])
      }
    })
    value.addEventListener('change', () => {
      const n = value.valueAsNumber
      pitches[index] = Number.isFinite(n) ? Math.round(Math.max(-72, Math.min(72, n)) * 10000) / 10000 : pitches[index]
      value.value = pitches[index].toFixed(4)
      slider.value = String(pitches[index])
    })
    label.append(slider)
    row.append(label, value, button('×', `Remove pitch ${index + 1}`, () => {
      pitches.splice(index, 1); renderPitches()
    }, pitches.length === 1))
    list.append(row)
  })
}
element('add-pitch').addEventListener('click', () => { pitches.push(0); renderPitches() })
function renderLayers() {
  layersEl.replaceChildren()
  layers.forEach((layer, index) => {
    const card = document.createElement('article')
    card.className = 'layer'
    const head = document.createElement('div')
    head.className = 'layer-head'
    const title = document.createElement('h3')
    title.textContent = `Effect Layer ${index + 1}`
    const actions = document.createElement('div')
    actions.className = 'layer-actions'
    const move = (offset: number) => {
      const to = index + offset
      if (to < 0 || to >= layers.length) return
      ;[layers[index], layers[to]] = [layers[to], layers[index]]
      renderLayers()
    }
    actions.append(
      button('↑', 'Move layer up', () => move(-1), index === 0),
      button('↓', 'Move layer down', () => move(1), index === layers.length - 1),
      button('−', 'Remove layer', () => { layers.splice(index, 1); renderLayers() }),
    )
    head.append(title, actions)
    const label = document.createElement('label')
    label.textContent = 'Effect'
    const select = document.createElement('select')
    for (const [key, name] of Object.entries(effectNames)) {
      const option = document.createElement('option')
      option.value = key
      option.textContent = name
      select.append(option)
    }
    select.value = layer.type
    select.addEventListener('change', () => {
      layers[index] = defaults(select.value as EffectType)
      renderLayers()
    })
    label.append(select)
    const args = document.createElement('div')
    args.className = 'args'
    for (const [key, name, min, max] of fields(layer.type)) {
      const field = document.createElement('label')
      field.textContent = name
      const input = document.createElement('input')
      input.type = 'number'
      input.min = String(min)
      input.max = String(max)
      input.step = 'any'
      input.required = true
      input.value = String(layer[key])
      input.addEventListener('input', () => {
        if (input.validity.valid && Number.isFinite(input.valueAsNumber)) layer[key] = input.valueAsNumber
      })
      input.addEventListener('change', () => {
        const value = Number.isFinite(input.valueAsNumber) ? Math.min(max, Math.max(min, input.valueAsNumber)) : layer[key]
        layer[key] = value
        input.value = String(value)
      })
      field.append(input)
      args.append(field)
    }
    if (layer.type === 'lab') {
      const field = document.createElement('label')
      field.className = 'check'
      const input = document.createElement('input')
      input.type = 'checkbox'
      input.checked = layer.invertLuminosity
      input.addEventListener('change', () => { layer.invertLuminosity = input.checked })
      field.append(input, document.createTextNode('Invert Luminosity'))
      args.append(field)
    }
    if (layer.type === 'mirror') {
      const colorLabel = document.createElement('label')
      colorLabel.textContent = 'Background color'
      const color = document.createElement('input')
      color.type = 'color'
      color.value = layer.background
      color.addEventListener('input', () => { layer.background = color.value })
      colorLabel.append(color)
      args.append(colorLabel, positionControl(layer))
    }
    if (layer.type === 'pinch' || layer.type === 'swirl') {
      args.append(positionControl(layer))
      const field = document.createElement('label')
      field.className = 'check'
      const input = document.createElement('input')
      input.type = 'checkbox'
      input.checked = layer.proportional
      input.addEventListener('change', () => { layer.proportional = input.checked })
      field.append(input, document.createTextNode('Proportional scale'))
      args.append(field)
    }
    if (layer.type === 'flip') {
      for (const [key, text] of [['flipHorizontal', 'Horizontal flip'], ['flipVertical', 'Vertical flip']] as const) {
        const field = document.createElement('label')
        field.className = 'check'
        const input = document.createElement('input')
        input.type = 'checkbox'
        input.checked = layer[key]
        input.addEventListener('change', () => { layer[key] = input.checked })
        field.append(input, document.createTextNode(text))
        args.append(field)
      }
    }
    card.append(head, label, args)
    layersEl.append(card)
  })
  add.disabled = layers.length >= 32
}
add.addEventListener('click', () => {
  if (layers.length < 32) { layers.push(defaults()); renderLayers() }
})
source.addEventListener('change', () => {
  const version = ++selectionVersion
  planPromise = undefined
  element('output-config').textContent = 'Select a video to determine output settings.'
  element<HTMLInputElement>('output-fps').value = '60 fps requested'
  element('fps-badge').textContent = '60 FPS'
  const file = source.files?.[0]
  if (file && !/\.(mp4|mov|webm)$/i.test(file.name)) {
    source.value = ''
    element('source-info').textContent = 'Choose an MP4, MOV or WebM file.'
    return
  }
  element('source-info').textContent = file ? `${file.name} · ${(file.size / 1048576).toFixed(1)} MB` : 'No file selected.'
  if (!file) return
  element('output-config').textContent = 'Checking available codecs…'
  planPromise = import('./preflight').then(module => module.preflightFile(file))
  void planPromise.then(async plan => {
    const { describePlan } = await import('./preflight')
    if (version !== selectionVersion) return
    element('output-config').textContent = describePlan(plan)
    element<HTMLInputElement>('output-fps').value = `${plan.fps} fps`
    element('fps-badge').textContent = `${plan.fps} FPS`
  }).catch(error => {
    if (version === selectionVersion) element('output-config').textContent =
      error instanceof Error ? error.message : 'Codec preflight failed.'
  })
})
function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
element('save-chain').addEventListener('click', () => {
  saveFile(new Blob([JSON.stringify({ version: 4, layers, audio: { multiPitch: pitches } }, null, 2)], { type: 'application/json' }), 'blaze-effects.json')
})
element('load-chain').addEventListener('click', () => chainFile.click())
chainFile.addEventListener('change', async () => {
  const file = chainFile.files?.[0]
  if (!file) return
  try {
    if (file.size > 256 * 1024) throw new Error('Effect chain file is too large.')
    const data = JSON.parse(await file.text())
    const loadedLayers = parseChain(data)
    const loadedPitches = data.version === 4 ? parsePitches(data.audio?.multiPitch) : [0]
    layers = loadedLayers
    pitches = loadedPitches
    renderLayers()
    renderPitches()
    message('Effect chain loaded.')
  } catch (error) { message(error instanceof Error ? error.message : 'Could not load effect chain.') }
  finally { chainFile.value = '' }
})
function setBusy(busy: boolean) {
  for (const control of form.querySelectorAll<HTMLInputElement | HTMLButtonElement | HTMLSelectElement>('input,button,select')) {
    if (control === cancel) continue
    if (busy) {
      control.dataset.wasDisabled = String(control.disabled)
      control.disabled = true
    } else {
      control.disabled = control.dataset.wasDisabled === 'true'
      delete control.dataset.wasDisabled
    }
  }
  cancel.hidden = !busy
}
cancel.addEventListener('click', () => controller?.abort())
form.addEventListener('submit', async event => {
  event.preventDefault()
  if (controller) return
  const file = source.files?.[0]
  if (!file || !/\.(mp4|mov|webm)$/i.test(file.name)) { message('Choose an MP4, MOV or WebM file.'); return }
  const repetitions = element<HTMLInputElement>('repetitions').valueAsNumber
  const duration = element<HTMLInputElement>('duration').valueAsNumber
  const reverse = element<HTMLInputElement>('reverse').checked
  controller = new AbortController()
  setBusy(true)
  progress.hidden = false
  progress.value = 0
  result.hidden = true
  download.hidden = true
  result.removeAttribute('src')
  result.load()
  if (resultUrl) URL.revokeObjectURL(resultUrl)
  resultUrl = undefined
  try {
    const plan = planPromise ? await planPromise : undefined
    const { processVideo } = await import('./process')
    const output = await processVideo(file, {
      plan, layers: layers.map(layer => ({ ...layer })), pitches: [...pitches], repetitions, duration, reverse,
      signal: controller.signal,
      progress: (fraction, text) => { progress.value = fraction; message(text) },
    })
    resultUrl = URL.createObjectURL(output.blob)
    result.src = resultUrl
    result.hidden = false
    download.href = resultUrl
    download.download = `blaze-export.${output.extension}`
    download.hidden = false
    progress.value = 1
    message('Export ready.')
  } catch (error) {
    message(controller.signal.aborted ? 'Processing canceled.' : error instanceof Error ? error.message : 'Processing failed.')
    progress.value = 0
  } finally {
    controller = undefined
    setBusy(false)
  }
})
window.addEventListener('pagehide', () => {
  controller?.abort()
  if (resultUrl) URL.revokeObjectURL(resultUrl)
})
renderLayers()
renderPitches()

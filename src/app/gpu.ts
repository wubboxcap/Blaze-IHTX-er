import { VideoSample } from 'mediabunny'
import hsl from '../../vfx-shaders/HSL Adjust.glsl?raw'
import lab from '../../vfx-shaders/LAB Adjust.glsl?raw'
import invert from '../../vfx-shaders/Invert.glsl?raw'
import mirror from '../../vfx-shaders/Mirror.glsl?raw'
import tv from '../../vfx-shaders/TV Simulator.glsl?raw'
import flip from '../../vfx-shaders/Dunaj Flip.glsl?raw'
import pinch from '../../vfx-shaders/PinchPunch.glsl?raw'
import swirl from '../../vfx-shaders/Swirl.glsl?raw'
import wave from '../../vfx-shaders/Wave.glsl?raw'
import type { EffectType, Layer } from './effects'
import { adaptShader } from './shader-adapter'

const sources: Record<EffectType, string> = { hsl, lab, invert, mirror, tv, flip, pinch, swirl, wave }

const vertex = `#version 300 es
precision highp float;
uniform bool u_final;
out vec2 v_uv;
void main() {
  vec2 p=vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  v_uv=vec2(p.x, u_final ? 1.0-p.y : p.y);
  gl_Position=vec4(p*2.0-1.0,0.0,1.0);
}`

type Pass = {
  program: WebGLProgram
  final: WebGLUniformLocation | null
  uniforms: (width: number, height: number, time: number) => void
}

/** Runs all layers with GPU texture handoff. Only the last pass snapshots a frame. */
export class ShaderChain {
  private canvas: OffscreenCanvas
  private gl: WebGL2RenderingContext
  private passes: Pass[] = []
  private textures: WebGLTexture[] = []
  private buffers: WebGLFramebuffer[] = []
  private vao: WebGLVertexArrayObject | null = null
  private width = 0
  private height = 0
  private closed = false
  private readonly floatBuffers: boolean

  constructor(layers: Layer[]) {
    this.canvas = new OffscreenCanvas(1, 1)
    const gl = this.canvas.getContext('webgl2', {
      alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance',
    })
    if (!gl) throw new Error('Offscreen WebGL2 is unavailable.')
    this.gl = gl
    this.floatBuffers = !!gl.getExtension('EXT_color_buffer_float')
    const compile = (type: number, source: string) => {
      const shader = gl.createShader(type)
      if (!shader) throw new Error('Cannot create shader.')
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        const error = gl.getShaderInfoLog(shader)
        gl.deleteShader(shader)
        throw new Error(error || 'Shader compilation failed.')
      }
      return shader
    }
    let vs: WebGLShader | undefined
    try {
      vs = compile(gl.VERTEX_SHADER, vertex)
      const programs = new Map<EffectType, WebGLProgram>()
      for (const layer of layers) {
        let program = programs.get(layer.type)
        if (!program) {
          const fs = compile(gl.FRAGMENT_SHADER, adaptShader(sources[layer.type]))
          program = gl.createProgram() ?? undefined
          if (!program) { gl.deleteShader(fs); throw new Error('Cannot create shader program.') }
          gl.attachShader(program, vs)
          gl.attachShader(program, fs)
          gl.linkProgram(program)
          gl.deleteShader(fs)
          if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
            const error = gl.getProgramInfoLog(program)
            gl.deleteProgram(program)
            throw new Error(error || 'Shader linking failed.')
          }
          programs.set(layer.type, program)
        }
        const p = program
        const loc = (name: string) => gl.getUniformLocation(p, name)
        const final = loc('u_final')
        const hue = loc('u_hue_add'), sat = loc('u_saturation'), lum = loc('u_luminance')
        const brightness = loc('u_brightness'), channelA = loc('u_channel_a'), channelB = loc('u_channel_b')
        const invertLuminosity = loc('u_invert_lum'), desaturate = loc('u_desaturate')
        const blend = loc('uBlendAmount'), angle = loc('u_Angle')
        const center = loc('u_Center'), background = loc('u_Background'), resolution = loc('u_Resolution')
        const line = loc('u_lineSync'), vertical = loc('u_vOffset'), zoom = loc('u_detailZoom')
        const time = loc('u_time'), freq = loc('u_baseFreq'), speed = loc('u_evolveSpeed')
        const tear = loc('u_maxTear'), edge = loc('u_edgeMode'), view = loc('u_viewMode'), split = loc('u_splitX')
        const flipH = loc('u_flip_horizontal'), flipV = loc('u_flip_vertical')
        const amount = loc('u_amount'), sx = loc('u_scale_x'), sy = loc('u_scale_y')
        const sh = loc('u_scaling_h'), sv = loc('u_scaling_v'), prop = loc('u_proportional')
        const cx = loc('u_center_x'), cy = loc('u_center_y'), uvCenter = loc('u_center'), res = loc('u_resolution')
        const hf = loc('u_horizFreq'), vf = loc('u_vertFreq'), ha = loc('u_horizAmp'), va = loc('u_vertAmp')
        const hp = loc('u_horizPhase'), vp = loc('u_vertPhase')
        const rgb = [1, 3, 5].map(i => parseInt(layer.background.slice(i, i + 2), 16) / 255)
        this.passes.push({ program: p, final, uniforms: (w, h, t) => {
          if (layer.type === 'hsl') {
            gl.uniform1f(hue, layer.hue); gl.uniform1f(sat, layer.saturation); gl.uniform1f(lum, layer.luminance)
          } else if (layer.type === 'lab') {
            gl.uniform1f(brightness, layer.brightness); gl.uniform1f(channelA, layer.channelA)
            gl.uniform1f(channelB, layer.channelB); gl.uniform1i(invertLuminosity, Number(layer.invertLuminosity))
            gl.uniform1f(desaturate, layer.desaturate)
          } else if (layer.type === 'invert') gl.uniform1f(blend, layer.blend)
          else if (layer.type === 'mirror') {
            gl.uniform1f(angle, layer.angle); gl.uniform2f(center, layer.centerX, layer.centerY)
            gl.uniform4f(background, rgb[0], rgb[1], rgb[2], 1); gl.uniform2f(resolution, w, h)
          } else if (layer.type === 'tv') {
            gl.uniform1f(line, layer.lineSync); gl.uniform1f(vertical, layer.verticalSync)
            gl.uniform1f(zoom, layer.detailZoom); gl.uniform1f(time, t)
            gl.uniform1f(freq, 5.75); gl.uniform1f(speed, 6.5); gl.uniform1f(tear, 1)
            gl.uniform1i(edge, 0); gl.uniform1i(view, 0); gl.uniform1f(split, 0.5)
          } else if (layer.type === 'flip') {
            gl.uniform1i(flipH, Number(layer.flipHorizontal)); gl.uniform1i(flipV, Number(layer.flipVertical))
          } else if (layer.type === 'pinch' || layer.type === 'swirl') {
            gl.uniform1f(amount, layer.strength); gl.uniform1i(prop, Number(layer.proportional))
            gl.uniform2f(res, w, h)
            if (layer.type === 'pinch') {
              gl.uniform1f(sx, layer.scaleX); gl.uniform1f(sy, layer.scaleY)
              gl.uniform1f(cx, layer.centerX); gl.uniform1f(cy, layer.centerY)
            } else {
              gl.uniform1f(sh, layer.scaleX); gl.uniform1f(sv, layer.scaleY)
              gl.uniform2f(uvCenter, layer.centerX - 0.5, layer.centerY - 0.5)
            }
          } else if (layer.type === 'wave') {
            gl.uniform1f(hf, layer.horizFreq); gl.uniform1f(vf, layer.vertFreq)
            gl.uniform1f(ha, layer.horizAmp); gl.uniform1f(va, layer.vertAmp)
            gl.uniform1f(hp, layer.horizPhase); gl.uniform1f(vp, layer.vertPhase)
          }
        } })
      }
      this.vao = gl.createVertexArray()
      if (!this.vao) throw new Error('Cannot create vertex array.')
      for (let i = 0; i < 3; i++) {
        const texture = gl.createTexture()
        if (!texture) throw new Error('Cannot create texture.')
        this.textures.push(texture)
        gl.bindTexture(gl.TEXTURE_2D, texture)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      }
      for (let i = 0; i < 2; i++) {
        const fb = gl.createFramebuffer()
        if (!fb) throw new Error('Cannot create framebuffer.')
        this.buffers.push(fb)
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb)
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.textures[i + 1], 0)
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    } catch (error) {
      this.close()
      throw error
    } finally { if (vs) gl.deleteShader(vs) }
  }

  apply(sample: VideoSample, cycles = 1, time = 0): VideoSample {
    if (this.closed || this.gl.isContextLost()) throw new Error('GPU context is unavailable.')
    if (!this.passes.length) return sample.clone()
    const frame = sample.toVideoFrame()
    const gl = this.gl
    try {
      const w = frame.displayWidth, h = frame.displayHeight
      if (w !== this.width || h !== this.height) {
        this.width = w; this.height = h
        this.canvas.width = w; this.canvas.height = h
        for (let i = 1; i < 3; i++) {
          gl.bindTexture(gl.TEXTURE_2D, this.textures[i])
          gl.texImage2D(gl.TEXTURE_2D, 0, this.floatBuffers ? gl.RGBA16F : gl.RGBA8, w, h, 0, gl.RGBA, this.floatBuffers ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null)
          gl.bindFramebuffer(gl.FRAMEBUFFER, this.buffers[i - 1])
          if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('GPU framebuffer is incomplete.')
        }
        gl.viewport(0, 0, w, h)
      }
      gl.bindVertexArray(this.vao)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, this.textures[0])
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, frame)
      let input = this.textures[0]
      for (let i = 0; i < this.passes.length * cycles; i++) {
        const pass = this.passes[i % this.passes.length]
        const final = i === this.passes.length * cycles - 1
        gl.bindFramebuffer(gl.FRAMEBUFFER, final ? null : this.buffers[i % 2])
        gl.bindTexture(gl.TEXTURE_2D, input)
        gl.useProgram(pass.program)
        gl.uniform1i(pass.final, final ? 1 : 0)
        pass.uniforms(w, h, time)
        gl.drawArrays(gl.TRIANGLES, 0, 3)
        if (!final) input = this.textures[1 + i % 2]
      }
      const output = new VideoFrame(this.canvas, {
        timestamp: sample.microsecondTimestamp, duration: sample.microsecondDuration || undefined,
      })
      return new VideoSample(output, { rotation: sample.rotation, flip: sample.flip })
    } finally { frame.close() }
  }

  close() {
    if (this.closed) return
    this.closed = true
    const gl = this.gl
    for (const program of new Set(this.passes.map(p => p.program))) gl.deleteProgram(program)
    for (const texture of this.textures) gl.deleteTexture(texture)
    for (const fb of this.buffers) gl.deleteFramebuffer(fb)
    gl.deleteVertexArray(this.vao)
  }
}

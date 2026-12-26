import { VideoSample } from 'mediabunny'

const vertexSource = `#version 300 es
precision highp float;
out vec2 v_uv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  v_uv = vec2(p.x, 1.0 - p.y);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`

/** GLSL ES 3.00 function body. UV coordinates start at the top left. */
export const identityShader = 'vec4 shade(vec4 color, vec2 uv) { return color; }'

/**
 * Headless GPU frame processor. Reuses the GL program, texture and offscreen
 * surface. No canvas is attached to the DOM. The returned sample is owned by
 * the caller and must be closed.
 */
export class FrameShader {
  private readonly canvas: OffscreenCanvas
  private readonly gl: WebGL2RenderingContext
  private readonly program: WebGLProgram
  private readonly texture: WebGLTexture
  private readonly vao: WebGLVertexArrayObject
  private width = 0
  private height = 0
  private closed = false

  constructor(shade = identityShader) {
    this.canvas = new OffscreenCanvas(1, 1)
    const gl = this.canvas.getContext('webgl2', {
      alpha: false, antialias: false, depth: false, stencil: false,
      preserveDrawingBuffer: false, powerPreference: 'high-performance',
    })
    if (!gl) throw new Error('Offscreen WebGL2 is unavailable')
    this.gl = gl
    const compile = (type: number, source: string) => {
      const shader = gl.createShader(type)
      if (!shader) throw new Error('Cannot create shader')
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        const message = gl.getShaderInfoLog(shader)
        gl.deleteShader(shader)
        throw new Error(message || 'Shader compilation failed')
      }
      return shader
    }
    const vertex = compile(gl.VERTEX_SHADER, vertexSource)
    let fragment: WebGLShader
    try {
      fragment = compile(gl.FRAGMENT_SHADER, `#version 300 es
precision highp float;
uniform sampler2D u_frame;
in vec2 v_uv;
out vec4 outColor;
${shade}
void main() { outColor = shade(texture(u_frame, v_uv), v_uv); }`)
    } catch (error) {
      gl.deleteShader(vertex)
      throw error
    }
    const program = gl.createProgram()
    if (!program) {
      gl.deleteShader(vertex)
      gl.deleteShader(fragment)
      throw new Error('Cannot create shader program')
    }
    gl.attachShader(program, vertex)
    gl.attachShader(program, fragment)
    gl.linkProgram(program)
    gl.deleteShader(vertex)
    gl.deleteShader(fragment)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const message = gl.getProgramInfoLog(program)
      gl.deleteProgram(program)
      throw new Error(message || 'Shader linking failed')
    }
    const texture = gl.createTexture()
    const vao = gl.createVertexArray()
    if (!texture || !vao) {
      gl.deleteTexture(texture)
      gl.deleteVertexArray(vao)
      gl.deleteProgram(program)
      throw new Error('Cannot create GPU resources')
    }
    this.program = program
    this.texture = texture
    this.vao = vao
    gl.useProgram(program)
    gl.bindVertexArray(vao)
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  }

  /** Processes a sample without consuming it. Preserve timing and orientation metadata. */
  apply(sample: VideoSample): VideoSample {
    if (this.closed || this.gl.isContextLost()) throw new Error('Shader context is closed or lost')
    const frame = sample.toVideoFrame()
    try {
      const gl = this.gl
      const width = frame.displayWidth
      const height = frame.displayHeight
      if (width !== this.width || height !== this.height) {
        this.canvas.width = width
        this.canvas.height = height
        this.width = width
        this.height = height
        gl.viewport(0, 0, width, height)
      }
      gl.useProgram(this.program)
      gl.bindVertexArray(this.vao)
      gl.bindTexture(gl.TEXTURE_2D, this.texture)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, frame)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      // VideoFrame snapshots the offscreen surface for the encoder.
      const result = new VideoFrame(this.canvas, {
        timestamp: sample.microsecondTimestamp,
        duration: sample.microsecondDuration,
      })
      return new VideoSample(result, { rotation: sample.rotation, flip: sample.flip })
    } finally {
      frame.close()
    }
  }

  close() {
    if (this.closed) return
    this.closed = true
    this.gl.deleteTexture(this.texture)
    this.gl.deleteVertexArray(this.vao)
    this.gl.deleteProgram(this.program)
  }
}

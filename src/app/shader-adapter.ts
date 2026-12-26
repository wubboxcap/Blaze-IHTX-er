// Adapt the supplied desktop GLSL and legacy GLSL to the WebGL2 fragment interface.
export function adaptShader(source: string): string {
  const body = source
    .replace(/^\s*#version[^\n]*\n/gm, '')
    .replace(/#ifdef GL_ES[\s\S]*?#endif\s*/g, '')
    .replace(/precision\s+(?:lowp|mediump|highp)\s+float\s*;/g, '')
    .replace(/\b(?:in|varying)\s+vec2\s+(?:v_uv|vTexCoord|v_TexCoord|v_texCoord|v_texcoord)\s*;/g, '')
    .replace(/\bout\s+vec4\s+(?:fragColor|frag_color)\s*;/g, '')
    .replace(/\bfrag_color\b/g, 'fragColor')
    .replace(/\b(?:vTexCoord|v_TexCoord|v_texCoord|v_texcoord|v_uv)\b/g, 'v_uv')
    .replace(/\bgl_FragColor\b/g, 'fragColor')
    .replace(/\btexture2D\s*\(/g, 'texture(')
  return `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 fragColor;
${body}`
}


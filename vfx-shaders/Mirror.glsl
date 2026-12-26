#ifdef GL_ES
precision mediump float;
#endif

// Inputs
varying vec2 v_TexCoord;           // Texture coordinate in normalized range [0.0, 1.0]

// Vegas Pro Mirror Uniforms
uniform sampler2D u_Texture;       // Input video/image texture
uniform float u_Angle;             // Mirror angle in degrees [-180.0, 180.0], default 0.0
uniform vec2 u_Center;             // Mirror center, normalized [0.0, 1.0], default (0.5, 0.5)
uniform vec4 u_Background;         // Background color, default (0.0, 0.0, 0.0, 1.0)
uniform vec2 u_Resolution;         // Canvas/texture resolution

void main() {
    // 1. Calculate aspect ratio
    float aspect = u_Resolution.x / u_Resolution.y;

    // 2. Compute normal vector matching Vegas Pro convention:
    // 0 deg -> N = (0, -1)   [Horizontal axis, reflects top to bottom]
    // 90 deg -> N = (1, 0)   [Vertical axis, reflects left to right]
    float rad = radians(u_Angle);
    vec2 N = vec2(sin(rad), -cos(rad));

    // 3. Translate coordinate relative to Center and adjust for aspect ratio
    vec2 p = v_TexCoord - u_Center;
    vec2 p_aspect = vec2(p.x * aspect, p.y);

    // 4. Calculate signed distance to the mirror plane
    float d = dot(p_aspect, N);

    // 5. If on the reflection side (d > 0.0), mirror across the plane
    if (d > 0.0) {
        p_aspect -= 2.0 * d * N;
    }

    // 6. Convert back from aspect space to standard UV space
    vec2 uv_mirrored = u_Center + vec2(p_aspect.x / aspect, p_aspect.y);

    // 7. Bounds check: sample texture if inside [0, 1], otherwise use background color
    if (uv_mirrored.x >= 0.0 && uv_mirrored.x <= 1.0 &&
        uv_mirrored.y >= 0.0 && uv_mirrored.y <= 1.0) {
        gl_FragColor = texture2D(u_Texture, uv_mirrored);
    } else {
        gl_FragColor = u_Background;
    }
}

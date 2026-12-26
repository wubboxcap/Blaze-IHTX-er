#version 120

// Input textures and resolution
uniform sampler2D u_texture;        // Input video frame / texture
uniform vec2 u_resolution;          // Dimensions of the texture (width, height)

// Vegas Pro Swirl Arguments
uniform float u_amount;             // Swirl strength: min -1.000, max 1.000, default 1.000
uniform float u_scaling_h;          // Scaling horizontal: min 0.000, max 1.000, default 1.000
uniform float u_scaling_v;          // Scaling vertical: min 0.000, max 1.000, default 1.000
uniform bool u_proportional;        // Maintain proportional scaling (scaling_v = scaling_h)
uniform vec2 u_center;              // Center offset: min (0.0, 0.0), max (1.0, 1.0), default (0.0, 0.0) -> center

varying vec2 v_texCoord;            // Texture coordinate in [0.0, 1.0] range

void main() {
    // Center point in texture space
    vec2 centerUV = vec2(0.5, 0.5) + u_center;

    // Vector from center in pixel space (dependent on frame width and height)
    vec2 p_pixels = (v_texCoord - centerUV) * u_resolution;

    // Apply proportional setting: forces vertical scale to match horizontal scale
    float sh = max(u_scaling_h, 0.001);
    float sv = u_proportional ? sh : max(u_scaling_v, 0.001);

    // Swirl radius in pixels dependent on frame dimensions and scaling parameters
    vec2 radius = 0.5 * u_resolution * vec2(sh, sv);

    // Normalized coordinate within the swirl bounds
    vec2 p_norm = p_pixels / radius;
    float r = length(p_norm);

    vec2 targetUV;

    if (r < 1.0) {
        // Swirl amount divided by 2.0
        float half_amount = u_amount / 2.0;
        
        // Vegas swirl angle with quadratic falloff
        float max_angle = half_amount * (6.0 * 6.28318530718);
        float factor = 1.0 - r;
        float angle = max_angle * (factor * factor);

        // Rotate in elliptical scale space
        float c = cos(angle);
        float s = sin(angle);
        vec2 rot_norm = vec2(
            p_norm.x * c - p_norm.y * s,
            p_norm.x * s + p_norm.y * c
        );

        // Convert back from pixel space to UV texture space
        vec2 rot_pixels = rot_norm * radius;
        targetUV = centerUV + rot_pixels / u_resolution;
    } else {
        targetUV = v_texCoord;
    }

    targetUV = clamp(targetUV, 0.0, 1.0);
    gl_FragColor = texture2D(u_texture, targetUV);
}

#version 330 core
// Effect Name: Pinch / Punch
in vec2 v_uv; // 0.0 to 1.0
out vec4 fragColor;

uniform sampler2D u_tex;
uniform vec2 u_resolution;      // (W, H)
uniform float u_amount;         // arg:0 (-1.0 to 1.0, default 1.0)
uniform float u_scale_x;        // arg:1 (0.0 to 1.0, default 1.0)
uniform float u_scale_y;        // arg:2 (0.0 to 1.0, default 1.0)
uniform bool u_proportional;    // default true
uniform float u_center_x;       // arg:3 (0.0 to 1.0, default 0.5)
uniform float u_center_y;       // arg:4 (0.0 to 1.0, default 0.5)

const float PI = 3.14159265358979323846;

vec2 pinchPunchUV(vec2 uv, vec2 res) {
    float sx = u_scale_x;
    float sy = u_proportional ? u_scale_x : u_scale_y;

    vec2 centerPx = vec2(u_center_x, u_center_y) * res;
    vec2 deltaPx = (uv * res) - centerPx;

    vec2 denomPx = vec2(sx, sy) * 0.5 * res;
    float nx = (denomPx.x > 1e-5) ? (deltaPx.x / denomPx.x) : 0.0;
    float ny = (denomPx.y > 1e-5) ? (deltaPx.y / denomPx.y) : 0.0;

    float r = min(length(vec2(nx, ny)), 1.0);
    float r2 = r * r;
    float falloff = (1.0 - r2) * (1.0 - r2);

    float factor = 1.0 - ((u_amount / 4.0) * PI) * falloff;
    return (centerPx + deltaPx * factor) / res;
}

void main() {
    vec2 srcUV = clamp(pinchPunchUV(v_uv, u_resolution), 0.0, 1.0);
    fragColor = texture(u_tex, srcUV);
}

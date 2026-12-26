#version 300 es
precision highp float;

uniform sampler2D u_texture;
uniform float u_time;
uniform float u_vOffset; // default 1.000 max 1.000 min 0.000
uniform float u_lineSync; // default: 1.000 max 1.000 min 0.000
uniform float u_detailZoom; // default: 1.000 min 1.000 max 4.000
uniform float u_baseFreq; // always stays as 5.75 (do not include in editor args)
uniform float u_evolveSpeed; // always stays as 6.50 (do not include in editor args)
uniform float u_maxTear; // always stays as 1 (do not include in editor args)
uniform int u_edgeMode; // always stays as wrap (0) (do not include in editor args)
uniform int u_viewMode; // unknown. but make it apply to video source
uniform float u_splitX; // unknown

in vec2 v_uv;
out vec4 fragColor;

float q4(float v) {
    return floor(v * 10000.0 + 0.5) / 10000.0;
}

// Deterministic 2D hash with fixed seed offset 13.37
float hash21(vec2 p) {
    p += vec2(13.37, 13.37);
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
}

vec2 grad2D(vec2 p) {
    float angle = hash21(p) * 6.28318530718;
    return vec2(cos(angle), sin(angle));
}

float fade(float t) {
    return t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
}

float perlin2D(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = vec2(fade(f.x), fade(f.y));

    float n00 = dot(grad2D(i + vec2(0.0, 0.0)), f - vec2(0.0, 0.0));
    float n10 = dot(grad2D(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0));
    float n01 = dot(grad2D(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0));
    float n11 = dot(grad2D(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0));

    return mix(mix(n00, n10, u.x), mix(n01, n11, u.x), u.y);
}

float fbm2D(vec2 p) {
    float v = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 3; i++) {
        v += amp * perlin2D(p);
        p *= 2.02;
        amp *= 0.5;
    }
    return v;
}

void main() {
    float lineSync   = q4(clamp(u_lineSync, 0.0, 1.0));
    float detailZoom = q4(clamp(u_detailZoom, 1.0, 4.0));

    vec2 uv = vec2(v_uv.x, fract(v_uv.y + u_vOffset));

    float tearAmount = 1.0 - lineSync;
    float effectiveFreq = u_baseFreq / detailZoom;
    vec2 noiseCoord = vec2(uv.y * effectiveFreq, u_time * u_evolveSpeed);
    float disp = fbm2D(noiseCoord);

    float mapVis = clamp(disp * 0.5 + 0.5, 0.0, 1.0);
    vec4 mapColor = vec4(vec3(mapVis), 1.0);

    if (u_viewMode == 1) {
        fragColor = mapColor;
        return;
    }

    float shiftedX = uv.x + disp * tearAmount * u_maxTear;
    vec4 tvColor;
    if (u_edgeMode == 0) {
        uv.x = fract(shiftedX);
        tvColor = texture(u_texture, uv);
    } else if (u_edgeMode == 1) {
        uv.x = clamp(shiftedX, 0.0, 1.0);
        tvColor = texture(u_texture, uv);
    } else {
        if (shiftedX < 0.0 || shiftedX > 1.0) {
            tvColor = vec4(0.0, 0.0, 0.0, 1.0);
        } else {
            uv.x = shiftedX;
            tvColor = texture(u_texture, uv);
        }
    }

    if (u_viewMode == 2) {
        if (abs(v_uv.x - u_splitX) < 0.0025) {
            fragColor = vec4(0.20, 0.83, 0.60, 1.0);
        } else if (v_uv.x < u_splitX) {
            fragColor = tvColor;
        } else {
            fragColor = mapColor;
        }
        return;
    }

    fragColor = tvColor;
}
#version 330 core

in vec2 v_uv;
out vec4 fragColor;

uniform sampler2D u_texture;
uniform float u_hue_add;     // [0.0, 1.0], default 0.0 (wraps modulo 1.0)
uniform float u_saturation;  // [0.0, 2.0], default 1.0 (0.0 = grayscale)
uniform float u_luminance;   // [0.0, 2.0], default 1.0 (multiplier)

vec3 rgb_to_hsl(vec3 c) {
    float maxC = max(c.r, max(c.g, c.b));
    float minC = min(c.r, min(c.g, c.b));
    float delta = maxC - minC;

    float h = 0.0;
    float l = 0.5 * (maxC + minC);
    float s = 0.0;

    if (delta > 1e-6) {
        s = (l < 0.5)
            ? delta / max(maxC + minC, 1e-6)
            : delta / max(2.0 - maxC - minC, 1e-6);

        if (maxC == c.r) {
            h = (c.g - c.b) / delta + (c.g < c.b ? 6.0 : 0.0);
        } else if (maxC == c.g) {
            h = (c.b - c.r) / delta + 2.0;
        } else {
            h = (c.r - c.g) / delta + 4.0;
        }
        h /= 6.0;
    }

    return vec3(h, s, l);
}

float hue_to_rgb(float p, float q, float t) {
    t = fract(t);
    if (t < 1.0 / 6.0) return p + (q - p) * 6.0 * t;
    if (t < 1.0 / 2.0) return q;
    if (t < 2.0 / 3.0) return p + (q - p) * (2.0 / 3.0 - t) * 6.0;
    return p;
}

vec3 hsl_to_rgb(vec3 hsl) {
    float h = fract(hsl.x);
    float s = clamp(hsl.y, 0.0, 1.0);
    float l = clamp(hsl.z, 0.0, 1.0);

    if (s <= 1e-6) {
        return vec3(l);
    }

    float q = (l < 0.5) ? (l * (1.0 + s)) : (l + s - l * s);
    float p = 2.0 * l - q;

    return vec3(
        hue_to_rgb(p, q, h + 1.0 / 3.0),
        hue_to_rgb(p, q, h),
        hue_to_rgb(p, q, h - 1.0 / 3.0)
    );
}

vec3 vegas_hsl_adjust(vec3 rgb, float hueAdd, float satMult, float lumMult) {
    vec3 hsl = rgb_to_hsl(rgb);
    hsl.x = fract(hsl.x + hueAdd);
    hsl.y = clamp(hsl.y * satMult, 0.0, 1.0);
    hsl.z = clamp(hsl.z * lumMult, 0.0, 1.0);
    return hsl_to_rgb(hsl);
}

void main() {
    vec4 tex = texture(u_texture, v_uv);

    // Un-premultiply if your pipeline uses premultiplied alpha; otherwise use tex.rgb directly.
    vec3 straight = (tex.a > 1e-5) ? (tex.rgb / tex.a) : vec3(0.0);
    vec3 adjusted = vegas_hsl_adjust(straight, u_hue_add, u_saturation, u_luminance);

    fragColor = vec4(adjusted * tex.a, tex.a);
}

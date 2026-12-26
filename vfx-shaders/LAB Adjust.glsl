#version 120 // Compatible with older and modern video host environments

// Uniforms matching Vegas Pro LAB Adjust parameters
uniform sampler2D u_texture;
varying vec2 v_texcoord;

uniform float u_brightness;      // min: 0.000, max: 2.000, default: 1.000
uniform float u_channel_a;       // min: -1.000, max: 1.000, default: 0.000
uniform float u_channel_b;       // min: -1.000, max: 1.000, default: 0.000
uniform bool  u_invert_lum;      // default: false
uniform float u_desaturate;      // min: 0.000, max: 1.000, default: 0.000

// D65 Standard Illuminant Reference White
const vec3 D65 = vec3(0.95047, 1.00000, 1.08883);

// Forward CIELAB transformation helper
float f_lab(float t) {
    return (t > 0.008856451) ? pow(t, 1.0 / 3.0) : (7.787037 * t + 16.0 / 116.0);
}

// Inverse CIELAB transformation helper
float f_inv_lab(float t) {
    float t3 = t * t * t;
    return (t3 > 0.008856451) ? t3 : ((t - 16.0 / 116.0) / 7.787037);
}

// sRGB to Linear RGB
vec3 srgb_to_linear(vec3 c) {
    return vec3(
        (c.r <= 0.04045) ? (c.r / 12.92) : pow((c.r + 0.055) / 1.055, 2.4),
        (c.g <= 0.04045) ? (c.g / 12.92) : pow((c.g + 0.055) / 1.055, 2.4),
        (c.b <= 0.04045) ? (c.b / 12.92) : pow((c.b + 0.055) / 1.055, 2.4)
    );
}

// Linear RGB to sRGB
vec3 linear_to_srgb(vec3 c) {
    vec3 clamped = clamp(c, 0.0, 1.0);
    return vec3(
        (clamped.r <= 0.0031308) ? (clamped.r * 12.92) : (1.055 * pow(clamped.r, 1.0 / 2.4) - 0.055),
        (clamped.g <= 0.0031308) ? (clamped.g * 12.92) : (1.055 * pow(clamped.g, 1.0 / 2.4) - 0.055),
        (clamped.b <= 0.0031308) ? (clamped.b * 12.92) : (1.055 * pow(clamped.b, 1.0 / 2.4) - 0.055)
    );
}

// Linear RGB to XYZ (D65)
vec3 rgb_to_xyz(vec3 rgb) {
    float x = rgb.r * 0.4124564 + rgb.g * 0.3575761 + rgb.b * 0.1804375;
    float y = rgb.r * 0.2126729 + rgb.g * 0.7151522 + rgb.b * 0.0721750;
    float z = rgb.r * 0.0193339 + rgb.g * 0.1191920 + rgb.b * 0.9503041;
    return vec3(x, y, z);
}

// XYZ (D65) to Linear RGB
vec3 xyz_to_rgb(vec3 xyz) {
    float r = xyz.x *  3.2404542 + xyz.y * -1.5371385 + xyz.z * -0.4985314;
    float g = xyz.x * -0.9692660 + xyz.y *  1.8760108 + xyz.z *  0.0415560;
    float b = xyz.x *  0.0556434 + xyz.y * -0.2040259 + xyz.z *  1.0572252;
    return vec3(r, g, b);
}

// XYZ to CIELAB
vec3 xyz_to_lab(vec3 xyz) {
    float fx = f_lab(xyz.x / D65.x);
    float fy = f_lab(xyz.y / D65.y);
    float fz = f_lab(xyz.z / D65.z);
    
    float L = 116.0 * fy - 16.0;
    float a = 500.0 * (fx - fy);
    float b = 200.0 * (fy - fz);
    return vec3(L, a, b);
}

// CIELAB to XYZ
vec3 lab_to_xyz(vec3 lab) {
    float fy = (lab.x + 16.0) / 116.0;
    float fx = fy + lab.y / 500.0;
    float fz = fy - lab.z / 200.0;
    
    return vec3(
        f_inv_lab(fx) * D65.x,
        f_inv_lab(fy) * D65.y,
        f_inv_lab(fz) * D65.z
    );
}

void main() {
    vec4 texel = texture2D(u_texture, v_texcoord);
    vec3 linRGB = srgb_to_linear(texel.rgb);
    vec3 xyz = rgb_to_xyz(linRGB);
    vec3 lab = xyz_to_lab(xyz);

    // 1. Brightness Adjustment (scaled L)
    lab.x *= u_brightness;

    // 2. Invert Luminance
    if (u_invert_lum) {
        lab.x = 100.0 - lab.x;
    }
    lab.x = clamp(lab.x, 0.0, 100.0);

    // 3. Channel a and b Shift (scaled to typical CIELAB gamut bounds ~ -128 to 128)
    lab.y += u_channel_a * 100.0;
    lab.z += u_channel_b * 100.0;

    // 4. Desaturation (attenuate chroma towards 0)
    float satFactor = 1.0 - clamp(u_desaturate, 0.0, 1.0);
    lab.y *= satFactor;
    lab.z *= satFactor;

    // Convert back to RGB
    vec3 outXYZ = lab_to_xyz(lab);
    vec3 outLinRGB = xyz_to_rgb(outXYZ);
    vec3 outSRGB = linear_to_srgb(outLinRGB);

    gl_FragColor = vec4(outSRGB, texel.a);
}

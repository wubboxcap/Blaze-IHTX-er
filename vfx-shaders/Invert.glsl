#version 330 core

in vec2 vTexCoord;
out vec4 fragColor;

uniform sampler2D uTexture;
uniform float uBlendAmount; // min: 0.000, max: 1.000, default: 1.000

void main() {
    vec4 src = texture(uTexture, vTexCoord);
    float amount = clamp(uBlendAmount, 0.0, 1.0);

    vec3 inverted = 1.0 - src.rgb;
    vec3 outRgb = mix(src.rgb, inverted, amount);

    fragColor = vec4(outRgb, src.a);
}

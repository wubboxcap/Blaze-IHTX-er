#version 330 core

in vec2 v_texCoord;
out vec4 fragColor;

uniform sampler2D u_texture;

uniform float u_horizFreq;   // [0.0, 32.0] default 0.0 (VEGAS Large Wave = 5.4)
uniform float u_vertFreq;    // [0.0, 32.0] default 0.0 (VEGAS Large Wave = 5.4)
uniform float u_horizAmp;    // [0.0, 0.5]  default 0.0
uniform float u_vertAmp;     // [0.0, 0.5]  default 0.0
uniform float u_horizPhase;  // [0.0, TAU]  default 0.0 (radians)
uniform float u_vertPhase;   // [0.0, TAU]  default 0.0 (radians)

const float TAU = 6.28318530718;

vec2 vegasMergedWaveUV(vec2 uv) {
    float hFreq = u_horizFreq * 0.5;
    float vFreq = u_vertFreq  * 0.5;

    float crossX = sin(TAU * vFreq * uv.x + u_vertPhase);
    float crossY = sin(TAU * hFreq * uv.y + u_horizPhase);

    // Merged (coupled) phase arguments from the original UV
    float phaseX = TAU * hFreq * uv.y + u_horizPhase + (u_vertAmp * TAU) * crossX;
    float phaseY = TAU * vFreq * uv.x + u_vertPhase  + (u_horizAmp * TAU) * crossY;

    vec2 offset = vec2(
        u_horizAmp * sin(phaseX),
        u_vertAmp  * sin(phaseY)
    );

    return clamp(uv + offset, 0.0, 1.0);
}

void main() {
    vec2 warpedUV = vegasMergedWaveUV(v_texCoord);
    fragColor = texture(u_texture, warpedUV);
}

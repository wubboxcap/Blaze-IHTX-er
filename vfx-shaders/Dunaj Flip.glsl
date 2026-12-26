#version 330 core

in vec2 v_uv;
out vec4 frag_color;

uniform sampler2D u_texture;
uniform bool u_flip_horizontal; // X axis
uniform bool u_flip_vertical;   // Y axis

vec4 dunaj_flip(sampler2D tex, vec2 uv, bool flip_h, bool flip_v) {
    vec2 flipped = uv;
    if (flip_h) flipped.x = 1.0 - flipped.x;
    if (flip_v) flipped.y = 1.0 - flipped.y;
    return texture(tex, flipped);
}

void main() {
    frag_color = dunaj_flip(u_texture, v_uv, u_flip_horizontal, u_flip_vertical);
}

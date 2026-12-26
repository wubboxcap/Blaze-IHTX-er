# Blaze IHTXer

A browser video effects editor using Vite, TypeScript, MediaBunny, WebCodecs and offscreen WebGL2.

## Run

```sh
npm install
npm run dev
```

Open the URL printed by Vite. Use `npm run build` for production and `npm run preview` to serve the build. Run `npm test` with a Node version supporting TypeScript type stripping.

## Workflow

1. Select an MP4, MOV or WebM file.
2. Add and reorder HSL Adjust, LAB Adjust, Invert, Mirror, TV Simulator, Dunaj Flip, Pinch / Punch, Swirl and Wave layers. LAB Adjust exposes brightness, a/b channel shifts, luminosity inversion and desaturation. Mirror includes a background color picker and a draggable position square. Use arrow keys to move its knob, or double-click to center it.
3. Configure Audio FX with MultiPitch. Add or remove pitch sliders as needed. Each slider spans −72 to 72 semitones and starts at zero.
4. Save or load the chain as version 4 JSON. Older version 2 and 3 chains load with default audio settings.
5. Set repetitions and duration. Zero uses the full source video. Duration is rounded to the nearest 60 fps frame and capped at the source length.
6. Select **Process**. The final video appears with a **Download Video** link.

## Processing

The GLSL files in `vfx-shaders/` are imported as raw text and adapted to WebGL2. Mirror uses the selected position and background color. TV Simulator exposes line sync, vertical sync and detail zoom. Its other uniforms are fixed to the supplied defaults and video mode. Dunaj Flip exposes horizontal and vertical checkboxes.

Export 1 applies the chain once, export 2 applies it twice, and so on. Each application receives the preceding GPU texture. The app encodes the resulting segments on one 60 fps timeline. Reverse concat changes segment order. Audio is clipped and retimed on the same timeline. MultiPitch uses the `@audio/shift` formant algorithm with a ratio of `2 ** (semitones / 12)`. Shifted channels are summed and clamped to −1 through 1. Each export applies MultiPitch to the previous pass. DSP runs in an inline worker and the result is encoded once. The default single zero pitch bypasses processing.

To reduce chroma degradation, intermediate passes stay on the GPU, using half-float textures where supported. The app requests VP9 4:4:4 when the browser reports support, otherwise it uses H.264/AAC in MP4 or VP9/Opus in WebM at a higher bitrate. Browser encoders may still use 4:2:0, which can soften saturated color edges. The source's existing chroma loss cannot be recovered.

## Limitations

MultiPitch buffers the selected audio interval as floating-point PCM. Large pitch lists and long clips increase memory and processing time. Reverse order recomputes earlier audio passes. Repeated GPU passes can be expensive at high repetition counts. The final output is buffered in memory. WebCodecs, codec profiles, hardware acceleration and offscreen WebGL2 support vary by browser and device. Some MOV codecs may be unsupported. Track timing is checked after export, but perceptual sync and color fidelity should be verified on representative files.

export const FPS = 60

/** Snap the requested clip to the nearest output frame, bounded by the source. */
export function clipFrames(sourceSeconds: number, requestedSeconds: number, fps = FPS): number {
  if (!Number.isFinite(sourceSeconds) || sourceSeconds <= 0 ||
      !Number.isFinite(requestedSeconds) || requestedSeconds < 0) {
    throw new Error('Invalid video duration.')
  }
  const available = Math.max(1, Math.round(sourceSeconds * fps))
  return requestedSeconds === 0 ? available : Math.min(available, Math.max(1, Math.round(requestedSeconds * fps)))
}

/** Round boundaries independently to WebCodecs microseconds to avoid drift. */
export function frameTiming(index: number, fps = FPS) {
  const begin = Math.round(index * 1_000_000 / fps)
  const end = Math.round((index + 1) * 1_000_000 / fps)
  return { timestamp: begin / 1_000_000, duration: (end - begin) / 1_000_000 }
}

export function audioBounds(timestamp: number, count: number, rate: number, start: number, duration: number) {
  return {
    first: Math.max(0, Math.ceil((start - timestamp) * rate - 1e-6)),
    end: Math.min(count, Math.floor((start + duration - timestamp) * rate + 1e-6)),
  }
}

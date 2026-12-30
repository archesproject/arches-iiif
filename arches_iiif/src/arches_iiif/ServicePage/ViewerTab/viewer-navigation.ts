// Which images the Viewer's strip shows, and where its arrows go.

// The strip's images, as a slice: [start, end).
export interface StripWindow {
    start: number;
    end: number;
}

// Every image when they fit; otherwise a run of `size` images with the
// current one in the middle, held against either end of the list.
export function stripWindow(
    count: number,
    currentIndex: number,
    size: number,
): StripWindow {
    if (count <= size) {
        return { start: 0, end: count };
    }
    const centred = currentIndex - Math.floor(size / 2);
    const start = Math.max(0, Math.min(count - size, centred));
    return { start, end: start + size };
}

// The index `step` places away, wrapping around at either end, as the
// previous and next service arrows do.
export function stepIndex(count: number, index: number, step: number): number {
    return count > 0 ? (((index + step) % count) + count) % count : 0;
}

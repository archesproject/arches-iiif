// Which images the Viewer's strip shows, and where its arrows go.

// The strip's images, as a slice: [start, end).
export interface StripWindow {
    start: number;
    end: number;
}

// Every image when they fit; otherwise a run of `size` images with the
// image at `index` in the middle, held against either end of the list.
export function stripWindow(
    count: number,
    index: number,
    size: number,
): StripWindow {
    if (count <= size) {
        return { start: 0, end: count };
    }
    const centred = index - Math.floor(size / 2);
    const start = Math.max(0, Math.min(count - size, centred));
    return { start, end: start + size };
}

// Where the current image falls among the positions the arrows step
// through: its own index, or the next one's when it isn't among them.
export function anchorIndex(positions: number[], current: number): number {
    const index = positions.findIndex((position) => position >= current);
    return index === -1 ? positions.length - 1 : index;
}

// The position the arrows go to from `current`, among the positions they
// step through (in order), wrapping around at either end. The current image
// needn't be among them: a filter can leave it out. With nowhere to go, the
// arrows stay put.
export function stepPosition(
    positions: number[],
    current: number,
    step: 1 | -1,
): number {
    if (positions.length === 0) {
        return current;
    }
    if (step === 1) {
        return positions.find((position) => position > current) ?? positions[0];
    }
    return (
        positions.findLast((position) => position < current) ??
        positions[positions.length - 1]
    );
}

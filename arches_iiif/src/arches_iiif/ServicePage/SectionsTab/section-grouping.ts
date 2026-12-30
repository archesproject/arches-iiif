// Sections planned from the images' labels or fields, before they are
// saved. Positions count from 1.

const LABEL_END = ",";

export interface PlannedSection {
    key: string;
    // The key of the section it is inside, or null at the top level.
    parent: string | null;
    label: string;
    first: number;
    last: number;
}

export interface LevelCount {
    count: number;
    // How many of them hold a single image.
    singles: number;
}

// Text of the image at a position, for one level.
export type ValueAt = (position: number) => string;

interface Run {
    label: string;
    first: number;
    last: number;
}

// A label up to its first comma: "Vol. 1, p. 3" gives "Vol. 1".
export function labelHead(label: string): string {
    return label.split(LABEL_END)[0].trim();
}

// One run per stretch of images whose labels start the same way. An image
// without a label joins the run before it; a run that starts without one is
// named by its file name.
export function labelRuns(labels: string[], fileNames: string[]): Run[] {
    const runs: Run[] = [];
    labels.forEach((label, index) => {
        const position = index + 1;
        const head = labelHead(label);
        const run = runs.at(-1);
        if (run && (!head || head === run.label)) {
            run.last = position;
        } else {
            runs.push({
                label: head || fileNames[index],
                first: position,
                last: position,
            });
        }
    });
    return runs;
}

// Stretches of the same value between two positions. Images with an empty
// value are in none.
function valueRuns(first: number, last: number, valueAt: ValueAt): Run[] {
    const runs: Run[] = [];
    let run: Run | null = null;
    for (let position = first; position <= last; position++) {
        const value = valueAt(position).trim();
        if (run && value === run.label) {
            run.last = position;
        } else {
            if (run?.label) {
                runs.push(run);
            }
            run = { label: value, first: position, last: position };
        }
    }
    if (run?.label) {
        runs.push(run);
    }
    return runs;
}

// Sections level by level: each run of a value at the top, then runs of
// the next level's value inside each of those. Parents come before the
// sections inside them.
export function plannedSections(
    levels: ValueAt[],
    imageCount: number,
): PlannedSection[] {
    const planned: PlannedSection[] = [];
    function plan(
        first: number,
        last: number,
        depth: number,
        parent: string | null,
    ): void {
        if (depth >= levels.length) {
            return;
        }
        for (const run of valueRuns(first, last, levels[depth])) {
            const key = String(planned.length);
            planned.push({ key, parent, ...run });
            plan(run.first, run.last, depth + 1, key);
        }
    }
    plan(1, imageCount, 0, null);
    return planned;
}

// The sections at each level, and how many hold a single image.
export function levelCounts(
    planned: PlannedSection[],
    levelCount: number,
): LevelCount[] {
    const depths = new Map<string, number>();
    const counts = Array.from({ length: levelCount }, (): LevelCount => ({
        count: 0,
        singles: 0,
    }));
    for (const section of planned) {
        // Parents come first, so their depth is known.
        const depth =
            section.parent === null
                ? 0
                : (depths.get(section.parent) as number) + 1;
        depths.set(section.key, depth);
        counts[depth].count += 1;
        if (section.first === section.last) {
            counts[depth].singles += 1;
        }
    }
    return counts;
}

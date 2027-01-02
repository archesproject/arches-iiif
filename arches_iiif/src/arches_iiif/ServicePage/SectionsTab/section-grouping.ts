// Sections planned from the images' labels, before they are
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

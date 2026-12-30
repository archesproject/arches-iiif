import { describe, expect, it } from "vitest";

import {
    labelHead,
    labelRuns,
    levelCounts,
    plannedSections,
} from "@/arches_iiif/ServicePage/SectionsTab/section-grouping.ts";

function valuesAt(values: string[]): (position: number) => string {
    return (position) => values[position - 1];
}

describe("labelHead", () => {
    it("keeps a label up to its first comma", () => {
        expect(labelHead("Vol. 1, p. 3")).toBe("Vol. 1");
        expect(labelHead(" Index ")).toBe("Index");
    });
});

describe("labelRuns", () => {
    it("makes a run per stretch of labels that start the same way", () => {
        expect(
            labelRuns(
                ["A, 1", "A, 2", "B, 1", "", "A, 3"],
                ["a1.jpg", "a2.jpg", "b1.jpg", "b2.jpg", "a3.jpg"],
            ),
        ).toEqual([
            { label: "A", first: 1, last: 2 },
            { label: "B", first: 3, last: 4 },
            { label: "A", first: 5, last: 5 },
        ]);
    });

    it("names a run that starts without a label by its file name", () => {
        expect(
            labelRuns(["", "", "B"], ["cover.jpg", "x.jpg", "b.jpg"]),
        ).toEqual([
            { label: "cover.jpg", first: 1, last: 2 },
            { label: "B", first: 3, last: 3 },
        ]);
    });
});

describe("plannedSections", () => {
    it("plans one level of runs, leaving out empty values", () => {
        expect(plannedSections([valuesAt(["", "A", "A", "", "B"])], 5)).toEqual(
            [
                { key: "0", parent: null, label: "A", first: 2, last: 3 },
                { key: "1", parent: null, label: "B", first: 5, last: 5 },
            ],
        );
    });

    it("plans runs inside each run of the level above", () => {
        const planned = plannedSections(
            [
                valuesAt(["Vol 1", "Vol 1", "Vol 1", "Vol 2"]),
                valuesAt(["x", "x", "y", "x"]),
            ],
            4,
        );
        expect(
            planned.map(({ key, parent, label, first, last }) => [
                key,
                parent,
                label,
                first,
                last,
            ]),
        ).toEqual([
            ["0", null, "Vol 1", 1, 3],
            ["1", "0", "x", 1, 2],
            ["2", "0", "y", 3, 3],
            ["3", null, "Vol 2", 4, 4],
            ["4", "3", "x", 4, 4],
        ]);
    });

    it("plans nothing without levels", () => {
        expect(plannedSections([], 3)).toEqual([]);
    });
});

describe("levelCounts", () => {
    it("counts the sections at each level and the single-image ones", () => {
        const planned = plannedSections(
            [valuesAt(["A", "A", "B"]), valuesAt(["x", "y", "z"])],
            3,
        );
        expect(levelCounts(planned, 2)).toEqual([
            { count: 2, singles: 1 },
            { count: 3, singles: 3 },
        ]);
    });
});

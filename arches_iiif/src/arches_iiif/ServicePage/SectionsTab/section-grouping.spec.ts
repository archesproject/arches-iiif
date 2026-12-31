import { describe, expect, it } from "vitest";

import {
    labelHead,
    labelRuns,
} from "@/arches_iiif/ServicePage/SectionsTab/section-grouping.ts";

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

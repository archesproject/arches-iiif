import { describe, expect, it } from "vitest";

import { sectionOutline } from "@/arches_iiif/ServicePage/section-outline.ts";
import { makeSection } from "@/arches_iiif/test-utils.ts";

describe("sectionOutline", () => {
    it("lists sections in image order, each followed by those inside it", () => {
        const outline = sectionOutline([
            makeSection("vol-2", 41, 80),
            makeSection("index", 71, 80, { parent: "vol-2" }),
            makeSection("letters", 41, 60, { parent: "vol-2" }),
            makeSection("vol-1", 1, 40),
            makeSection("a", 41, 50, { parent: "letters" }),
        ]);

        expect(outline.map((entry) => [entry.section.id, entry.depth])).toEqual(
            [
                ["vol-1", 0],
                ["vol-2", 0],
                ["letters", 1],
                ["a", 2],
                ["index", 1],
            ],
        );
    });

    it("puts the longer of two that start together first", () => {
        const outline = sectionOutline([
            makeSection("part", 1, 10),
            makeSection("whole", 1, 40),
        ]);

        expect(outline.map((entry) => entry.section.id)).toEqual([
            "whole",
            "part",
        ]);
    });

    it("is empty without sections", () => {
        expect(sectionOutline([])).toEqual([]);
    });
});

import { describe, expect, it } from "vitest";

import {
    ancestorsOf,
    descendantsOf,
    gapsIn,
    imagesOutsideSections,
    previousSibling,
    rangeAfter,
    rangeAtEnd,
    rangeInside,
    sectionEndingAt,
    sectionStartingAt,
    sectionsIn,
} from "@/arches_iiif/ServicePage/SectionsTab/section-tree.ts";
import { makeSection } from "@/arches_iiif/test-utils.ts";

// Vol. 1 (1–40); Vol. 2 (41–80) holding Letters (41–60, holding A, 41–45)
// and the Index (71–80).
const VOL_1 = makeSection("vol-1", 1, 40);
const VOL_2 = makeSection("vol-2", 41, 80);
const LETTERS = makeSection("letters", 41, 60, { parent: "vol-2" });
const LETTER_A = makeSection("a", 41, 45, { parent: "letters" });
const INDEX = makeSection("index", 71, 80, { parent: "vol-2" });
const SECTIONS = [INDEX, VOL_2, LETTER_A, VOL_1, LETTERS];

describe("sectionsIn", () => {
    it("lists one level by first image, the longer first on a tie", () => {
        const short = makeSection("short", 1, 5);

        expect(sectionsIn([short, ...SECTIONS], null).map((s) => s.id)).toEqual(
            ["vol-1", "short", "vol-2"],
        );
        expect(sectionsIn(SECTIONS, "vol-2").map((s) => s.id)).toEqual([
            "letters",
            "index",
        ]);
    });
});

describe("ancestorsOf and descendantsOf", () => {
    it("finds the sections around one, outermost first", () => {
        expect(ancestorsOf(SECTIONS, LETTER_A).map((s) => s.id)).toEqual([
            "vol-2",
            "letters",
        ]);
        expect(ancestorsOf(SECTIONS, VOL_1)).toEqual([]);
    });

    it("finds every section inside one", () => {
        expect(descendantsOf(SECTIONS, VOL_2).map((s) => s.id)).toEqual([
            "letters",
            "a",
            "index",
        ]);
        expect(descendantsOf(SECTIONS, INDEX)).toEqual([]);
    });
});

describe("previousSibling", () => {
    it("is the section just above at the same level", () => {
        expect(previousSibling(SECTIONS, INDEX)?.id).toBe("letters");
        expect(previousSibling(SECTIONS, VOL_2)?.id).toBe("vol-1");
        expect(previousSibling(SECTIONS, LETTERS)).toBeNull();
    });
});

describe("new section ranges", () => {
    it("puts a section after another, before the next one", () => {
        expect(rangeAfter(SECTIONS, LETTERS, 80)).toEqual({
            first: 61,
            last: 63,
        });
        expect(
            rangeAfter([VOL_1, makeSection("next", 42, 50)], VOL_1, 80),
        ).toEqual({ first: 41, last: 41 });
    });

    it("keeps a section after the last one inside its parent", () => {
        expect(rangeAfter(SECTIONS, INDEX, 80)).toEqual({
            first: 80,
            last: 80,
        });
        expect(rangeAfter(SECTIONS, VOL_2, 80)).toEqual({
            first: 80,
            last: 80,
        });
        expect(rangeAfter([VOL_1], VOL_1, 80)).toEqual({ first: 41, last: 43 });
    });

    it("starts a smaller section at the start of its parent", () => {
        expect(rangeInside(VOL_1)).toEqual({ first: 1, last: 3 });
        expect(rangeInside(makeSection("pair", 7, 8))).toEqual({
            first: 7,
            last: 8,
        });
    });

    it("adds a top-level section after the last, to the end", () => {
        expect(rangeAtEnd([VOL_1], 80)).toEqual({ first: 41, last: 80 });
        expect(rangeAtEnd(SECTIONS, 80)).toEqual({ first: 80, last: 80 });
        expect(rangeAtEnd([], 12)).toEqual({ first: 1, last: 12 });
    });
});

describe("imagesOutsideSections", () => {
    it("counts the images no top-level section holds", () => {
        expect(imagesOutsideSections([VOL_1, INDEX], 80)).toBe(40);
        expect(imagesOutsideSections(SECTIONS, 80)).toBe(0);
    });

    it("is zero without sections", () => {
        expect(imagesOutsideSections([], 80)).toBe(0);
    });
});

describe("gapsIn", () => {
    it("lists the runs no top-level section holds, in order", () => {
        const middle = makeSection("middle", 51, 60);
        const overlapping = makeSection("overlapping", 55, 65);

        expect(gapsIn([middle, overlapping, VOL_1], 80)).toEqual([
            { first: 41, last: 50 },
            { first: 66, last: 80 },
        ]);
        expect(gapsIn([makeSection("late", 3, 80)], 80)).toEqual([
            { first: 1, last: 2 },
        ]);
    });

    it("finds none when the sections hold every image, or there are none", () => {
        expect(gapsIn(SECTIONS, 80)).toEqual([]);
        expect(gapsIn([], 80)).toEqual([]);
    });
});

describe("sectionEndingAt and sectionStartingAt", () => {
    it("find the top-level sections on either side of a gap", () => {
        const short = makeSection("short", 41, 45);
        const sections = [short, ...SECTIONS];

        expect(sectionEndingAt(sections, 40)?.id).toBe("vol-1");
        expect(sectionEndingAt(sections, 60)).toBeNull();
        expect(sectionStartingAt(sections, 41)?.id).toBe("vol-2");
        expect(sectionStartingAt(sections, 42)).toBeNull();
    });
});

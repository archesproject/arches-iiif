import { describe, expect, it } from "vitest";

import {
    anchorIndex,
    stepPosition,
    stripWindow,
} from "@/arches_iiif/ServicePage/ViewerTab/viewer-navigation.ts";

describe("stripWindow", () => {
    it("shows every image when they fit", () => {
        expect(stripWindow(5, 3, 12)).toEqual({ start: 0, end: 5 });
        expect(stripWindow(12, 11, 12)).toEqual({ start: 0, end: 12 });
    });

    it("centres the current image in a longer list", () => {
        expect(stripWindow(40, 20, 12)).toEqual({ start: 14, end: 26 });
    });

    it("holds the window against the ends of the list", () => {
        expect(stripWindow(40, 2, 12)).toEqual({ start: 0, end: 12 });
        expect(stripWindow(40, 39, 12)).toEqual({ start: 28, end: 40 });
    });
});

describe("anchorIndex", () => {
    it("finds the current image, or the next one after it", () => {
        expect(anchorIndex([2, 5, 9], 5)).toBe(1);
        expect(anchorIndex([2, 5, 9], 6)).toBe(2);
    });

    it("falls back to the last image past the end", () => {
        expect(anchorIndex([2, 5, 9], 12)).toBe(2);
    });
});

describe("stepPosition", () => {
    it("steps forwards and backwards", () => {
        expect(stepPosition([1, 2, 3, 4, 5], 3, 1)).toBe(4);
        expect(stepPosition([1, 2, 3, 4, 5], 3, -1)).toBe(2);
    });

    it("wraps around at either end", () => {
        expect(stepPosition([1, 2, 3], 3, 1)).toBe(1);
        expect(stepPosition([1, 2, 3], 1, -1)).toBe(3);
    });

    it("steps from an image the filter leaves out", () => {
        expect(stepPosition([2, 5, 9], 6, 1)).toBe(9);
        expect(stepPosition([2, 5, 9], 6, -1)).toBe(5);
    });

    it("stays put with nowhere to go", () => {
        expect(stepPosition([], 4, 1)).toBe(4);
        expect(stepPosition([4], 4, -1)).toBe(4);
    });
});

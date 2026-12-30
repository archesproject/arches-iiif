import { describe, expect, it } from "vitest";

import {
    stepIndex,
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

describe("stepIndex", () => {
    it("steps forwards and backwards", () => {
        expect(stepIndex(5, 2, 1)).toBe(3);
        expect(stepIndex(5, 2, -1)).toBe(1);
    });

    it("wraps around at either end", () => {
        expect(stepIndex(5, 4, 1)).toBe(0);
        expect(stepIndex(5, 0, -1)).toBe(4);
    });

    it("stays at the start of an empty list", () => {
        expect(stepIndex(0, 0, 1)).toBe(0);
    });
});

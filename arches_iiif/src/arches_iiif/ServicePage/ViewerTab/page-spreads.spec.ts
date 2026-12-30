import { describe, expect, it } from "vitest";

import {
    pageSpreads,
    spreadWith,
} from "@/arches_iiif/ServicePage/ViewerTab/page-spreads.ts";
import { makeImage, makeImages } from "@/arches_iiif/test-utils.ts";

import type { ServiceImage } from "@/arches_iiif/types.ts";

function positions(spreads: ServiceImage[][]): number[][] {
    return spreads.map((spread) => spread.map((image) => image.position));
}

function withBehavior(
    images: ServiceImage[],
    behaviors: Record<number, string[]>,
): ServiceImage[] {
    return images.map((image) => ({
        ...image,
        behavior: behaviors[image.position] ?? image.behavior,
    }));
}

describe("pageSpreads", () => {
    it("shows the first page alone, then pairs the rest", () => {
        expect(positions(pageSpreads(makeImages(6)))).toEqual([
            [1],
            [2, 3],
            [4, 5],
            [6],
        ]);
    });

    it("shows non-paged and facing-pages images on their own", () => {
        const images = withBehavior(makeImages(9), {
            1: ["non-paged"],
            4: ["facing-pages"],
            7: ["non-paged"],
        });

        expect(positions(pageSpreads(images))).toEqual([
            [1],
            [2],
            [3],
            [4],
            [5, 6],
            [7],
            [8, 9],
        ]);
    });

    it("counts a facing-pages image as the first page", () => {
        const images = withBehavior(makeImages(3), { 1: ["facing-pages"] });

        expect(positions(pageSpreads(images))).toEqual([[1], [2, 3]]);
    });

    it("is empty without images", () => {
        expect(pageSpreads([])).toEqual([]);
    });
});

describe("spreadWith", () => {
    it("finds the spread an image is in, or the image alone", () => {
        const spreads = pageSpreads(makeImages(5));

        expect(positions([spreadWith(spreads, makeImage(3))])).toEqual([
            [2, 3],
        ]);
        expect(positions([spreadWith(spreads, makeImage(9))])).toEqual([[9]]);
    });
});

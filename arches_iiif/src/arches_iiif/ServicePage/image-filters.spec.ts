import { describe, expect, it } from "vitest";

import {
    countComplete,
    countMissing,
    filterImages,
    isFiltering,
} from "@/arches_iiif/ServicePage/image-filters.ts";
import { makeImage, makeSection } from "@/arches_iiif/test-utils.ts";

const DATE: MetadataField = {
    key: "date",
    label: "Date",
    missingBadge: "No date",
    isMissing: (image) => !image.nav_date,
};

const IMAGES = [
    makeImage(1),
    makeImage(2, { nav_date: null, summary: { fr: ["Raking light"] } }),
    makeImage(3, { label: {}, file_name: "LEDGER_3.tif", nav_date: null }),
];

const NO_FILTERS = {
    search: "",
    missingKey: null,
    sectionId: null,
    outsideSections: false,
    onlyIds: null,
    onlyReason: "added" as const,
};

function positions(filters: Partial<typeof NO_FILTERS>): number[] {
    return filterImages(
        IMAGES,
        { ...NO_FILTERS, ...filters },
        [DATE],
        [
            makeSection("part", 2, 3),
            makeSection("inside", 1, 1, { parent: "part" }),
        ],
    ).map((image) => image.position);
}

describe("filterImages", () => {
    it("shows every image without filters", () => {
        expect(positions({})).toEqual([1, 2, 3]);
    });

    it("searches labels, summaries in any language, and file names", () => {
        expect(positions({ search: " page 1 " })).toEqual([1]);
        expect(positions({ search: "RAKING" })).toEqual([2]);
        expect(positions({ search: "ledger_3" })).toEqual([3]);
    });

    it("keeps images missing a field, or inside a section", () => {
        expect(positions({ missingKey: "date" })).toEqual([2, 3]);
        expect(positions({ sectionId: "part" })).toEqual([2, 3]);
        expect(positions({ missingKey: "date", search: "raking" })).toEqual([
            2,
        ]);
    });

    it("keeps the images outside every top-level section", () => {
        expect(positions({ outsideSections: true })).toEqual([1]);
        expect(isFiltering({ ...NO_FILTERS, outsideSections: true })).toBe(
            true,
        );
    });

    it("keeps only the images just added", () => {
        expect(positions({ onlyIds: new Set(["image-1", "image-3"]) })).toEqual(
            [1, 3],
        );
    });

    it("ignores a filter for a field or section that is gone", () => {
        expect(positions({ missingKey: "gone", sectionId: "gone" })).toEqual([
            1, 2, 3,
        ]);
    });
});

describe("counts", () => {
    it("counts images missing a field and images with everything", () => {
        expect(countMissing(IMAGES, DATE)).toBe(2);
        expect(countComplete(IMAGES, [DATE])).toBe(1);
    });
});

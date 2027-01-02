import { describe, expect, it } from "vitest";

import {
    BAND_LAYOUTS,
    sizeBand,
} from "@/arches_iiif/ServicePage/size-bands.ts";

describe("sizeBand", () => {
    it.each([
        [0, "one"],
        [1, "one"],
        [2, "few"],
        [12, "few"],
        [13, "some"],
        [60, "some"],
        [61, "many"],
        [5000, "many"],
    ])("puts %i images in the %s band", (count, band) => {
        expect(sizeBand(count)).toBe(band);
    });

    it("draws in batches and stops dragging only for large services", () => {
        expect(BAND_LAYOUTS.many.batchSize).toBe(48);
        expect(BAND_LAYOUTS.many.canDrag).toBe(false);
        expect(BAND_LAYOUTS.some.batchSize).toBeNull();
        expect(BAND_LAYOUTS.few.hasToolbar).toBe(false);
    });
});

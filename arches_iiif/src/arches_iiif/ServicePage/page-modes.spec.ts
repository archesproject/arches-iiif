import { describe, expect, it } from "vitest";

import {
    isPagedService,
    pageModeOf,
    withPageMode,
} from "@/arches_iiif/ServicePage/page-modes.ts";
import { makeService } from "@/arches_iiif/test-utils.ts";

describe("isPagedService", () => {
    it("is true for a service whose images are pages", () => {
        expect(isPagedService(makeService({ behavior: ["paged"] }))).toBe(true);
        expect(isPagedService(makeService())).toBe(false);
        expect(isPagedService(null)).toBe(false);
    });
});

describe("pageModeOf", () => {
    it("reads the page mode from an image's behaviors", () => {
        expect(pageModeOf([])).toBe("");
        expect(pageModeOf(["auto-advance", "non-paged"])).toBe("non-paged");
        expect(pageModeOf(["facing-pages"])).toBe("facing-pages");
    });
});

describe("withPageMode", () => {
    it("sets the page mode, keeping other behaviors", () => {
        expect(
            withPageMode(["auto-advance", "non-paged"], "facing-pages"),
        ).toEqual(["auto-advance", "facing-pages"]);
        expect(withPageMode(["non-paged"], "")).toEqual([]);
        expect(withPageMode([], "non-paged")).toEqual(["non-paged"]);
    });
});

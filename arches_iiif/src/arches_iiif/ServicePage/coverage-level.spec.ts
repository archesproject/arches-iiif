import { describe, expect, it } from "vitest";

import { coverageLevel } from "@/arches_iiif/ServicePage/coverage-level.ts";

describe("coverageLevel", () => {
    it("is complete only when every image counts", () => {
        expect(coverageLevel(1)).toBe("complete");
        expect(coverageLevel(0.99)).toBe("mostly");
    });

    it("is low at 80% or under", () => {
        expect(coverageLevel(0.81)).toBe("mostly");
        expect(coverageLevel(0.8)).toBe("low");
        expect(coverageLevel(0)).toBe("low");
    });
});

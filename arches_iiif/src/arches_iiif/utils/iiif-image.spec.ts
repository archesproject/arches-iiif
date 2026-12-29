import { describe, expect, it } from "vitest";

import { thumbnailUrl } from "@/arches_iiif/utils/iiif-image.ts";

describe("thumbnailUrl", () => {
    it("asks for the whole image fitted in a square", () => {
        expect(thumbnailUrl("http://localhost:8182/iiif/3/a.jpg", 400)).toBe(
            "http://localhost:8182/iiif/3/a.jpg/full/!400,400/0/default.jpg",
        );
    });

    it("ignores a trailing slash on the service URL", () => {
        expect(thumbnailUrl("http://images.example.net/iiif/2/b/", 200)).toBe(
            "http://images.example.net/iiif/2/b/full/!200,200/0/default.jpg",
        );
    });
});

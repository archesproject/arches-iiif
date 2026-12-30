import { describe, expect, it } from "vitest";

import { infoUrl, thumbnailUrl } from "@/arches_iiif/utils/iiif-image.ts";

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

    it("doesn't ask a smaller image to scale up", () => {
        expect(
            thumbnailUrl("http://localhost:8182/iiif/2/c.jpg", 300, 259),
        ).toBe(
            "http://localhost:8182/iiif/2/c.jpg/full/!259,259/0/default.jpg",
        );
        expect(
            thumbnailUrl("http://localhost:8182/iiif/2/c.jpg", 300, 2000),
        ).toBe(
            "http://localhost:8182/iiif/2/c.jpg/full/!300,300/0/default.jpg",
        );
    });
});

describe("infoUrl", () => {
    it("points at the image's info.json", () => {
        expect(infoUrl("https://images.example.org/iiif/2/a.jpg/")).toBe(
            "https://images.example.org/iiif/2/a.jpg/info.json",
        );
    });
});

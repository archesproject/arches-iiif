import { describe, expect, it } from "vitest";

import { manifestPreview } from "@/arches_iiif/ServicePage/DetailsTab/manifest-preview.ts";
import {
    makeImage,
    makeImages,
    makeService,
} from "@/arches_iiif/test-utils.ts";

describe("manifestPreview", () => {
    it("writes only what the service has", () => {
        expect(
            manifestPreview(
                makeService({ label: { en: [] }, summary: {} }),
                [],
                [],
            ),
        ).toEqual({ type: "Manifest", label: { none: [""] } });
    });

    it("writes the service's properties as build_v3 does", () => {
        const provider = [{ id: "https://museum.example", type: "Agent" }];
        const images = makeImages(3);
        const service = makeService({
            summary: { en: ["Accounts"], fr: [] },
            rights: "http://creativecommons.org/licenses/by/4.0/",
            required_statement: {
                label: { en: ["Attribution"] },
                value: { en: ["Archives"] },
            },
            behavior: ["paged"],
            viewing_direction: "right-to-left",
            provider,
            thumbnail_image: "image-2",
            start_image: "image-3",
        });

        expect(
            manifestPreview(service, images, [
                { label: { en: ["Collector"] }, value: { en: ["A. Smith"] } },
                { label: { en: ["Empty"] }, value: { en: [] } },
            ]),
        ).toEqual({
            type: "Manifest",
            label: { en: ["Ledger"] },
            summary: { en: ["Accounts"] },
            metadata: [
                {
                    label: { en: ["Collector"] },
                    value: { en: ["A. Smith"] },
                },
            ],
            requiredStatement: {
                label: { en: ["Attribution"] },
                value: { en: ["Archives"] },
            },
            rights: "http://creativecommons.org/licenses/by/4.0/",
            behavior: ["paged"],
            viewingDirection: "right-to-left",
            provider,
            thumbnail: [
                {
                    id: "http://localhost:8182/iiif/3/page-2.jpg/full/!300,300/0/default.jpg",
                    type: "Image",
                    format: "image/jpeg",
                    service: [
                        {
                            id: "http://localhost:8182/iiif/3/page-2.jpg",
                            type: "ImageService3",
                            profile: "level2",
                        },
                    ],
                },
            ],
            start: { id: "canvas-3", type: "Canvas" },
        });
    });

    it("uses the first image as the cover until one is picked, with its Image API 2 service", () => {
        const image = makeImage(1, {
            image_service_url: "http://localhost:8182/iiif/2/page-1.jpg/",
        });

        const manifest = manifestPreview(makeService(), [image], []);

        expect(manifest.thumbnail).toEqual([
            {
                id: "http://localhost:8182/iiif/2/page-1.jpg/full/!300,300/0/default.jpg",
                type: "Image",
                format: "image/jpeg",
                service: [
                    {
                        "@id": "http://localhost:8182/iiif/2/page-1.jpg/",
                        "@type": "ImageService2",
                        profile: "level2",
                    },
                ],
            },
        ]);
    });
});

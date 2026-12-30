import { describe, expect, it } from "vitest";

import { makeRouter } from "@/arches_iiif/test-utils.ts";

describe("routes", () => {
    it("resolves each page under the plugin's path", () => {
        const router = makeRouter();

        expect(router.resolve({ name: "library" }).href).toBe(
            "/plugins/arches-iiif",
        );
        expect(router.resolve({ name: "new-service" }).href).toBe(
            "/plugins/arches-iiif/new",
        );
        const service = router.resolve("/plugins/arches-iiif/services/abc");
        expect(service.name).toBe("service");
        expect(service.params).toEqual({ serviceId: "abc" });
        expect(
            router.resolve({
                name: "service-images",
                params: { serviceId: "abc" },
            }).href,
        ).toBe("/plugins/arches-iiif/services/abc/images");
        expect(
            router.resolve({
                name: "service-viewer",
                params: { serviceId: "abc" },
                query: { image: "3" },
            }).href,
        ).toBe("/plugins/arches-iiif/services/abc/viewer?image=3");
    });
});

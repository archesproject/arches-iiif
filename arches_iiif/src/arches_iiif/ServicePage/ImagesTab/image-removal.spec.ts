import { beforeEach, describe, expect, it, vi } from "vitest";

import { removeImages } from "@/arches_iiif/ServicePage/ImagesTab/image-removal.ts";
import { ApiError, deleteServiceImage } from "@/arches_iiif/api.ts";

vi.mock("@/arches_iiif/api.ts", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/arches_iiif/api.ts")>()),
    deleteServiceImage: vi.fn(),
}));

const deleteMock = vi.mocked(deleteServiceImage);

const EDGE = "This image starts or ends a section.";

beforeEach(() => {
    deleteMock.mockReset();
});

describe("removeImages", () => {
    it("removes each image and reports each reason once", async () => {
        deleteMock
            .mockResolvedValueOnce(undefined)
            .mockRejectedValueOnce(new ApiError(409, EDGE))
            .mockRejectedValueOnce(new ApiError(409, EDGE))
            .mockRejectedValueOnce("offline");

        const result = await removeImages("service-1", ["a", "b", "c", "d"]);

        expect(deleteMock.mock.calls.map((call) => call[1])).toEqual([
            "a",
            "b",
            "c",
            "d",
        ]);
        expect(result).toEqual({
            removedCount: 1,
            keptCount: 3,
            reasons: [EDGE, "offline"],
        });
    });
});

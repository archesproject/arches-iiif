import { beforeEach, describe, expect, it, vi } from "vitest";

import { EMPTY_DRAFT } from "@/arches_iiif/ServicePage/ImagesTab/image-drafts.ts";
import {
    applyBulkEdit,
    saveImageDraft,
} from "@/arches_iiif/ServicePage/ImagesTab/image-edits.ts";
import {
    ApiError,
    setFieldValue,
    updateServiceImage,
} from "@/arches_iiif/api.ts";
import { makeImage } from "@/arches_iiif/test-utils.ts";

import type { ImageDraft } from "@/arches_iiif/ServicePage/ImagesTab/types.ts";
import type { FieldDefinition, LanguageMap } from "@/arches_iiif/types.ts";

vi.mock("@/arches_iiif/api.ts", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/arches_iiif/api.ts")>()),
    updateServiceImage: vi.fn(),
    setFieldValue: vi.fn(),
}));

const updateMock = vi.mocked(updateServiceImage);
const setValueMock = vi.mocked(setFieldValue);

const LIGHT: FieldDefinition = {
    id: "light",
    level: "image",
    label: { en: ["Light"] },
    position: 1,
    filled_count: 0,
    created_at: "",
    updated_at: "",
};

function draftOf(changes: Partial<ImageDraft>): ImageDraft {
    return {
        label: "Page 1",
        summary: "A page",
        date: "1921-01-01",
        rights: "http://creativecommons.org/licenses/by/4.0/",
        fields: {},
        ...changes,
    };
}

function savedSpies() {
    return { onImageSaved: vi.fn(), onFieldValueSaved: vi.fn() };
}

beforeEach(() => {
    vi.resetAllMocks();
    updateMock.mockImplementation(async (_service, imageId, changes) => ({
        ...makeImage(Number(imageId.split("-")[1])),
        ...changes,
    }));
    setValueMock.mockResolvedValue(undefined);
});

describe("saveImageDraft", () => {
    it("sends nothing when nothing changed", async () => {
        const saved = savedSpies();

        expect(
            await saveImageDraft(
                "service-1",
                makeImage(1),
                undefined,
                draftOf({}),
                "en",
                saved,
            ),
        ).toBe(false);
        expect(updateMock).not.toHaveBeenCalled();
        expect(setValueMock).not.toHaveBeenCalled();
    });

    it("saves the image's fields, then each Other field", async () => {
        const saved = savedSpies();

        expect(
            await saveImageDraft(
                "service-1",
                makeImage(1),
                new Map([["light", { en: ["Daylight"] }]]),
                draftOf({ label: "Front", fields: { light: "" } }),
                "en",
                saved,
            ),
        ).toBe(true);

        expect(updateMock).toHaveBeenCalledWith("service-1", "image-1", {
            label: { en: ["Front"] },
        });
        expect(saved.onImageSaved.mock.calls[0][0].label).toEqual({
            en: ["Front"],
        });
        expect(setValueMock).toHaveBeenCalledWith(
            "service-1",
            "light",
            {},
            {
                image: "image-1",
            },
        );
        expect(saved.onFieldValueSaved).toHaveBeenCalledWith(
            "image-1",
            "light",
            {},
        );
    });

    it("saves only Other fields when that is all that changed", async () => {
        const saved = savedSpies();

        await saveImageDraft(
            "service-1",
            makeImage(1),
            undefined,
            draftOf({ fields: { light: "Daylight" } }),
            "en",
            saved,
        );

        expect(updateMock).not.toHaveBeenCalled();
        expect(saved.onFieldValueSaved).toHaveBeenCalledWith(
            "image-1",
            "light",
            { en: ["Daylight"] },
        );
    });
});

describe("applyBulkEdit", () => {
    it("changes each image in turn and reports progress", async () => {
        const saved = savedSpies();
        const progress = vi.fn();
        const values = new Map<string, Map<string, LanguageMap>>([
            ["image-2", new Map([["light", { en: ["Daylight"] }]])],
        ]);

        const result = await applyBulkEdit(
            "service-1",
            [makeImage(1), makeImage(2)],
            values,
            [LIGHT],
            { ...EMPTY_DRAFT, fields: { light: "Daylight" } },
            "en",
            saved,
            progress,
        );

        expect(result).toEqual({
            changedCount: 1,
            failedCount: 0,
            reasons: [],
        });
        expect(setValueMock).toHaveBeenCalledTimes(1);
        expect(setValueMock).toHaveBeenCalledWith(
            "service-1",
            "light",
            { en: ["Daylight"] },
            { image: "image-1" },
        );
        expect(progress.mock.calls).toEqual([[1], [2]]);
    });

    it("carries on past an image that fails, giving each reason once", async () => {
        updateMock.mockRejectedValue(new ApiError(403, "Not allowed."));
        setValueMock.mockRejectedValueOnce("offline");

        const result = await applyBulkEdit(
            "service-1",
            [makeImage(1), makeImage(2), makeImage(3)],
            new Map(),
            [LIGHT],
            { ...EMPTY_DRAFT, label: "Plate", fields: { light: "UV" } },
            "en",
            savedSpies(),
            vi.fn(),
        );

        expect(result).toEqual({
            changedCount: 0,
            failedCount: 3,
            reasons: ["Not allowed."],
        });

        updateMock.mockResolvedValue(makeImage(1));
        const second = await applyBulkEdit(
            "service-1",
            [makeImage(1)],
            new Map(),
            [LIGHT],
            { ...EMPTY_DRAFT, fields: { light: "UV" } },
            "en",
            savedSpies(),
            vi.fn(),
        );
        expect(second.reasons).toEqual(["offline"]);
    });
});

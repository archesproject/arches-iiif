import { flushPromises } from "@vue/test-utils";
import { effectScope, ref } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useServiceImages } from "@/arches_iiif/ServicePage/composables/use-service-images.ts";
import {
    fetchFieldValues,
    fetchFields,
    fetchSections,
    fetchServiceImages,
} from "@/arches_iiif/api.ts";
import { makeImage, makeSection, pageOf } from "@/arches_iiif/test-utils.ts";

import type { EffectScope } from "vue";

import type { FieldDefinition, FieldValue } from "@/arches_iiif/types.ts";

vi.mock("@/arches_iiif/api.ts", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/arches_iiif/api.ts")>()),
    fetchServiceImages: vi.fn(),
    fetchFields: vi.fn(),
    fetchFieldValues: vi.fn(),
    fetchSections: vi.fn(),
}));

const fetchImagesMock = vi.mocked(fetchServiceImages);
const fetchFieldsMock = vi.mocked(fetchFields);
const fetchValuesMock = vi.mocked(fetchFieldValues);
const fetchSectionsMock = vi.mocked(fetchSections);

function makeField(
    id: string,
    level: FieldDefinition["level"],
): FieldDefinition {
    return {
        id,
        level,
        label: { en: [id] },
        position: 1,
        filled_count: 0,
        created_at: "",
        updated_at: "",
    };
}

function makeValue(
    definition: string,
    image: string | null,
    section: string | null = null,
): FieldValue {
    return {
        id: `${definition}-${image}-${section}`,
        definition,
        image,
        section,
        value: { en: ["x"] },
    };
}

let scope: EffectScope;

function load(serviceId = ref("service-1")) {
    scope = effectScope();
    return scope.run(() => useServiceImages(serviceId))!;
}

afterEach(() => {
    scope.stop();
});

beforeEach(() => {
    vi.resetAllMocks();
    fetchImagesMock.mockResolvedValue(pageOf([makeImage(1)]));
    fetchFieldsMock.mockResolvedValue([]);
    fetchValuesMock.mockResolvedValue(pageOf([]));
    fetchSectionsMock.mockResolvedValue([]);
});

describe("useServiceImages", () => {
    it("loads every page of images", async () => {
        fetchImagesMock
            .mockResolvedValueOnce(pageOf([makeImage(1), makeImage(2)], 3))
            .mockResolvedValueOnce(pageOf([makeImage(3)], 3));

        const { images, isLoading } = load();
        await flushPromises();

        expect(images.value.map((image) => image.position)).toEqual([1, 2, 3]);
        expect(fetchImagesMock.mock.calls.map((call) => call[1])).toEqual([
            { limit: 500, offset: 0 },
            { limit: 500, offset: 2 },
        ]);
        expect(isLoading.value).toBe(false);
    });

    it("stops if a page comes back empty", async () => {
        fetchImagesMock.mockResolvedValueOnce(pageOf([], 10));

        const { images } = load();
        await flushPromises();

        expect(images.value).toEqual([]);
        expect(fetchImagesMock).toHaveBeenCalledTimes(1);
    });

    it("keeps image fields and each image's values", async () => {
        fetchFieldsMock.mockResolvedValue([
            makeField("specimen", "image"),
            makeField("donor", "service"),
        ]);
        fetchValuesMock.mockResolvedValue(
            pageOf([
                makeValue("specimen", "image-1"),
                makeValue("light", "image-1"),
                makeValue("donor", null),
            ]),
        );
        fetchSectionsMock.mockResolvedValue([makeSection("part", 1, 1)]);

        const { imageFields, fieldValues, sections } = load();
        await flushPromises();

        expect(imageFields.value.map((field) => field.id)).toEqual([
            "specimen",
        ]);
        expect([...fieldValues.value.get("image-1")!]).toEqual([
            ["specimen", { en: ["x"] }],
            ["light", { en: ["x"] }],
        ]);
        expect(fieldValues.value.size).toBe(1);
        expect(sections.value).toHaveLength(1);
    });

    it("keeps section fields and each section's values apart", async () => {
        fetchFieldsMock.mockResolvedValue([
            makeField("specimen", "image"),
            makeField("dates", "section"),
        ]);
        fetchValuesMock.mockResolvedValue(
            pageOf([
                makeValue("specimen", "image-1"),
                makeValue("dates", null, "part"),
            ]),
        );

        const { sectionFields, sectionFieldValues, fieldValues } = load();
        await flushPromises();

        expect(sectionFields.value.map((field) => field.id)).toEqual(["dates"]);
        expect([...sectionFieldValues.value.get("part")!]).toEqual([
            ["dates", { en: ["x"] }],
        ]);
        expect(fieldValues.value.has("part")).toBe(false);
    });

    it("keeps the service's own fields and values apart", async () => {
        fetchFieldsMock.mockResolvedValue([
            makeField("specimen", "image"),
            makeField("collector", "service"),
        ]);
        fetchValuesMock.mockResolvedValue(
            pageOf([
                makeValue("specimen", "image-1"),
                makeValue("collector", null),
            ]),
        );

        const { serviceFields, serviceFieldValues, fieldValues } = load();
        await flushPromises();

        expect(serviceFields.value.map((field) => field.id)).toEqual([
            "collector",
        ]);
        expect([...serviceFieldValues.value]).toEqual([
            ["collector", { en: ["x"] }],
        ]);
        expect([...fieldValues.value.keys()]).toEqual(["image-1"]);
    });

    it("reports a failed load, and loads again on request", async () => {
        fetchSectionsMock.mockRejectedValueOnce(new Error("offline"));
        const { error, reload, images } = load();
        await flushPromises();
        expect(error.value).toBe("offline");

        fetchSectionsMock.mockRejectedValueOnce("still offline");
        reload();
        await flushPromises();
        expect(error.value).toBe("still offline");

        reload();
        await flushPromises();
        expect(error.value).toBeNull();
        expect(images.value).toHaveLength(1);
    });

    it("ignores answers for a service it has moved on from", async () => {
        let finishFirst = (_value: ReturnType<typeof pageOf>) => {};
        fetchImagesMock.mockReturnValueOnce(
            new Promise((resolve) => {
                finishFirst = resolve;
            }),
        );
        let failFirst = (_reason: unknown) => {};
        fetchSectionsMock.mockReturnValueOnce(
            new Promise((_resolve, reject) => {
                failFirst = reject;
            }),
        );
        const serviceId = ref("service-1");
        const { images, error, isLoading } = load(serviceId);
        serviceId.value = "service-2";
        await flushPromises();

        finishFirst(pageOf([makeImage(9)]));
        failFirst(new Error("stale"));
        await flushPromises();

        expect(images.value.map((image) => image.position)).toEqual([1]);
        expect(error.value).toBeNull();
        expect(isLoading.value).toBe(false);
    });

    it("ignores a late answer that loaded fine", async () => {
        let finishFirst = (_value: ReturnType<typeof pageOf>) => {};
        fetchImagesMock.mockReturnValueOnce(
            new Promise((resolve) => {
                finishFirst = resolve;
            }),
        );
        const serviceId = ref("service-1");
        const { images } = load(serviceId);
        serviceId.value = "service-2";
        await flushPromises();

        finishFirst(pageOf([makeImage(9)]));
        await flushPromises();

        expect(images.value.map((image) => image.position)).toEqual([1]);
    });

    it("shows a new order straight away", async () => {
        fetchImagesMock.mockResolvedValue(
            pageOf([makeImage(1), makeImage(2), makeImage(3)]),
        );
        const { images, showOrder } = load();
        await flushPromises();

        showOrder(["image-3", "image-1", "gone", "image-2"]);

        expect(images.value.map((image) => [image.id, image.position])).toEqual(
            [
                ["image-3", 1],
                ["image-1", 2],
                ["image-2", 3],
            ],
        );
    });

    it("shows a saved image in place", async () => {
        fetchImagesMock.mockResolvedValue(pageOf([makeImage(1), makeImage(2)]));
        const { images, applyImage } = load();
        await flushPromises();

        applyImage(makeImage(2, { label: { en: ["Back"] } }));

        expect(images.value.map((image) => image.label)).toEqual([
            makeImage(1).label,
            { en: ["Back"] },
        ]);
    });

    it("sets and removes a saved field value", async () => {
        fetchValuesMock.mockResolvedValue(
            pageOf([makeValue("specimen", "image-1")]),
        );
        const { fieldValues, applyFieldValue } = load();
        await flushPromises();
        const before = fieldValues.value;

        applyFieldValue("image-2", "light", { en: ["Daylight"] });
        applyFieldValue("image-1", "specimen", {});

        expect(fieldValues.value).not.toBe(before);
        expect(fieldValues.value.get("image-2")?.get("light")).toEqual({
            en: ["Daylight"],
        });
        expect(fieldValues.value.get("image-1")?.has("specimen")).toBe(false);
    });

    it("sets and removes a saved section value", async () => {
        fetchValuesMock.mockResolvedValue(
            pageOf([makeValue("dates", null, "part")]),
        );
        const { sectionFieldValues, applySectionFieldValue } = load();
        await flushPromises();

        applySectionFieldValue("other", "dates", { en: ["1921"] });
        applySectionFieldValue("part", "dates", {});

        expect(sectionFieldValues.value.get("other")?.get("dates")).toEqual({
            en: ["1921"],
        });
        expect(sectionFieldValues.value.get("part")?.has("dates")).toBe(false);
    });
});

import { ref, watchEffect } from "vue";

import {
    fetchFieldValues,
    fetchFields,
    fetchSections,
    fetchServiceImages,
} from "@/arches_iiif/api.ts";

import type { Ref } from "vue";

import type {
    FieldDefinition,
    LanguageMap,
    Page,
    PageRequest,
    Section,
    ServiceImage,
} from "@/arches_iiif/types.ts";

// The API's largest page.
const PAGE_SIZE = 500;

export interface ServiceImages {
    images: Ref<ServiceImage[]>;
    // The Other fields set up for this service's images.
    imageFields: Ref<FieldDefinition[]>;
    // For each image id, its Other field values by field id.
    fieldValues: Ref<Map<string, Map<string, LanguageMap>>>;
    sections: Ref<Section[]>;
    isLoading: Ref<boolean>;
    error: Ref<string | null>;
    reload: () => void;
    // Shows a new order straight away, before the server confirms it.
    showOrder: (orderedIds: string[]) => void;
    // Show changes the server has saved, without loading everything again.
    applyImage: (image: ServiceImage) => void;
    // An empty map removes the value.
    applyFieldValue: (
        imageId: string,
        fieldId: string,
        value: LanguageMap,
    ) => void;
}

async function fetchEveryPage<Item>(
    fetchPage: (page: PageRequest) => Promise<Page<Item>>,
): Promise<Item[]> {
    const items: Item[] = [];
    for (;;) {
        const page = await fetchPage({
            limit: PAGE_SIZE,
            offset: items.length,
        });
        items.push(...page.results);
        if (page.results.length === 0 || items.length >= page.count) {
            return items;
        }
    }
}

// Every image of a service, with what the Images tab needs to filter them.
// The tab filters in the browser (docs/design, "Size bands").
export function useServiceImages(serviceId: Ref<string>): ServiceImages {
    const images = ref<ServiceImage[]>([]);
    const imageFields = ref<FieldDefinition[]>([]);
    const fieldValues = ref(new Map<string, Map<string, LanguageMap>>());
    const sections = ref<Section[]>([]);
    const isLoading = ref(true);
    const error = ref<string | null>(null);
    const reloads = ref(0);
    let latestRequest = 0;

    watchEffect(async () => {
        void reloads.value;
        const id = serviceId.value;
        const request = ++latestRequest;
        isLoading.value = true;
        error.value = null;
        try {
            const [loadedImages, fields, values, loadedSections] =
                await Promise.all([
                    fetchEveryPage((page) => fetchServiceImages(id, page)),
                    fetchFields(id),
                    fetchEveryPage((page) => fetchFieldValues(id, {}, page)),
                    fetchSections(id),
                ]);
            if (request !== latestRequest) {
                return;
            }
            const fieldsForImages = fields.filter(
                (field) => field.level === "image",
            );
            const valuesByImage = new Map<string, Map<string, LanguageMap>>();
            for (const value of values) {
                if (value.image) {
                    const imageValues =
                        valuesByImage.get(value.image) ?? new Map();
                    imageValues.set(value.definition, value.value);
                    valuesByImage.set(value.image, imageValues);
                }
            }
            images.value = loadedImages;
            imageFields.value = fieldsForImages;
            fieldValues.value = valuesByImage;
            sections.value = loadedSections;
        } catch (caught) {
            if (request === latestRequest) {
                error.value =
                    caught instanceof Error ? caught.message : String(caught);
            }
        } finally {
            if (request === latestRequest) {
                isLoading.value = false;
            }
        }
    });

    function reload(): void {
        reloads.value += 1;
    }

    function showOrder(orderedIds: string[]): void {
        const byId = new Map(images.value.map((image) => [image.id, image]));
        images.value = orderedIds
            .flatMap((id) => byId.get(id) ?? [])
            .map((image, index) => ({ ...image, position: index + 1 }));
    }

    function applyImage(changed: ServiceImage): void {
        images.value = images.value.map((image) =>
            image.id === changed.id ? changed : image,
        );
    }

    function applyFieldValue(
        imageId: string,
        fieldId: string,
        value: LanguageMap,
    ): void {
        const byImage = new Map(fieldValues.value);
        const imageValues = new Map(byImage.get(imageId));
        if (Object.keys(value).length > 0) {
            imageValues.set(fieldId, value);
        } else {
            imageValues.delete(fieldId);
        }
        byImage.set(imageId, imageValues);
        fieldValues.value = byImage;
    }

    return {
        images,
        imageFields,
        fieldValues,
        sections,
        isLoading,
        error,
        reload,
        showOrder,
        applyImage,
        applyFieldValue,
    };
}

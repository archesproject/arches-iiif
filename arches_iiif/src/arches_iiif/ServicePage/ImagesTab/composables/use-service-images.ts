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
    // For each image id, the ids of the Other fields it has a value for.
    filledFields: Ref<Map<string, Set<string>>>;
    sections: Ref<Section[]>;
    isLoading: Ref<boolean>;
    error: Ref<string | null>;
    reload: () => void;
    // Shows a new order straight away, before the server confirms it.
    showOrder: (orderedIds: string[]) => void;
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
    const filledFields = ref(new Map<string, Set<string>>());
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
            const filled = new Map<string, Set<string>>();
            for (const value of values) {
                if (value.image) {
                    const imageFieldIds = filled.get(value.image) ?? new Set();
                    imageFieldIds.add(value.definition);
                    filled.set(value.image, imageFieldIds);
                }
            }
            images.value = loadedImages;
            imageFields.value = fieldsForImages;
            filledFields.value = filled;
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

    return {
        images,
        imageFields,
        filledFields,
        sections,
        isLoading,
        error,
        reload,
        showOrder,
    };
}

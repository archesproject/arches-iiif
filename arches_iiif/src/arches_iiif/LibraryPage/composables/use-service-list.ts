import { ref, watchEffect } from "vue";

import { fetchServices } from "@/arches_iiif/api.ts";

import type { Ref } from "vue";
import type { Service } from "@/arches_iiif/types.ts";

export interface ServiceList {
    services: Ref<Service[]>;
    count: Ref<number>;
    isLoading: Ref<boolean>;
    error: Ref<string | null>;
    reload: () => void;
}

// One page of services matching a search. Refetches when the search or page
// changes; a slower, older response never replaces a newer one.
export function useServiceList(
    search: Ref<string>,
    page: Ref<number>,
    pageSize: number,
): ServiceList {
    const services = ref<Service[]>([]);
    const count = ref(0);
    const isLoading = ref(true);
    const error = ref<string | null>(null);
    const reloads = ref(0);
    let latestRequest = 0;

    watchEffect(async () => {
        void reloads.value;
        const request = ++latestRequest;
        const limit = pageSize;
        const offset = page.value * pageSize;
        const searchText = search.value.trim();
        isLoading.value = true;
        error.value = null;
        try {
            const result = await fetchServices({ limit, offset }, searchText);
            if (request === latestRequest) {
                services.value = result.results;
                count.value = result.count;
            }
        } catch (caught) {
            if (request === latestRequest) {
                error.value =
                    caught instanceof Error ? caught.message : String(caught);
                services.value = [];
                count.value = 0;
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

    return { services, count, isLoading, error, reload };
}

import { computed, ref } from "vue";

import { filterParams } from "@/arches_iiif/api.ts";

import type { ComputedRef, Ref } from "vue";
import type { BulkSelection, ServiceFilters } from "@/arches_iiif/types.ts";

// How much of the page shown is selected: the header checkbox shows it.
export type PageSelection = "all" | "some" | "none";

export interface ServiceSelection {
    // Every service the filters match, less those unticked, rather than
    // the ones ticked.
    isAllMatching: Ref<boolean>;
    count: ComputedRef<number>;
    isActive: ComputedRef<boolean>;
    // What the server is sent; null while nothing is selected.
    selection: ComputedRef<BulkSelection | null>;
    isSelected: (serviceId: string) => boolean;
    pageSelection: (pageIds: string[]) => PageSelection;
    toggle: (serviceId: string) => void;
    togglePage: (pageIds: string[]) => void;
    selectAllMatching: () => void;
    selectOnly: (serviceIds: string[]) => void;
    clear: () => void;
}

// The library's selected services. Ticked ones are kept by id, so they
// stay selected from page to page. "All that match" keeps the unticked
// instead, and counts from the list's total.
export function useServiceSelection(
    filters: Ref<ServiceFilters>,
    total: Ref<number>,
): ServiceSelection {
    const isAllMatching = ref(false);
    // The ticked services, or with isAllMatching the unticked ones.
    const marked = ref(new Set<string>());

    const count = computed((): number =>
        isAllMatching.value
            ? Math.max(0, total.value - marked.value.size)
            : marked.value.size,
    );

    const isActive = computed((): boolean => count.value > 0);

    const selection = computed((): BulkSelection | null => {
        if (!isActive.value) {
            return null;
        }
        if (isAllMatching.value) {
            return {
                filters: filterParams(filters.value),
                exclude: [...marked.value],
            };
        }
        return { ids: [...marked.value] };
    });

    function isSelected(serviceId: string): boolean {
        return marked.value.has(serviceId) !== isAllMatching.value;
    }

    function pageSelection(pageIds: string[]): PageSelection {
        const selected = pageIds.filter(isSelected).length;
        if (selected === 0) {
            return "none";
        }
        return selected === pageIds.length ? "all" : "some";
    }

    function setMarked(next: Set<string>): void {
        marked.value = next;
        if (isAllMatching.value && count.value === 0) {
            clear();
        }
    }

    function toggle(serviceId: string): void {
        const next = new Set(marked.value);
        if (next.has(serviceId)) {
            next.delete(serviceId);
        } else {
            next.add(serviceId);
        }
        setMarked(next);
    }

    // Selects the whole page, or when it all is already, none of it.
    function togglePage(pageIds: string[]): void {
        const selectAll = pageSelection(pageIds) !== "all";
        const next = new Set(marked.value);
        for (const serviceId of pageIds) {
            // Marked means ticked, or with all matching, unticked.
            if (selectAll !== isAllMatching.value) {
                next.add(serviceId);
            } else {
                next.delete(serviceId);
            }
        }
        setMarked(next);
    }

    function selectAllMatching(): void {
        isAllMatching.value = true;
        marked.value = new Set();
    }

    function selectOnly(serviceIds: string[]): void {
        isAllMatching.value = false;
        marked.value = new Set(serviceIds);
    }

    function clear(): void {
        isAllMatching.value = false;
        marked.value = new Set();
    }

    return {
        isAllMatching,
        count,
        isActive,
        selection,
        isSelected,
        pageSelection,
        toggle,
        togglePage,
        selectAllMatching,
        selectOnly,
        clear,
    };
}

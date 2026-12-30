<script setup lang="ts">
import { computed } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";

import LaterFeature from "@/arches_iiif/components/LaterFeature.vue";

import { useLaterFeatures } from "@/arches_iiif/composables/use-later-features.ts";

const ADD_REQUESTED_EVENT = "add-requested" as const;
const FILTER_CLEARED_EVENT = "filter-cleared" as const;
const MOVE_REQUESTED_EVENT = "move-requested" as const;
const REMOVE_REQUESTED_EVENT = "remove-requested" as const;

const props = defineProps<{
    shownCount: number;
    total: number;
    selectedCount: number;
    // What the images are filtered by, or empty when they aren't.
    filterLabel: string;
    hint: string;
    // False for a partner's service: no adding, moving or removing.
    canEdit: boolean;
}>();

const emit = defineEmits<{
    (event: typeof ADD_REQUESTED_EVENT): void;
    (event: typeof FILTER_CLEARED_EVENT): void;
    (event: typeof MOVE_REQUESTED_EVENT): void;
    (event: typeof REMOVE_REQUESTED_EVENT): void;
}>();

const { $gettext, $ngettext, interpolate } = useGettext();
const laterFeatures = useLaterFeatures();

const resultText = computed((): string =>
    interpolate(
        $ngettext(
            "%{shown} of %{total} image",
            "%{shown} of %{total} images",
            props.total,
        ),
        { shown: props.shownCount, total: props.total },
    ),
);

const selectionText = computed((): string =>
    props.selectedCount
        ? interpolate($gettext("· %{count} selected"), {
              count: props.selectedCount,
          })
        : "",
);
</script>

<template>
    <div
        class="results-bar"
        :class="{ 'has-selection': props.selectedCount > 0 }"
    >
        <strong aria-live="polite">{{ resultText }}</strong>
        <span
            v-if="selectionText"
            class="selection"
        >
            {{ selectionText }}
        </span>
        <button
            v-if="props.filterLabel"
            class="filter"
            type="button"
            :aria-label="
                interpolate($gettext('Clear the filter: %{filter}'), {
                    filter: props.filterLabel,
                })
            "
            @click="emit(FILTER_CLEARED_EVENT)"
        >
            <span>{{ props.filterLabel }}</span>
            <i
                class="pi pi-times"
                aria-hidden="true"
            />
        </button>
        <span class="hint">{{ props.hint }}</span>
        <Button
            v-if="props.canEdit"
            size="small"
            variant="outlined"
            icon="pi pi-plus"
            :label="$gettext('Add images')"
            @click="emit(ADD_REQUESTED_EVENT)"
        />
        <LaterFeature :message="laterFeatures.contentState">
            <Button
                size="small"
                variant="outlined"
                :label="$gettext('Open in a IIIF viewer')"
                :disabled="true"
            />
        </LaterFeature>
        <template v-if="props.canEdit">
            <Button
                size="small"
                variant="outlined"
                :label="$gettext('Move to…')"
                :disabled="props.selectedCount === 0"
                @click="emit(MOVE_REQUESTED_EVENT)"
            />
            <Button
                size="small"
                variant="outlined"
                severity="danger"
                :label="$gettext('Remove')"
                :disabled="props.selectedCount === 0"
                @click="emit(REMOVE_REQUESTED_EVENT)"
            />
        </template>
    </div>
</template>

<style scoped>
.results-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 1rem;
    padding: 0.8rem 1.2rem;
    border: 0.1rem solid var(--iiif-card-border);
    border-radius: 0.4rem;
    background: var(--p-content-background);
}

.results-bar.has-selection {
    background: var(--p-highlight-background);
}

.results-bar .selection {
    color: var(--p-text-muted-color);
}

.results-bar .filter {
    display: inline-flex;
    align-items: center;
    gap: 0.6rem;
    padding: 0.3rem 0.8rem;
    border: 0;
    border-radius: 10rem;
    background: var(--p-highlight-background);
    color: var(--p-highlight-color);
    font: inherit;
    font-size: 1.2rem;
    font-weight: 600;
    cursor: pointer;
}

.results-bar .filter .pi {
    font-size: 1rem;
}

.results-bar .hint {
    margin-inline-start: auto;
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}

.results-bar .p-button {
    min-block-size: 3rem;
}
</style>

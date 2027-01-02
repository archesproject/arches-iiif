<script setup lang="ts">
import { computed } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import Checkbox from "openvue/checkbox";

import { useBulkWords } from "@/arches_iiif/LibraryPage/composables/use-bulk-words.ts";

import type { PageSelection } from "@/arches_iiif/LibraryPage/composables/use-service-selection.ts";
import type { BulkAction, BulkSummary } from "@/arches_iiif/types.ts";

const PAGE_TOGGLED_EVENT = "page-toggled" as const;
const ALL_MATCHING_SELECTED_EVENT = "all-matching-selected" as const;
const PAGE_ONLY_SELECTED_EVENT = "page-only-selected" as const;
const CLEARED_EVENT = "cleared" as const;
const ACTION_REQUESTED_EVENT = "action-requested" as const;

// The library's toolbar while services are selected: how many, how far the
// selection reaches, and what can be done to them.
const props = defineProps<{
    count: number;
    isAllMatching: boolean;
    // How many services the page shows, and how many the filters match.
    pageCount: number;
    total: number;
    pageSelection: PageSelection;
    // What each action would do; null until the server has said.
    summary: BulkSummary | null;
    checkError: string | null;
}>();

const emit = defineEmits<{
    (event: typeof PAGE_TOGGLED_EVENT): void;
    (event: typeof ALL_MATCHING_SELECTED_EVENT): void;
    (event: typeof PAGE_ONLY_SELECTED_EVENT): void;
    (event: typeof CLEARED_EVENT): void;
    (event: typeof ACTION_REQUESTED_EVENT, action: BulkAction): void;
}>();

const { $gettext, $ngettext, interpolate } = useGettext();
const bulkWords = useBulkWords();

// Every match is selected, whether by "select all that match" or because the
// page already holds them all.
const coversEveryMatch = computed(
    (): boolean =>
        props.isAllMatching || (props.total > 0 && props.count === props.total),
);

const countText = computed((): string =>
    coversEveryMatch.value
        ? interpolate($gettext("All %{count} selected"), { count: props.count })
        : interpolate($gettext("%{count} selected"), { count: props.count }),
);

const canReachFurther = computed((): boolean => props.total > props.pageCount);

const isWholePageOnly = computed(
    (): boolean =>
        !props.isAllMatching &&
        props.pageSelection === "all" &&
        props.count === props.pageCount &&
        canReachFurther.value,
);

const publishCount = computed(
    (): number => props.summary?.publish.ids.length ?? 0,
);
const deleteCount = computed(
    (): number => props.summary?.delete.ids.length ?? 0,
);

const publishLabel = computed((): string =>
    partLabel($gettext("Publish changes"), publishCount.value),
);
const deleteLabel = computed((): string =>
    partLabel($gettext("Delete…"), deleteCount.value),
);

// Why publishing leaves some out; empty when it takes them all.
const publishSkipText = computed((): string => {
    const summary = props.summary;
    if (summary === null || publishCount.value === props.count) {
        return "";
    }
    return interpolate(
        $gettext("%{ready} of %{count} can be published. Skipped: %{reasons}."),
        {
            ready: publishCount.value,
            count: props.count,
            reasons: bulkWords.publishSkipReasons(summary),
        },
    );
});

const deleteSkipText = computed((): string => {
    const annotated = props.summary?.delete.skipped.annotated ?? 0;
    if (annotated === 0) {
        return "";
    }
    return interpolate(
        $ngettext(
            "%{count} can't be deleted: its images are annotated in Arches.",
            "%{count} can't be deleted: their images are annotated in Arches.",
            annotated,
        ),
        { count: annotated },
    );
});

// "Publish changes (140 of 165)" when the action leaves some out.
function partLabel(label: string, ready: number): string {
    if (props.summary === null || ready === props.count) {
        return label;
    }
    return interpolate($gettext("%{label} (%{ready} of %{count})"), {
        label,
        ready,
        count: props.count,
    });
}
</script>

<template>
    <div
        class="selection-bar"
        role="region"
        :aria-label="$gettext('Selected image services')"
    >
        <div class="bar-row">
            <span class="bar-select-page">
                <Checkbox
                    input-id="library-select-page"
                    :binary="true"
                    :model-value="props.pageSelection === 'all'"
                    :indeterminate="props.pageSelection === 'some'"
                    @update:model-value="emit(PAGE_TOGGLED_EVENT)"
                />
                <label for="library-select-page">{{
                    $gettext("Select all")
                }}</label>
            </span>
            <strong
                class="selected-count"
                aria-live="polite"
            >
                {{ countText }}
            </strong>
            <span
                class="bar-divider"
                aria-hidden="true"
            />
            <span
                v-tooltip.bottom="publishSkipText"
                class="bar-action"
            >
                <Button
                    class="publish-selected"
                    size="small"
                    variant="outlined"
                    :label="publishLabel"
                    :disabled="publishCount === 0"
                    :loading="props.summary === null && !props.checkError"
                    @click="emit(ACTION_REQUESTED_EVENT, 'publish')"
                />
            </span>
            <span
                v-tooltip.bottom="deleteSkipText"
                class="bar-action"
            >
                <Button
                    class="delete-selected"
                    size="small"
                    severity="danger"
                    variant="outlined"
                    :label="deleteLabel"
                    :disabled="deleteCount === 0"
                    @click="emit(ACTION_REQUESTED_EVENT, 'delete')"
                />
            </span>
            <button
                class="bar-clear"
                type="button"
                @click="emit(CLEARED_EVENT)"
            >
                <i
                    class="pi pi-times"
                    aria-hidden="true"
                />
                <span>{{ $gettext("Clear selection") }}</span>
            </button>
        </div>
        <p
            v-if="props.checkError"
            class="bar-check-error"
            role="alert"
        >
            {{
                interpolate(
                    $gettext("The selection couldn't be checked: %{error}"),
                    { error: props.checkError },
                )
            }}
        </p>
        <p
            v-if="props.isAllMatching"
            class="bar-scope"
        >
            <span>{{
                interpolate(
                    $gettext(
                        "All %{count} image services that match are selected, on every page.",
                    ),
                    { count: props.count },
                )
            }}</span>
            <button
                v-if="canReachFurther"
                class="bar-scope-link"
                type="button"
                @click="emit(PAGE_ONLY_SELECTED_EVENT)"
            >
                {{ $gettext("Select just this page") }}
            </button>
        </p>
        <p
            v-else-if="isWholePageOnly"
            class="bar-scope"
        >
            <span>{{
                interpolate(
                    $gettext("All %{count} on this page are selected."),
                    { count: props.count },
                )
            }}</span>
            <button
                class="bar-scope-link"
                type="button"
                @click="emit(ALL_MATCHING_SELECTED_EVENT)"
            >
                {{
                    interpolate($gettext("Select all %{total} that match"), {
                        total: props.total,
                    })
                }}
            </button>
        </p>
    </div>
</template>

<style scoped>
.selection-bar {
    display: flex;
    flex-direction: column;
    gap: 1rem;
}

.selection-bar .bar-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 1.2rem;
    min-block-size: var(--iiif-control-height);
}

.selection-bar .bar-select-page {
    display: inline-flex;
    align-items: center;
    gap: 0.6rem;
    font-size: 1.3rem;
    cursor: pointer;
}

.selection-bar .bar-select-page label {
    cursor: pointer;
}

.selection-bar .selected-count {
    font-size: 1.4rem;
    font-weight: 600;
}

.selection-bar .bar-divider {
    inline-size: 0.1rem;
    block-size: 2.4rem;
    background: var(--p-content-border-color);
}

.selection-bar .bar-action {
    display: inline-flex;
}

.selection-bar .bar-clear {
    display: inline-flex;
    align-items: center;
    gap: 0.6rem;
    margin-inline-start: auto;
    padding: 0.6rem 1rem;
    border: 0;
    border-radius: var(--p-content-border-radius);
    background: none;
    color: var(--iiif-subdued-title);
    font: inherit;
    font-size: 1.3rem;
    font-weight: 600;
    cursor: pointer;
}

.selection-bar .bar-clear:hover {
    background: var(--p-content-hover-background);
}

.selection-bar .bar-clear .pi {
    font-size: 1.1rem;
}

.selection-bar .bar-scope,
.selection-bar .bar-check-error {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.6rem;
    padding: 0.8rem 1rem;
    border-radius: var(--p-content-border-radius);
    background: var(--p-content-background);
    font-size: 1.3rem;
}

.selection-bar .bar-check-error {
    color: var(--iiif-danger-color);
}

.selection-bar .bar-scope-link {
    padding: 0;
    border: 0;
    background: none;
    color: var(--p-primary-color);
    font: inherit;
    font-weight: 600;
    text-decoration: underline;
    cursor: pointer;
}
</style>

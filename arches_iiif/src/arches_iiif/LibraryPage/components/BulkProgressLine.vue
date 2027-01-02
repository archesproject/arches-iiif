<script setup lang="ts">
import { computed } from "vue";
import { useGettext } from "vue3-gettext";

import type { BulkAction } from "@/arches_iiif/types.ts";

const STOP_REQUESTED_EVENT = "stop-requested" as const;
const PERCENT = 100;

// The library's toolbar while a bulk action runs.
const props = defineProps<{
    action: BulkAction;
    done: number;
    total: number;
    isStopping: boolean;
}>();

const emit = defineEmits<{
    (event: typeof STOP_REQUESTED_EVENT): void;
}>();

const { $gettext, $ngettext, interpolate } = useGettext();

const headline = computed((): string => {
    const words =
        props.action === "publish"
            ? $ngettext(
                  "Publishing %{total} image service… %{done} done",
                  "Publishing %{total} image services… %{done} done",
                  props.total,
              )
            : $ngettext(
                  "Deleting %{total} image service… %{done} done",
                  "Deleting %{total} image services… %{done} done",
                  props.total,
              );
    return interpolate(words, { total: props.total, done: props.done });
});

const percent = computed((): number =>
    Math.round((props.done / props.total) * PERCENT),
);

const meterStyle = computed(() => ({ inlineSize: `${percent.value}%` }));
</script>

<template>
    <div class="bulk-progress-line">
        <i
            class="pi pi-spin pi-spinner"
            aria-hidden="true"
        />
        <strong
            class="run-headline"
            aria-live="polite"
        >
            {{ headline }}
        </strong>
        <span
            class="run-meter"
            role="progressbar"
            aria-valuemin="0"
            :aria-label="headline"
            :aria-valuemax="PERCENT"
            :aria-valuenow="percent"
        >
            <span
                class="run-meter-fill"
                :style="meterStyle"
            />
        </span>
        <span class="run-note">{{
            $gettext("Keep this page open until it finishes.")
        }}</span>
        <button
            class="run-stop"
            type="button"
            :disabled="props.isStopping"
            @click="emit(STOP_REQUESTED_EVENT)"
        >
            {{
                props.isStopping
                    ? $gettext("Stopping after this batch…")
                    : $gettext("Stop after this batch")
            }}
        </button>
    </div>
</template>

<style scoped>
.bulk-progress-line {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 1.4rem;
    min-block-size: var(--iiif-control-height);
}

.bulk-progress-line .pi {
    color: var(--p-primary-color);
    font-size: 1.6rem;
}

.bulk-progress-line .run-headline {
    font-size: 1.4rem;
    font-weight: 600;
}

.bulk-progress-line .run-meter {
    flex: 1 1 20rem;
    max-inline-size: 42rem;
    block-size: 0.8rem;
    overflow: hidden;
    border-radius: 0.4rem;
    background: var(--p-primary-200);
}

.bulk-progress-line .run-meter-fill {
    display: block;
    block-size: 100%;
    background: var(--p-primary-color);
    transition: inline-size 0.3s;
}

.bulk-progress-line .run-note {
    color: var(--p-text-muted-color);
    font-size: 1.3rem;
}

.bulk-progress-line .run-stop {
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

.bulk-progress-line .run-stop:hover:not(:disabled) {
    background: var(--p-content-hover-background);
}

.bulk-progress-line .run-stop:disabled {
    cursor: default;
    opacity: 0.6;
}

@media (prefers-reduced-motion: reduce) {
    .bulk-progress-line .run-meter-fill {
        transition: none;
    }
}
</style>

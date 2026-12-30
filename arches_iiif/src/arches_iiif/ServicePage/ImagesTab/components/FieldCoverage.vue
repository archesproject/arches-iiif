<script setup lang="ts">
import { useGettext } from "vue3-gettext";

import type { CoverageRow } from "@/arches_iiif/ServicePage/ImagesTab/types.ts";

const MISSING_SHOWN_EVENT = "missing-shown" as const;
// Above this share of images the bar is the primary colour, below it amber.
const MOSTLY_FILLED = 0.8;
const PERCENT = 100;

interface MissingShownEvent {
    key: string;
}

// How many images have each field, with a link to the ones that don't. The
// service has at least one image.
const props = defineProps<{
    rows: CoverageRow[];
    total: number;
    intro: string;
}>();

const emit = defineEmits<{
    (event: typeof MISSING_SHOWN_EVENT, payload: MissingShownEvent): void;
}>();

const { $gettext, interpolate } = useGettext();

function share(row: CoverageRow): number {
    return row.filledCount / props.total;
}

function level(row: CoverageRow): string {
    const filled = share(row);
    if (filled === 1) {
        return "complete";
    }
    return filled > MOSTLY_FILLED ? "mostly" : "low";
}
</script>

<template>
    <section
        class="field-coverage"
        :aria-label="$gettext('Metadata coverage')"
    >
        <h2>{{ $gettext("Metadata coverage") }}</h2>
        <p class="intro">{{ props.intro }}</p>
        <div
            v-for="row in props.rows"
            :key="row.key"
            class="coverage-row"
        >
            <span class="numbers">
                <span class="field">{{ row.label }}</span>
                <span class="count">
                    {{
                        interpolate($gettext("%{filled} of %{total}"), {
                            filled: row.filledCount,
                            total: props.total,
                        })
                    }}
                </span>
            </span>
            <span
                class="bar"
                role="img"
                :aria-label="
                    interpolate($gettext('%{field}: %{filled} of %{total}'), {
                        field: row.label,
                        filled: row.filledCount,
                        total: props.total,
                    })
                "
            >
                <span
                    class="fill"
                    :class="level(row)"
                    :style="{ inlineSize: `${share(row) * PERCENT}%` }"
                />
            </span>
            <button
                v-if="row.filledCount < props.total"
                class="show-missing"
                type="button"
                @click="emit(MISSING_SHOWN_EVENT, { key: row.key })"
            >
                {{
                    interpolate($gettext("Show %{count} missing"), {
                        count: props.total - row.filledCount,
                    })
                }}
            </button>
        </div>
    </section>
</template>

<style scoped>
.field-coverage {
    display: flex;
    flex-direction: column;
    gap: 1.2rem;
}

.field-coverage h2 {
    font-size: 1.5rem;
}

.field-coverage .intro {
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}

.field-coverage .coverage-row {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
}

.field-coverage .numbers {
    display: flex;
    justify-content: space-between;
    gap: 0.8rem;
}

.field-coverage .field {
    font-weight: 600;
}

.field-coverage .count {
    color: var(--p-text-muted-color);
}

.field-coverage .bar {
    display: block;
    block-size: 0.6rem;
    overflow: hidden;
    border-radius: 0.3rem;
    background: var(--p-content-border-color);
}

.field-coverage .fill {
    display: block;
    block-size: 100%;
    background: var(--p-tag-warn-color);
}

.field-coverage .fill.mostly {
    background: var(--p-primary-color);
}

.field-coverage .fill.complete {
    background: var(--iiif-live-color);
}

.field-coverage .show-missing {
    align-self: flex-start;
    padding: 0;
    border: 0;
    background: none;
    color: var(--p-primary-color);
    font: inherit;
    font-size: 1.2rem;
    text-decoration: underline;
    cursor: pointer;
}
</style>

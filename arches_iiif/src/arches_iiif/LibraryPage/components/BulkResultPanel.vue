<script setup lang="ts">
import { computed } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";

import { routeNames } from "@/arches_iiif/route-names.ts";
import { textIn } from "@/arches_iiif/utils/language-map.ts";

import type { BulkAction, BulkFailure } from "@/arches_iiif/types.ts";

const SELECT_FAILED_EVENT = "select-failed" as const;
const RETRY_EVENT = "retry" as const;
const DISMISSED_EVENT = "dismissed" as const;

// What a bulk action that didn't do everything left: those that failed and
// why, those it didn't reach, or the error that stopped it.
const props = defineProps<{
    action: BulkAction;
    total: number;
    done: number;
    failed: BulkFailure[];
    notAttempted: number;
    error: string | null;
}>();

const emit = defineEmits<{
    (event: typeof SELECT_FAILED_EVENT): void;
    (event: typeof RETRY_EVENT): void;
    (event: typeof DISMISSED_EVENT): void;
}>();

const { $gettext, $ngettext, interpolate, current } = useGettext();

// Those still there to select or try again: the ones that failed, less
// those already gone, and those not reached.
const retryableCount = computed(
    (): number =>
        props.failed.filter((failure) => Object.keys(failure.label).length > 0)
            .length + props.notAttempted,
);

const headline = computed((): string => {
    const words =
        props.action === "publish"
            ? $ngettext(
                  "Published %{done} of %{total} image service.",
                  "Published %{done} of %{total} image services.",
                  props.total,
              )
            : $ngettext(
                  "Deleted %{done} of %{total} image service.",
                  "Deleted %{done} of %{total} image services.",
                  props.total,
              );
    return interpolate(words, { done: props.done, total: props.total });
});

const failedText = computed((): string => {
    const count = props.failed.length;
    const words =
        props.action === "publish"
            ? $ngettext(
                  "%{count} couldn't be published.",
                  "%{count} couldn't be published.",
                  count,
              )
            : $ngettext(
                  "%{count} couldn't be deleted.",
                  "%{count} couldn't be deleted.",
                  count,
              );
    return interpolate(words, { count });
});

const notAttemptedText = computed((): string => {
    if (props.error !== null) {
        return interpolate(
            $ngettext(
                "It stopped with %{count} left: %{error}",
                "It stopped with %{count} left: %{error}",
                props.notAttempted,
            ),
            { count: props.notAttempted, error: props.error },
        );
    }
    return interpolate(
        $ngettext(
            "Stopped with %{count} left.",
            "Stopped with %{count} left.",
            props.notAttempted,
        ),
        { count: props.notAttempted },
    );
});

const selectLabel = computed((): string =>
    interpolate($gettext("Select the %{count}"), {
        count: retryableCount.value,
    }),
);

const retryLabel = computed((): string =>
    interpolate($gettext("Try the %{count} again"), {
        count: retryableCount.value,
    }),
);

function titleOf(failure: BulkFailure): string {
    return textIn(failure.label, current) || $gettext("Untitled image service");
}
</script>

<template>
    <section
        class="bulk-result-panel"
        role="status"
    >
        <div class="result-row">
            <i
                class="pi pi-exclamation-triangle"
                aria-hidden="true"
            />
            <strong class="result-headline">{{ headline }}</strong>
            <span v-if="props.failed.length > 0">{{ failedText }}</span>
            <span v-if="props.notAttempted > 0">{{ notAttemptedText }}</span>
            <Button
                v-if="retryableCount > 0"
                class="select-failed"
                size="small"
                variant="outlined"
                :label="selectLabel"
                @click="emit(SELECT_FAILED_EVENT)"
            />
            <Button
                v-if="retryableCount > 0"
                class="retry"
                size="small"
                variant="outlined"
                :label="retryLabel"
                @click="emit(RETRY_EVENT)"
            />
            <button
                class="result-dismiss"
                type="button"
                @click="emit(DISMISSED_EVENT)"
            >
                <i
                    class="pi pi-times"
                    aria-hidden="true"
                />
                <span>{{ $gettext("Dismiss") }}</span>
            </button>
        </div>
        <ul
            v-if="props.failed.length > 0"
            class="failures"
        >
            <li
                v-for="failure in props.failed"
                :key="failure.id"
            >
                <router-link
                    v-if="Object.keys(failure.label).length > 0"
                    class="title"
                    :to="{
                        name: routeNames.service,
                        params: { serviceId: failure.id },
                    }"
                >
                    {{ titleOf(failure) }}
                </router-link>
                <span
                    v-else
                    class="title gone"
                >
                    {{ $gettext("A deleted image service") }}
                </span>
                <span class="reason">{{ failure.reason }}</span>
            </li>
        </ul>
    </section>
</template>

<style scoped>
.bulk-result-panel {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    padding: 1.2rem 1.4rem;
    border: 0.1rem solid var(--iiif-warn-panel-border);
    border-radius: var(--p-content-border-radius);
    background: var(--iiif-warn-panel-background);
    font-size: 1.3rem;
}

.bulk-result-panel .result-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 1.2rem;
}

.bulk-result-panel .result-row .pi-exclamation-triangle {
    color: var(--iiif-warn-color);
    font-size: 1.6rem;
}

.bulk-result-panel .result-headline {
    font-size: 1.4rem;
    font-weight: 600;
}

.bulk-result-panel .result-dismiss {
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
    font-weight: 600;
    cursor: pointer;
}

.bulk-result-panel .result-dismiss .pi {
    font-size: 1.1rem;
}

.bulk-result-panel .failures {
    display: flex;
    flex-direction: column;
    margin: 0;
    padding: 0;
    border-block-start: 0.1rem solid var(--iiif-warn-panel-border);
    list-style: none;
}

.bulk-result-panel .failures li {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem 1.6rem;
    padding-block: 0.8rem;
    border-block-end: 0.1rem solid var(--iiif-warn-panel-border);
}

.bulk-result-panel .failures li:last-child {
    border-block-end: 0;
}

.bulk-result-panel .failures .title {
    flex: 0 0 26rem;
    font-weight: 600;
    text-decoration: none;
}

.bulk-result-panel .failures .title.gone {
    color: var(--p-text-muted-color);
}

.bulk-result-panel .failures .reason {
    flex: 1 1 24rem;
    color: var(--iiif-subdued-title);
}
</style>

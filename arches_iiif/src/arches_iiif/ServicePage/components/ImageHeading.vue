<script setup lang="ts">
import { inject, onMounted, onUnmounted } from "vue";
import { useGettext } from "vue3-gettext";

import HidePanelButton from "@/arches_iiif/ServicePage/components/HidePanelButton.vue";

import { SIDE_PANEL_KEY } from "@/arches_iiif/ServicePage/side-panel-context.ts";

import type { SidePanelContext } from "@/arches_iiif/ServicePage/side-panel-context.ts";
import type { StepRequestedEvent } from "@/arches_iiif/ServicePage/types.ts";

const STEP_REQUESTED_EVENT = "step-requested" as const;

// The top of an image panel: the image's name and place, and a line about
// it such as its file and size. A panel that steps through images puts
// arrows round its place.
const props = withDefaults(
    defineProps<{
        name: string;
        position: number;
        total: number;
        details: string;
        canStep?: boolean;
        hasPrevious?: boolean;
        hasNext?: boolean;
    }>(),
    { canStep: false, hasPrevious: false, hasNext: false },
);

const emit = defineEmits<{
    (event: typeof STEP_REQUESTED_EVENT, payload: StepRequestedEvent): void;
}>();

// Always in a side panel, whose hide button sits at the end of the title row.
const panel = inject(SIDE_PANEL_KEY) as SidePanelContext;

const { $gettext, interpolate } = useGettext();

onMounted(() => {
    panel.headingCount.value += 1;
});

onUnmounted(() => {
    panel.headingCount.value -= 1;
});
</script>

<template>
    <div class="image-heading">
        <div class="title-row">
            <h2>{{ props.name }}</h2>
            <span class="place">
                <button
                    v-if="props.canStep"
                    class="step"
                    type="button"
                    :aria-label="$gettext('Previous image')"
                    :title="$gettext('Previous image')"
                    :disabled="!props.hasPrevious"
                    @click="
                        emit(STEP_REQUESTED_EVENT, { direction: 'previous' })
                    "
                >
                    <i
                        class="pi pi-angle-left"
                        aria-hidden="true"
                    />
                </button>
                <span class="position">
                    {{
                        interpolate($gettext("#%{position} of %{total}"), {
                            position: props.position,
                            total: props.total,
                        })
                    }}
                </span>
                <button
                    v-if="props.canStep"
                    class="step"
                    type="button"
                    :aria-label="$gettext('Next image')"
                    :title="$gettext('Next image')"
                    :disabled="!props.hasNext"
                    @click="emit(STEP_REQUESTED_EVENT, { direction: 'next' })"
                >
                    <i
                        class="pi pi-angle-right"
                        aria-hidden="true"
                    />
                </button>
            </span>
            <HidePanelButton class="title-hide" />
        </div>
        <span class="details">{{ props.details }}</span>
    </div>
</template>

<style scoped>
.image-heading {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
}

.image-heading .title-row {
    display: flex;
    align-items: baseline;
    gap: 0.8rem;
}

.image-heading .title-row .title-hide {
    align-self: center;
}

.image-heading h2 {
    flex: 1;
    overflow-wrap: anywhere;
    font-size: 1.5rem;
}

.image-heading .place {
    display: inline-flex;
    flex: none;
    align-self: center;
    align-items: center;
    gap: 0.4rem;
}

.image-heading .position {
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
    white-space: nowrap;
}

.image-heading .step {
    display: flex;
    align-items: center;
    justify-content: center;
    inline-size: 2.6rem;
    block-size: 2.6rem;
    padding: 0;
    border: 0.1rem solid var(--p-content-border-color);
    border-radius: 0.4rem;
    background: var(--p-content-background);
    color: var(--p-primary-color);
    cursor: pointer;
}

.image-heading .step:hover:enabled {
    background: var(--p-content-hover-background);
}

.image-heading .step:disabled {
    color: var(--p-text-muted-color);
    cursor: default;
    opacity: 0.5;
}

.image-heading .details {
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}
</style>

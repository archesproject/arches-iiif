<script setup lang="ts">
import { inject, onMounted, onUnmounted } from "vue";
import { useGettext } from "vue3-gettext";

import HidePanelButton from "@/arches_iiif/ServicePage/components/HidePanelButton.vue";

import { SIDE_PANEL_KEY } from "@/arches_iiif/ServicePage/side-panel-context.ts";

import type { SidePanelContext } from "@/arches_iiif/ServicePage/side-panel-context.ts";

// The top of an image panel: the image's name and place, and a line about
// it such as its file and size.
const props = defineProps<{
    name: string;
    position: number;
    total: number;
    details: string;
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
            <span class="position">
                {{
                    interpolate($gettext("#%{position} of %{total}"), {
                        position: props.position,
                        total: props.total,
                    })
                }}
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
    gap: 1.2rem;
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

.image-heading .position {
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
    white-space: nowrap;
}

.image-heading .details {
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}
</style>

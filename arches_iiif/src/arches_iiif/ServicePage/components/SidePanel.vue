<script setup lang="ts">
import { provide, ref, toRef } from "vue";
import { useGettext } from "vue3-gettext";

import HidePanelButton from "@/arches_iiif/ServicePage/components/HidePanelButton.vue";

import { SIDE_PANEL_KEY } from "@/arches_iiif/ServicePage/side-panel-context.ts";

// The panel on the right of a tab. It can be hidden to a narrow rail, to
// give the images more room.
const props = withDefaults(
    defineProps<{
        // Names the panel for screen readers.
        label: string;
        // Written down the rail while the panel is hidden.
        railLabel: string;
        // Says what hiding the panel is for, and showing it again.
        hideTitle: string;
        showTitle?: string;
        // Puts a dot on the rail: the image in the panel is missing metadata.
        railMarked: boolean;
    }>(),
    { showTitle: "" },
);

const isHidden = defineModel<boolean>("hidden", { required: true });

const { $gettext } = useGettext();

// Headings inside (ImageHeading) that show the hide button themselves.
const headingCount = ref(0);

provide(SIDE_PANEL_KEY, {
    hide,
    hideTitle: toRef(props, "hideTitle"),
    headingCount,
});

function hide(): void {
    isHidden.value = true;
}
</script>

<template>
    <button
        v-if="isHidden"
        class="panel-rail"
        type="button"
        :title="props.showTitle || $gettext('Show the image panel')"
        :aria-label="props.showTitle || $gettext('Show the image panel')"
        @click="isHidden = false"
    >
        <i
            class="pi pi-angle-double-left"
            aria-hidden="true"
        />
        <span class="rail-label">{{ props.railLabel }}</span>
        <span
            v-if="props.railMarked"
            class="rail-mark"
            :title="$gettext('Missing metadata')"
        />
    </button>
    <aside
        v-else
        class="side-panel"
        :class="{ 'corner-button': headingCount === 0 }"
        :aria-label="props.label"
    >
        <HidePanelButton
            v-if="headingCount === 0"
            class="corner"
        />
        <slot />
    </aside>
</template>

<style scoped>
.side-panel {
    position: relative;
    display: flex;
    flex: 1 1 30rem;
    flex-direction: column;
    gap: 1.2rem;
    max-inline-size: 33rem;
    /* A long panel scrolls on its own, beside the image or grid, and no
       taller than the tab: otherwise its content would set the height of
       the tab's row, and the image or grid would stretch with it. */
    min-block-size: 0;
    max-block-size: 100%;
    overflow-y: auto;
    padding: 1.8rem 2rem;
    border-inline-start: 0.1rem solid var(--p-content-border-color);
    background: var(--p-content-background);
}

/* Without a heading to hold it, the hide button sits in the corner, above
   the panel's content. */
.side-panel.corner-button {
    padding-block-start: 3.8rem;
}

.side-panel .corner {
    position: absolute;
    inset-block-start: 0.8rem;
    inset-inline-end: 0.8rem;
}

.panel-rail {
    display: flex;
    flex: none;
    flex-direction: column;
    align-items: center;
    gap: 1.2rem;
    inline-size: 3.6rem;
    padding: 1.4rem 0;
    border: 0;
    border-inline-start: 0.1rem solid var(--p-content-border-color);
    background: var(--p-content-background);
    color: var(--p-text-muted-color);
    font: inherit;
    cursor: pointer;
}

.panel-rail .rail-mark {
    inline-size: 0.8rem;
    block-size: 0.8rem;
    border-radius: 50%;
    background: var(--iiif-missing-dot);
}

.panel-rail .rail-label {
    color: var(--iiif-subdued-title);
    font-size: 1.2rem;
    font-weight: 600;
    writing-mode: vertical-rl;
}
</style>

<script setup lang="ts">
import { useGettext } from "vue3-gettext";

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
        :aria-label="props.label"
    >
        <button
            class="hide-panel"
            type="button"
            :title="props.hideTitle"
            :aria-label="$gettext('Hide this panel')"
            @click="isHidden = true"
        >
            <i
                class="pi pi-angle-double-right"
                aria-hidden="true"
            />
        </button>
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
    padding: 3.8rem 2rem 1.8rem;
    border-inline-start: 0.1rem solid var(--p-content-border-color);
    background: var(--p-content-background);
}

/* In the corner, where the boards put it, above the panel's content. */
.side-panel .hide-panel {
    position: absolute;
    inset-block-start: 0.8rem;
    inset-inline-end: 0.8rem;
    display: flex;
    align-items: center;
    justify-content: center;
    inline-size: 2.6rem;
    block-size: 2.6rem;
    padding: 0;
    border: 0;
    border-radius: 0.2rem;
    background: transparent;
    color: var(--p-text-muted-color);
    cursor: pointer;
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

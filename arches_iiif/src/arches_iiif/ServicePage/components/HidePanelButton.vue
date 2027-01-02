<script setup lang="ts">
import { inject } from "vue";
import { useGettext } from "vue3-gettext";

import { SIDE_PANEL_KEY } from "@/arches_iiif/ServicePage/side-panel-context.ts";

import type { SidePanelContext } from "@/arches_iiif/ServicePage/side-panel-context.ts";

// Hides the side panel it is in, to a rail. Used only inside a SidePanel.
const panel = inject(SIDE_PANEL_KEY) as SidePanelContext;

const { $gettext } = useGettext();
</script>

<template>
    <button
        class="hide-panel"
        type="button"
        :title="panel.hideTitle.value"
        :aria-label="$gettext('Hide this panel')"
        @click="panel.hide()"
    >
        <i
            class="pi pi-angle-double-right"
            aria-hidden="true"
        />
    </button>
</template>

<style scoped>
.hide-panel {
    display: flex;
    flex: none;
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

.hide-panel:hover {
    background: var(--p-content-hover-background);
    color: var(--p-text-color);
}
</style>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import OpenSeadragon from "openseadragon";
import { useGettext } from "vue3-gettext";

import { infoUrl } from "@/arches_iiif/utils/iiif-image.ts";

import type { ViewerTool } from "@/arches_iiif/ServicePage/ViewerTab/types.ts";

const ZOOM_STEP = 1.5;
const QUARTER_TURN = 90;
const FULL_TURN = 360;
// The boards' navigator: 110px wide, at 4:3. OpenSeadragon only takes a size
// when it is given both.
const NAVIGATOR_WIDTH = "11rem";
const NAVIGATOR_HEIGHT = "8.2rem";
// OpenSeadragon's default WebGL drawer can't use tiles from another origin
// unless the image server sends CORS headers, and many don't (a partner's,
// or a local Cantaloupe whose info.json names its own address). The canvas
// drawer shows them either way.
const DRAWER = "canvas";

// One deep-zoom image, from its IIIF Image API service. OpenSeadragon draws
// the image and its navigator; the Viewer tab's own toolbar drives it, so
// OpenSeadragon's buttons are off.
const props = defineProps<{
    imageServiceUrl: string;
    // Shown in the bottom corner: the image's name.
    caption: string;
}>();

defineExpose({ applyTool });

const { $gettext } = useGettext();

const stage = ref<HTMLElement | null>(null);
const hasFailed = ref(false);

// Created when the component mounts, before anything can call on it.
let viewer: OpenSeadragon.Viewer;

watch(
    () => props.imageServiceUrl,
    (url) => {
        hasFailed.value = false;
        viewer.open({ tileSource: infoUrl(url) });
    },
);

onMounted(() => {
    viewer = OpenSeadragon({
        // The stage is in the template, so it exists once mounted.
        element: stage.value as HTMLElement,
        tileSources: infoUrl(props.imageServiceUrl),
        showNavigationControl: false,
        showNavigator: true,
        navigatorPosition: "BOTTOM_RIGHT",
        navigatorWidth: NAVIGATOR_WIDTH,
        navigatorHeight: NAVIGATOR_HEIGHT,
        navigatorAutoFade: false,
        drawer: DRAWER,
        navigatorDrawer: DRAWER,
    });
    viewer.addHandler("open", () => {
        // Each image starts upright.
        viewer.viewport.setRotation(0, true);
    });
    viewer.addHandler("open-failed", () => {
        hasFailed.value = true;
    });
});

onBeforeUnmount(() => {
    viewer.destroy();
});

// What the toolbar's buttons do.
function applyTool(tool: ViewerTool): void {
    const actions: Record<ViewerTool, () => void> = {
        "zoom-in": () => zoomBy(ZOOM_STEP),
        "zoom-out": () => zoomBy(1 / ZOOM_STEP),
        fit,
        rotate,
    };
    actions[tool]();
}

function zoomBy(factor: number): void {
    viewer.viewport.zoomBy(factor);
    viewer.viewport.applyConstraints();
}

function fit(): void {
    viewer.viewport.goHome();
}

function rotate(): void {
    const turned = viewer.viewport.getRotation() + QUARTER_TURN;
    viewer.viewport.setRotation(turned % FULL_TURN);
}
</script>

<template>
    <div class="deep-zoom">
        <div
            ref="stage"
            class="stage"
        />
        <p
            v-if="hasFailed"
            class="failed"
            role="alert"
        >
            {{
                $gettext(
                    "This image couldn't be loaded from its image server. Check that the server is running.",
                )
            }}
        </p>
        <span class="caption">{{ props.caption }}</span>
    </div>
</template>

<style scoped>
.deep-zoom {
    position: relative;
    display: flex;
    flex: 1;
    min-block-size: 0;
}

.deep-zoom .stage {
    flex: 1;
    min-inline-size: 0;
}

.deep-zoom .caption {
    position: absolute;
    inset-block-end: 1.2rem;
    inset-inline-start: 1.2rem;
    max-inline-size: 60%;
    padding: 0.2rem 0.8rem;
    overflow: hidden;
    border-radius: 0.2rem;
    background: var(--iiif-viewer-caption-background);
    color: var(--iiif-viewer-text);
    font-size: 1.2rem;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.deep-zoom .failed {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 2.4rem;
    color: var(--iiif-viewer-text);
    text-align: center;
}
</style>

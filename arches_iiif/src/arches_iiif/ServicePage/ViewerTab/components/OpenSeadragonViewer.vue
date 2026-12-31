<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import OpenSeadragon from "openseadragon";
import { useGettext } from "vue3-gettext";

import { infoUrl } from "@/arches_iiif/utils/iiif-image.ts";

import type {
    ViewerPage,
    ViewerTool,
} from "@/arches_iiif/ServicePage/ViewerTab/types.ts";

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
const PAGE_PICKED_EVENT = "page-picked" as const;
// Pages stand side by side, each one unit high, this far apart.
const PAGE_GAP = 0.02;
const RING_CLASS = "current-page";
// Room around the image at its fitted size, in screen pixels, as on the
// boards: two pages side by side would otherwise touch the edges.
const FIT_MARGIN_PX = 24;
const FIT_MARGINS = {
    top: FIT_MARGIN_PX,
    right: FIT_MARGIN_PX,
    bottom: FIT_MARGIN_PX,
    left: FIT_MARGIN_PX,
};

interface PagePickedEvent {
    index: number;
}

// Where a page sits in OpenSeadragon's world.
interface PagePlace {
    x: number;
    width: number;
}

// One deep-zoom image, or two pages side by side, from their IIIF Image API
// services. OpenSeadragon draws them and the navigator; the Viewer tab's own
// toolbar drives it, so OpenSeadragon's buttons are off. With two pages, a
// ring marks the current one, and clicking the other picks it.
const props = defineProps<{
    pages: ViewerPage[];
    // Which of the pages is the current image.
    currentIndex: number;
    // Shown in the bottom corner: the image's name, or the pages' names.
    caption: string;
    // How far in it zooms, as a multiple of full size (the site's
    // IIIF_MAX_ZOOM). Past full size it enlarges the tiles it has.
    maxZoom: number;
}>();

const emit = defineEmits<{
    (event: typeof PAGE_PICKED_EVENT, payload: PagePickedEvent): void;
}>();

defineExpose({ applyTool });

const { $gettext } = useGettext();

const stage = ref<HTMLElement | null>(null);
const hasFailed = ref(false);

// Created when the component mounts, before anything can call on it.
let viewer: OpenSeadragon.Viewer;
const ring = document.createElement("div");
ring.className = RING_CLASS;

// Each page one unit high, as wide as its proportions, left to right.
const places = computed((): PagePlace[] => {
    let x = 0;
    return props.pages.map((page) => {
        const place = { x, width: page.width / page.height };
        x += place.width + PAGE_GAP;
        return place;
    });
});

const pagesKey = computed((): string =>
    props.pages.map((page) => page.imageServiceUrl).join(" "),
);

watch(pagesKey, () => {
    hasFailed.value = false;
    viewer.open(tileSources());
});

watch(
    () => props.currentIndex,
    () => markCurrentPage(),
);

onMounted(() => {
    viewer = OpenSeadragon({
        // The stage is in the template, so it exists once mounted.
        element: stage.value as HTMLElement,
        showNavigationControl: false,
        showNavigator: true,
        navigatorPosition: "BOTTOM_RIGHT",
        navigatorWidth: NAVIGATOR_WIDTH,
        navigatorHeight: NAVIGATOR_HEIGHT,
        navigatorAutoFade: false,
        maxZoomPixelRatio: props.maxZoom,
        viewportMargins: FIT_MARGINS,
        drawer: DRAWER,
        navigatorDrawer: DRAWER,
    });
    viewer.addHandler("open", () => {
        // Each image starts upright.
        viewer.viewport.setRotation(0, true);
        markCurrentPage();
    });
    viewer.addHandler("canvas-click", pickPage);
    // Opened once the handlers are in place, with each page placed.
    viewer.open(tileSources());
    viewer.addHandler("open-failed", () => {
        hasFailed.value = true;
    });
});

onBeforeUnmount(() => {
    viewer.destroy();
});

function tileSources(): OpenSeadragon.TileSourceSpecifier[] {
    return props.pages.map((page, index) => ({
        tileSource: infoUrl(page.imageServiceUrl),
        x: places.value[index].x,
        y: 0,
        height: 1,
    }));
}

function markCurrentPage(): void {
    viewer.clearOverlays();
    if (props.pages.length > 1) {
        const place = places.value[props.currentIndex];
        viewer.addOverlay(
            ring,
            new OpenSeadragon.Rect(place.x, 0, place.width, 1),
        );
    }
}

// A click on the other page picks it, rather than zooming in.
function pickPage(event: OpenSeadragon.CanvasClickEvent): void {
    if (!event.quick || props.pages.length < 2) {
        return;
    }
    const point = viewer.viewport.pointFromPixel(event.position);
    const index = places.value.findIndex(
        (place) =>
            point.x >= place.x &&
            point.x <= place.x + place.width &&
            point.y >= 0 &&
            point.y <= 1,
    );
    if (index !== -1 && index !== props.currentIndex) {
        event.preventDefaultAction = true;
        emit(PAGE_PICKED_EVENT, { index });
    }
}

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

.deep-zoom :deep(.current-page) {
    border: 0.2rem solid var(--iiif-current-image);
    border-radius: 0.2rem;
    pointer-events: none;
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

<script setup lang="ts">
import { computed } from "vue";
import { useGettext } from "vue3-gettext";

import LaterFeature from "@/arches_iiif/components/LaterFeature.vue";

import { useLaterFeatures } from "@/arches_iiif/composables/use-later-features.ts";

import type { ViewerTool } from "@/arches_iiif/ServicePage/ViewerTab/types.ts";

const TOOL_USED_EVENT = "tool-used" as const;
const FULL_SCREEN_TOGGLED_EVENT = "full-screen-toggled" as const;
const STEPPED_EVENT = "stepped" as const;
const CONTENTS_TOGGLED_EVENT = "contents-toggled" as const;
const LAYOUT_PICKED_EVENT = "layout-picked" as const;

interface ToolUsedEvent {
    tool: ViewerTool;
}

// Which way the image arrows went.
interface SteppedEvent {
    step: 1 | -1;
}

interface LayoutPickedEvent {
    isTwoPages: boolean;
}

interface LayoutButton {
    isTwoPages: boolean;
    label: string;
}

interface ToolButton {
    tool: ViewerTool;
    label: string;
    icon: string;
}

// The bar above the image: zoom, fit, rotate and full screen, One or Two
// pages for a paged service, the Contents toggle when the service has
// sections, then the image arrows when there is more than one image.
const props = defineProps<{
    // Where the current image is, such as "Image 2 of 3"; blank for none.
    positionText: string;
    isFullScreen: boolean;
    hasContents: boolean;
    isContentsOpen: boolean;
    canShowTwoPages: boolean;
    isTwoPages: boolean;
}>();

const emit = defineEmits<{
    (event: typeof TOOL_USED_EVENT, payload: ToolUsedEvent): void;
    (event: typeof FULL_SCREEN_TOGGLED_EVENT): void;
    (event: typeof STEPPED_EVENT, payload: SteppedEvent): void;
    (event: typeof CONTENTS_TOGGLED_EVENT): void;
    (event: typeof LAYOUT_PICKED_EVENT, payload: LayoutPickedEvent): void;
}>();

const { $gettext } = useGettext();
const laterFeatures = useLaterFeatures();

const tools = computed((): ToolButton[] => [
    { tool: "zoom-in", label: $gettext("Zoom in"), icon: "pi-search-plus" },
    { tool: "zoom-out", label: $gettext("Zoom out"), icon: "pi-search-minus" },
    { tool: "fit", label: $gettext("Fit image"), icon: "pi-home" },
    { tool: "rotate", label: $gettext("Rotate right"), icon: "pi-refresh" },
]);

const layouts = computed((): LayoutButton[] => [
    { isTwoPages: false, label: $gettext("One page") },
    { isTwoPages: true, label: $gettext("Two pages") },
]);

const fullScreenLabel = computed((): string =>
    props.isFullScreen ? $gettext("Exit full screen") : $gettext("Full screen"),
);
</script>

<template>
    <div
        class="viewer-toolbar"
        role="toolbar"
        :aria-label="$gettext('Viewer controls')"
    >
        <button
            v-for="tool in tools"
            :key="tool.tool"
            class="tool"
            type="button"
            :title="tool.label"
            :aria-label="tool.label"
            @click="emit(TOOL_USED_EVENT, { tool: tool.tool })"
        >
            <i
                class="pi"
                :class="tool.icon"
                aria-hidden="true"
            />
        </button>
        <button
            class="tool"
            type="button"
            :title="fullScreenLabel"
            :aria-label="fullScreenLabel"
            :aria-pressed="props.isFullScreen"
            @click="emit(FULL_SCREEN_TOGGLED_EVENT)"
        >
            <i
                class="pi"
                :class="
                    props.isFullScreen
                        ? 'pi-window-minimize'
                        : 'pi-window-maximize'
                "
                aria-hidden="true"
            />
        </button>
        <template v-if="props.canShowTwoPages">
            <span
                class="divider"
                aria-hidden="true"
            />
            <span
                class="page-layout"
                role="group"
                :aria-label="$gettext('Page layout')"
            >
                <button
                    v-for="layout in layouts"
                    :key="layout.label"
                    type="button"
                    :aria-pressed="layout.isTwoPages === props.isTwoPages"
                    @click="
                        emit(LAYOUT_PICKED_EVENT, {
                            isTwoPages: layout.isTwoPages,
                        })
                    "
                >
                    {{ layout.label }}
                </button>
            </span>
        </template>
        <button
            v-if="props.hasContents"
            class="outlined toggle"
            type="button"
            :aria-pressed="props.isContentsOpen"
            @click="emit(CONTENTS_TOGGLED_EVENT)"
        >
            {{ $gettext("Contents") }}
        </button>
        <span
            class="divider"
            aria-hidden="true"
        />
        <LaterFeature :message="laterFeatures.viewLinks">
            <button
                class="outlined"
                type="button"
                :disabled="true"
            >
                {{ $gettext("Copy link to this view") }}
            </button>
        </LaterFeature>
        <span class="spacer" />
        <span
            v-if="props.positionText"
            class="image-arrows"
            role="group"
            :aria-label="$gettext('Images')"
        >
            <button
                class="tool"
                type="button"
                :title="$gettext('Previous image')"
                :aria-label="$gettext('Previous image')"
                @click="emit(STEPPED_EVENT, { step: -1 })"
            >
                <i
                    class="pi pi-chevron-left"
                    aria-hidden="true"
                />
            </button>
            <span>{{ props.positionText }}</span>
            <button
                class="tool"
                type="button"
                :title="$gettext('Next image')"
                :aria-label="$gettext('Next image')"
                @click="emit(STEPPED_EVENT, { step: 1 })"
            >
                <i
                    class="pi pi-chevron-right"
                    aria-hidden="true"
                />
            </button>
        </span>
    </div>
</template>

<style scoped>
.viewer-toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.4rem;
    padding: 0.6rem 1rem;
    border-block-end: 0.1rem solid var(--iiif-viewer-divider);
    color: var(--iiif-viewer-text);
    font-size: 1.2rem;
}

.viewer-toolbar .tool {
    display: flex;
    align-items: center;
    justify-content: center;
    inline-size: 3.4rem;
    block-size: 3.4rem;
    padding: 0;
    border: 0;
    border-radius: 0.2rem;
    background: transparent;
    color: inherit;
    cursor: pointer;
}

.viewer-toolbar .tool:hover {
    background: var(--iiif-viewer-control-hover);
}

.viewer-toolbar .tool .pi {
    font-size: 1.6rem;
}

.viewer-toolbar .divider {
    inline-size: 0.1rem;
    block-size: 2.2rem;
    margin-inline: 0.6rem;
    background: var(--iiif-viewer-control-border);
}

.viewer-toolbar .outlined {
    block-size: 3rem;
    padding: 0 1.2rem;
    border: 0.1rem solid var(--iiif-viewer-control-border);
    border-radius: 0.2rem;
    background: transparent;
    color: inherit;
    font: inherit;
    font-size: 1.3rem;
    font-weight: 600;
}

.viewer-toolbar .outlined:disabled {
    opacity: 0.6;
}

.viewer-toolbar .toggle {
    margin-inline-start: 0.6rem;
    cursor: pointer;
}

.viewer-toolbar .toggle[aria-pressed="true"] {
    background: var(--iiif-viewer-control-pressed);
}

.viewer-toolbar .page-layout {
    display: flex;
    overflow: hidden;
    border: 0.1rem solid var(--iiif-viewer-control-border);
    border-radius: 0.2rem;
}

.viewer-toolbar .page-layout button {
    block-size: 2.8rem;
    padding: 0 1rem;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    cursor: pointer;
}

.viewer-toolbar .page-layout button[aria-pressed="true"] {
    background: var(--iiif-viewer-control-pressed);
}

.viewer-toolbar .spacer {
    flex: 1;
}

.viewer-toolbar .image-arrows {
    display: inline-flex;
    align-items: center;
    gap: 0.2rem;
}
</style>

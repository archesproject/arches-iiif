<script setup lang="ts">
import { useGettext } from "vue3-gettext";

import { textIn } from "@/arches_iiif/utils/language-map.ts";

import type { BarSection } from "@/arches_iiif/ServicePage/ViewerTab/types.ts";
import type { ServiceImage } from "@/arches_iiif/types.ts";

const IMAGE_PICKED_EVENT = "image-picked" as const;

interface ImagePickedEvent {
    position: number;
}

// Every image of a large service as a thin tick, coloured by whether it has
// its metadata, with the top-level sections named underneath. Picking a
// tick shows that image.
const props = defineProps<{
    images: ServiceImage[];
    currentId: string;
    // Images missing metadata.
    markedIds: Set<string>;
    // Images outside the Images tab's filter.
    fadedIds: Set<string>;
    sections: BarSection[];
    // Explains the faded ticks; blank when none are.
    fadedNote: string;
}>();

const emit = defineEmits<{
    (event: typeof IMAGE_PICKED_EVENT, payload: ImagePickedEvent): void;
}>();

const { $gettext, interpolate, current } = useGettext();

function tickLabel(image: ServiceImage): string {
    return interpolate($gettext("#%{position} %{name}"), {
        position: image.position,
        name: textIn(image.label, current) || image.file_name,
    });
}
</script>

<template>
    <div
        class="overview-bar"
        role="group"
        :aria-label="$gettext('All images at a glance')"
    >
        <div class="ticks">
            <button
                v-for="image in props.images"
                :key="image.id"
                class="tick"
                :class="{
                    current: image.id === props.currentId,
                    marked: props.markedIds.has(image.id),
                    faded: props.fadedIds.has(image.id),
                }"
                type="button"
                :title="tickLabel(image)"
                :aria-label="tickLabel(image)"
                :aria-current="
                    image.id === props.currentId ? 'true' : undefined
                "
                @click="emit(IMAGE_PICKED_EVENT, { position: image.position })"
            />
        </div>
        <div
            v-if="props.sections.length > 0"
            class="sections"
        >
            <span
                v-for="section in props.sections"
                :key="section.id"
                class="section"
                :style="{ flexGrow: section.imageCount }"
            >
                {{ section.label }}
            </span>
        </div>
        <div class="legend">
            <span>
                <span class="swatch complete" />
                <span>{{ $gettext("complete") }}</span>
            </span>
            <span>
                <span class="swatch missing" />
                <span>{{ $gettext("missing metadata") }}</span>
            </span>
            <span>
                <span class="swatch current" />
                <span>{{ $gettext("current") }}</span>
            </span>
            <span v-if="props.fadedNote">{{ props.fadedNote }}</span>
        </div>
    </div>
</template>

<style scoped>
.overview-bar {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
    color: var(--iiif-viewer-text);
    font-size: 1.1rem;
}

.overview-bar .ticks {
    display: flex;
    align-items: stretch;
    gap: 0.1rem;
    block-size: 1.8rem;
}

.overview-bar .tick {
    flex: 1 1 0;
    min-inline-size: 0;
    padding: 0;
    border: 0;
    background: var(--iiif-viewer-complete-mark);
    cursor: pointer;
    transform: scaleY(0.7);
}

.overview-bar .tick.marked {
    background: var(--iiif-missing-mark);
}

.overview-bar .tick.faded {
    opacity: 0.25;
}

.overview-bar .tick.current {
    background: var(--iiif-current-image);
    opacity: 1;
    transform: none;
}

.overview-bar .sections {
    display: flex;
}

.overview-bar .section {
    flex: 1 1 0;
    min-inline-size: 0;
    padding-inline-start: 0.4rem;
    overflow: hidden;
    border-inline-start: 0.1rem solid var(--iiif-viewer-control-border);
    white-space: nowrap;
}

.overview-bar .legend {
    display: flex;
    flex-wrap: wrap;
    gap: 1.4rem;
}

.overview-bar .legend > span {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
}

.overview-bar .legend .swatch {
    inline-size: 0.8rem;
    block-size: 0.8rem;
}

.overview-bar .legend .swatch.complete {
    background: var(--iiif-viewer-complete-mark);
}

.overview-bar .legend .swatch.missing {
    background: var(--iiif-missing-mark);
}

.overview-bar .legend .swatch.current {
    background: var(--iiif-current-image);
}
</style>

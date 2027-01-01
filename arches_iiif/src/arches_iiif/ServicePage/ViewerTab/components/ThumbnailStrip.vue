<script setup lang="ts">
import { onMounted, useTemplateRef, watch } from "vue";
import { useGettext } from "vue3-gettext";

import { thumbnailUrl } from "@/arches_iiif/utils/iiif-image.ts";
import { textIn } from "@/arches_iiif/utils/language-map.ts";

import type { ServiceImage } from "@/arches_iiif/types.ts";

const IMAGE_PICKED_EVENT = "image-picked" as const;
// Twice the largest thumbnail, for sharp thumbnails on high-density screens.
const THUMBNAIL_SIZE = 128;

interface ImagePickedEvent {
    position: number;
}

// The row of thumbnails under the image. Picking one shows it.
const props = defineProps<{
    // The images in the strip, which may be a run from a longer list.
    images: ServiceImage[];
    currentId: string;
    // Images come before or after the run, so the strip shows "…".
    hasMoreBefore: boolean;
    hasMoreAfter: boolean;
    aspectRatio: string;
    // Every image of the service, sharing the row's width, with the
    // markings below and a legend that explains them.
    isWhole: boolean;
    // Images missing metadata, marked with a dot.
    markedIds: Set<string>;
    // Images outside the Images tab's filter, faded.
    fadedIds: Set<string>;
    // Images that start a section, set apart from the one before.
    sectionStartIds: Set<string>;
    // The images of the section the Contents panel points out, striped,
    // and its name for the legend; blank for none.
    sectionImageIds: Set<string>;
    sectionName: string;
    // Explains the faded images; blank when none are.
    fadedNote: string;
}>();

const emit = defineEmits<{
    (event: typeof IMAGE_PICKED_EVENT, payload: ImagePickedEvent): void;
}>();

const { $gettext, interpolate, current } = useGettext();

const row = useTemplateRef<HTMLDivElement>("row");

// After the DOM has the new current image, so its place is known.
watch(() => props.currentId, keepCurrentInView, { flush: "post" });

onMounted(keepCurrentInView);

// A whole strip scrolls once its thumbnails reach their smallest width:
// scroll the least that shows the current image.
function keepCurrentInView(): void {
    const strip = row.value as HTMLDivElement;
    const button = strip.querySelector<HTMLElement>(".strip-image.current");
    if (!button) {
        return;
    }
    const start = button.offsetLeft;
    const end = start + button.offsetWidth;
    if (start < strip.scrollLeft) {
        strip.scrollLeft = start;
    } else if (end > strip.scrollLeft + strip.clientWidth) {
        strip.scrollLeft = end - strip.clientWidth;
    }
}

function pickLabel(image: ServiceImage): string {
    return interpolate($gettext("Show #%{position} %{name}"), {
        position: image.position,
        name: textIn(image.label, current) || image.file_name,
    });
}
</script>

<template>
    <div
        class="thumbnail-strip"
        :class="{ whole: props.isWhole }"
    >
        <div
            ref="row"
            class="strip-row"
        >
            <span
                v-if="props.hasMoreBefore"
                class="more"
                aria-hidden="true"
            >
                …
            </span>
            <template
                v-for="image in props.images"
                :key="image.id"
            >
                <span
                    v-if="props.sectionStartIds.has(image.id)"
                    class="section-break"
                    aria-hidden="true"
                />
                <button
                    class="strip-image"
                    :class="{
                        current: image.id === props.currentId,
                        faded: props.fadedIds.has(image.id),
                        'in-section': props.sectionImageIds.has(image.id),
                    }"
                    type="button"
                    :style="{ aspectRatio: props.aspectRatio }"
                    :aria-label="pickLabel(image)"
                    :aria-current="
                        image.id === props.currentId ? 'true' : undefined
                    "
                    @click="
                        emit(IMAGE_PICKED_EVENT, { position: image.position })
                    "
                >
                    <img
                        :src="
                            thumbnailUrl(
                                image.image_service_url,
                                THUMBNAIL_SIZE,
                                Math.max(image.width, image.height),
                            )
                        "
                        alt=""
                        loading="lazy"
                    />
                    <span
                        v-if="props.markedIds.has(image.id)"
                        class="missing-mark"
                        :title="$gettext('Missing metadata')"
                    />
                    <span class="position">{{ image.position }}</span>
                </button>
            </template>
            <span
                v-if="props.hasMoreAfter"
                class="more"
                aria-hidden="true"
            >
                …
            </span>
        </div>
        <div
            v-if="props.isWhole"
            class="legend"
        >
            <span>
                <span class="swatch missing" />
                <span>{{ $gettext("missing metadata") }}</span>
            </span>
            <span>
                <span class="swatch current" />
                <span>{{ $gettext("current") }}</span>
            </span>
            <span v-if="props.sectionName">
                <span class="swatch section" />
                <span>
                    {{
                        interpolate($gettext("in “%{section}”"), {
                            section: props.sectionName,
                        })
                    }}
                </span>
            </span>
            <span v-if="props.fadedNote">{{ props.fadedNote }}</span>
        </div>
    </div>
</template>

<style scoped>
.thumbnail-strip {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
}

/* Positioned, so a thumbnail's offsetLeft is measured from the row. */
.thumbnail-strip .strip-row {
    position: relative;
    display: flex;
    align-items: center;
    gap: 0.6rem;
    overflow: hidden;
}

.thumbnail-strip.whole .strip-row {
    padding-block-end: 0.4rem;
    overflow-x: auto;
    scroll-behavior: smooth;
    scrollbar-width: thin;
}

.thumbnail-strip .more {
    padding: 0 0.4rem;
    color: var(--iiif-viewer-text);
    font-size: 1.2rem;
}

.thumbnail-strip .strip-image {
    position: relative;
    flex: none;
    inline-size: 5.6rem;
    padding: 0;
    overflow: hidden;
    border: 0.2rem solid transparent;
    border-radius: 0.2rem;
    background: var(--iiif-viewer-thumbnail-background);
    cursor: pointer;
}

/* Every image shares the row, between a useful and the usual thumbnail
   width. Past what fits at the smallest, the row scrolls. */
.thumbnail-strip.whole .strip-image {
    flex: 1 0 4.8rem;
    inline-size: auto;
    min-inline-size: 4.8rem;
    max-inline-size: 6.4rem;
}

.thumbnail-strip .strip-image.current {
    border-color: var(--iiif-current-image);
}

.thumbnail-strip .strip-image.faded {
    opacity: 0.3;
}

/* Over the image, so it shows at any thumbnail size. */
.thumbnail-strip .strip-image.in-section::after {
    position: absolute;
    inset-inline: 0;
    inset-block-end: 0;
    block-size: 0.4rem;
    background: var(--iiif-viewer-section-mark);
    content: "";
}

.thumbnail-strip .strip-image img {
    position: absolute;
    inset: 0;
    inline-size: 100%;
    block-size: 100%;
    object-fit: contain;
}

.thumbnail-strip .missing-mark {
    position: absolute;
    inset-block-start: 0.2rem;
    inset-inline-end: 0.2rem;
    inline-size: 0.8rem;
    block-size: 0.8rem;
    border-radius: 50%;
    background: var(--iiif-missing-mark);
    box-shadow: 0 0 0 0.1rem var(--iiif-viewer-mark-outline);
}

.thumbnail-strip .strip-image .position {
    position: absolute;
    inset-block-end: 0.1rem;
    inset-inline-end: 0.2rem;
    padding: 0 0.2rem;
    border-radius: 0.2rem;
    background: var(--iiif-overlay-light-background);
    color: var(--p-text-color);
    font-size: 0.9rem;
    font-weight: 600;
    line-height: 1.4;
}

/* An empty item: with the row's gap on both sides, it doubles the space. */
.thumbnail-strip .section-break {
    flex: none;
}

.thumbnail-strip .legend {
    display: flex;
    flex-wrap: wrap;
    gap: 1.4rem;
    color: var(--iiif-viewer-text);
    font-size: 1.1rem;
}

.thumbnail-strip .legend > span {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
}

.thumbnail-strip .legend .swatch {
    inline-size: 0.8rem;
    block-size: 0.8rem;
}

.thumbnail-strip .legend .swatch.missing {
    border-radius: 50%;
    background: var(--iiif-missing-mark);
}

.thumbnail-strip .legend .swatch.section {
    block-size: 0.4rem;
    background: var(--iiif-viewer-section-mark);
}

.thumbnail-strip .legend .swatch.current {
    border: 0.2rem solid var(--iiif-current-image);
}
</style>

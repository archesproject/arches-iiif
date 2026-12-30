<script setup lang="ts">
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
}>();

const emit = defineEmits<{
    (event: typeof IMAGE_PICKED_EVENT, payload: ImagePickedEvent): void;
}>();

const { $gettext, interpolate, current } = useGettext();

function pickLabel(image: ServiceImage): string {
    return interpolate($gettext("Show #%{position} %{name}"), {
        position: image.position,
        name: textIn(image.label, current) || image.file_name,
    });
}
</script>

<template>
    <div class="thumbnail-strip">
        <span
            v-if="props.hasMoreBefore"
            class="more"
            aria-hidden="true"
        >
            …
        </span>
        <button
            v-for="image in props.images"
            :key="image.id"
            class="strip-image"
            :class="{ current: image.id === props.currentId }"
            type="button"
            :style="{ aspectRatio: props.aspectRatio }"
            :aria-label="pickLabel(image)"
            :aria-current="image.id === props.currentId ? 'true' : undefined"
            @click="emit(IMAGE_PICKED_EVENT, { position: image.position })"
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
            <span class="position">{{ image.position }}</span>
        </button>
        <span
            v-if="props.hasMoreAfter"
            class="more"
            aria-hidden="true"
        >
            …
        </span>
    </div>
</template>

<style scoped>
.thumbnail-strip {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    padding: 0.8rem 1rem;
    overflow: hidden;
    border-block-start: 0.1rem solid var(--iiif-viewer-divider);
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

.thumbnail-strip .strip-image.current {
    border-color: var(--iiif-current-image);
}

.thumbnail-strip .strip-image img {
    position: absolute;
    inset: 0;
    inline-size: 100%;
    block-size: 100%;
    object-fit: contain;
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
</style>

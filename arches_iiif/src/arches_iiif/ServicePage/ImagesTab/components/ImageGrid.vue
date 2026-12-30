<script setup lang="ts">
import { ref } from "vue";
import { useGettext } from "vue3-gettext";

import LaterFeature from "@/arches_iiif/components/LaterFeature.vue";
import ImageCard from "@/arches_iiif/ServicePage/ImagesTab/components/ImageCard.vue";

import { useLaterFeatures } from "@/arches_iiif/composables/use-later-features.ts";
import { thumbnailUrl } from "@/arches_iiif/utils/iiif-image.ts";
import { textIn } from "@/arches_iiif/utils/language-map.ts";

import type { MetadataField } from "@/arches_iiif/ServicePage/ImagesTab/types.ts";
import type { ServiceImage } from "@/arches_iiif/types.ts";

const SELECTION_TOGGLED_EVENT = "selection-toggled" as const;
const IMAGE_OPENED_EVENT = "image-opened" as const;
const IMAGE_DROPPED_EVENT = "image-dropped" as const;

interface ImageEvent {
    imageId: string;
}

interface ImageDroppedEvent {
    draggedId: string;
    targetId: string;
}

const props = defineProps<{
    images: ServiceImage[];
    fields: MetadataField[];
    selectedIds: Set<string>;
    cardMinWidth: string;
    aspectRatio: string;
    thumbnailSize: number;
    canDrag: boolean;
    showAddTile: boolean;
}>();

const emit = defineEmits<{
    (event: typeof SELECTION_TOGGLED_EVENT, payload: ImageEvent): void;
    (event: typeof IMAGE_OPENED_EVENT, payload: ImageEvent): void;
    (event: typeof IMAGE_DROPPED_EVENT, payload: ImageDroppedEvent): void;
}>();

const { $gettext, current } = useGettext();
const laterFeatures = useLaterFeatures();

const draggedId = ref<string | null>(null);
const dropTargetId = ref<string | null>(null);

function imageName(image: ServiceImage): string {
    return (
        textIn(image.label, current) ||
        image.file_name ||
        $gettext("Untitled image")
    );
}

function missingBadges(image: ServiceImage): string[] {
    return props.fields
        .filter((field) => field.isMissing(image))
        .map((field) => field.missingBadge);
}

function startDrag(event: DragEvent, imageId: string): void {
    draggedId.value = imageId;
    if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", imageId);
    }
}

function dragOver(event: DragEvent, imageId: string): void {
    if (draggedId.value === null) {
        return;
    }
    event.preventDefault();
    dropTargetId.value = imageId === draggedId.value ? null : imageId;
}

function drop(event: DragEvent, targetId: string): void {
    event.preventDefault();
    const dragged = draggedId.value;
    endDrag();
    if (dragged !== null && dragged !== targetId) {
        emit(IMAGE_DROPPED_EVENT, { draggedId: dragged, targetId });
    }
}

function endDrag(): void {
    draggedId.value = null;
    dropTargetId.value = null;
}
</script>

<template>
    <ul
        class="image-grid"
        :style="{
            gridTemplateColumns: `repeat(auto-fill, minmax(${props.cardMinWidth}, 1fr))`,
        }"
    >
        <li
            v-for="image in props.images"
            :key="image.id"
            :class="{
                dragging: draggedId === image.id,
                'drop-target': dropTargetId === image.id,
            }"
            :draggable="props.canDrag"
            @dragstart="startDrag($event, image.id)"
            @dragover="dragOver($event, image.id)"
            @drop="drop($event, image.id)"
            @dragend="endDrag"
        >
            <ImageCard
                :name="imageName(image)"
                :name-is-fallback="!textIn(image.label, current)"
                :position="image.position"
                :thumbnail-url="
                    thumbnailUrl(image.image_service_url, props.thumbnailSize)
                "
                :aspect-ratio="props.aspectRatio"
                :missing-badges="missingBadges(image)"
                :selected="props.selectedIds.has(image.id)"
                :show-drag-handle="props.canDrag"
                @selection-toggled="
                    emit(SELECTION_TOGGLED_EVENT, { imageId: image.id })
                "
                @opened="emit(IMAGE_OPENED_EVENT, { imageId: image.id })"
            />
        </li>
        <li
            v-if="props.showAddTile"
            class="add-tile"
        >
            <LaterFeature :message="laterFeatures.upload">
                <span
                    class="add-text"
                    aria-disabled="true"
                >
                    <span class="add-title">
                        <i
                            class="pi pi-plus"
                            aria-hidden="true"
                        />
                        <span>{{ $gettext("Add images") }}</span>
                    </span>
                    <span>{{ $gettext("drop files here") }}</span>
                </span>
            </LaterFeature>
        </li>
    </ul>
</template>

<style scoped>
.image-grid {
    display: grid;
    gap: 1.2rem;
    padding: 0;
    margin: 0;
    list-style: none;
}

.image-grid li.dragging {
    opacity: 0.4;
}

.image-grid li.drop-target {
    border-radius: 0.4rem;
    outline: 0.2rem dashed var(--p-primary-color);
    outline-offset: 0.2rem;
}

.image-grid .add-tile {
    display: flex;
    align-items: center;
    justify-content: center;
    min-block-size: 14rem;
    border: 0.2rem dashed var(--p-form-field-border-color);
    border-radius: 0.4rem;
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}

.image-grid .add-tile .add-text {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.6rem;
}

.image-grid .add-tile .add-title {
    display: flex;
    align-items: center;
    gap: 0.4rem;
}
</style>

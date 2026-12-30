<script setup lang="ts">
import { ref } from "vue";
import { useGettext } from "vue3-gettext";

import ImageCard from "@/arches_iiif/ServicePage/ImagesTab/components/ImageCard.vue";

import {
    droppedFiles,
    isFileDrag,
} from "@/arches_iiif/ServicePage/ImagesTab/image-uploads.ts";
import { thumbnailUrl } from "@/arches_iiif/utils/iiif-image.ts";
import { textIn } from "@/arches_iiif/utils/language-map.ts";

import type { MetadataField } from "@/arches_iiif/ServicePage/ImagesTab/types.ts";
import type { ServiceImage } from "@/arches_iiif/types.ts";

const SELECTION_TOGGLED_EVENT = "selection-toggled" as const;
const IMAGE_OPENED_EVENT = "image-opened" as const;
const IMAGE_VIEWED_EVENT = "image-viewed" as const;
const IMAGE_DROPPED_EVENT = "image-dropped" as const;
const ADD_REQUESTED_EVENT = "add-requested" as const;

interface ImageEvent {
    imageId: string;
}

// Files dropped on the add tile; none when it was clicked.
interface AddRequestedEvent {
    files: File[];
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
    (event: typeof IMAGE_VIEWED_EVENT, payload: ImageEvent): void;
    (event: typeof IMAGE_DROPPED_EVENT, payload: ImageDroppedEvent): void;
    (event: typeof ADD_REQUESTED_EVENT, payload: AddRequestedEvent): void;
}>();

const { $gettext, current } = useGettext();

const draggedId = ref<string | null>(null);
const dropTargetId = ref<string | null>(null);
const isAddTarget = ref(false);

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

function dragOverAdd(event: DragEvent): void {
    if (isFileDrag(event)) {
        event.preventDefault();
        isAddTarget.value = true;
    }
}

function dropOnAdd(event: DragEvent): void {
    isAddTarget.value = false;
    const files = droppedFiles(event);
    if (files.length > 0) {
        event.preventDefault();
        emit(ADD_REQUESTED_EVENT, { files });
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
                    thumbnailUrl(
                        image.image_service_url,
                        props.thumbnailSize,
                        Math.max(image.width, image.height),
                    )
                "
                :aspect-ratio="props.aspectRatio"
                :missing-badges="missingBadges(image)"
                :selected="props.selectedIds.has(image.id)"
                :show-drag-handle="props.canDrag"
                @selection-toggled="
                    emit(SELECTION_TOGGLED_EVENT, { imageId: image.id })
                "
                @opened="emit(IMAGE_OPENED_EVENT, { imageId: image.id })"
                @viewed="emit(IMAGE_VIEWED_EVENT, { imageId: image.id })"
            />
        </li>
        <li
            v-if="props.showAddTile"
            class="add-tile"
            :class="{ 'drop-target': isAddTarget }"
            @dragover="dragOverAdd"
            @dragleave="isAddTarget = false"
            @drop="dropOnAdd"
        >
            <button
                class="add-text"
                type="button"
                @click="emit(ADD_REQUESTED_EVENT, { files: [] })"
            >
                <span class="add-title">
                    <i
                        class="pi pi-plus"
                        aria-hidden="true"
                    />
                    <span>{{ $gettext("Add images") }}</span>
                </span>
                <span>{{ $gettext("drop files here") }}</span>
            </button>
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
    justify-content: center;
    gap: 0.6rem;
    inline-size: 100%;
    block-size: 100%;
    min-block-size: 14rem;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    cursor: pointer;
}

.image-grid .add-tile .add-text:hover {
    color: var(--p-primary-color);
}

.image-grid .add-tile .add-title {
    display: flex;
    align-items: center;
    gap: 0.4rem;
}
</style>

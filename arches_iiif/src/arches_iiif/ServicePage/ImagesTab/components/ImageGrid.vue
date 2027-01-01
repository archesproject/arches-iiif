<script setup lang="ts">
import {
    computed,
    onBeforeUnmount,
    onMounted,
    ref,
    useTemplateRef,
    watch,
} from "vue";
import { useGettext } from "vue3-gettext";

import ImageCard from "@/arches_iiif/ServicePage/ImagesTab/components/ImageCard.vue";

import {
    droppedFiles,
    isFileDrag,
} from "@/arches_iiif/ServicePage/ImagesTab/image-uploads.ts";
import { thumbnailUrl } from "@/arches_iiif/utils/iiif-image.ts";
import { textIn } from "@/arches_iiif/utils/language-map.ts";

import type { MetadataField } from "@/arches_iiif/ServicePage/types.ts";
import type { ServiceImage } from "@/arches_iiif/types.ts";

const SELECTION_TOGGLED_EVENT = "selection-toggled" as const;
const IMAGE_OPENED_EVENT = "image-opened" as const;
const IMAGE_VIEWED_EVENT = "image-viewed" as const;
const IMAGE_DROPPED_EVENT = "image-dropped" as const;
const ADD_REQUESTED_EVENT = "add-requested" as const;
const MORE_REQUESTED_EVENT = "more-requested" as const;
// More cards are drawn when the end of the grid comes within this much of
// the bottom of its box, so scrolling rarely has to wait for them.
const LOAD_AHEAD = "0px 0px 50% 0px";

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
    // How many of the images aren't drawn yet: the grid shows a "Show more"
    // button at its end, which it also presses when scrolled to it.
    remainingCount: number;
}>();

const emit = defineEmits<{
    (event: typeof SELECTION_TOGGLED_EVENT, payload: ImageEvent): void;
    (event: typeof IMAGE_OPENED_EVENT, payload: ImageEvent): void;
    (event: typeof IMAGE_VIEWED_EVENT, payload: ImageEvent): void;
    (event: typeof IMAGE_DROPPED_EVENT, payload: ImageDroppedEvent): void;
    (event: typeof ADD_REQUESTED_EVENT, payload: AddRequestedEvent): void;
    (event: typeof MORE_REQUESTED_EVENT): void;
}>();

defineExpose({ scrollToTop, scrollToImage });

const { $gettext, $ngettext, interpolate, current } = useGettext();

const draggedId = ref<string | null>(null);
const dropTargetId = ref<string | null>(null);
const isAddTarget = ref(false);
const grid = useTemplateRef<HTMLUListElement>("grid");
const loadMore = useTemplateRef<HTMLLIElement>("loadMore");
// Created when the grid mounts, before anything can call on it.
let observer: IntersectionObserver;

const moreLabel = computed((): string =>
    interpolate(
        $ngettext(
            "Show %{count} more image",
            "Show %{count} more images",
            props.remainingCount,
        ),
        { count: props.remainingCount },
    ),
);

// Watching again after each batch: if the end is still in view (a tall
// screen), the observer reports it at once and the next batch follows.
watch(
    () => [props.images.length, loadMore.value] as const,
    () => watchEnd(),
    { flush: "post" },
);

onMounted(() => {
    observer = new IntersectionObserver(
        (entries) => {
            if (entries.some((entry) => entry.isIntersecting)) {
                emit(MORE_REQUESTED_EVENT);
            }
        },
        { root: grid.value as HTMLUListElement, rootMargin: LOAD_AHEAD },
    );
    watchEnd();
});

onBeforeUnmount(() => {
    observer.disconnect();
});

function watchEnd(): void {
    observer.disconnect();
    if (loadMore.value) {
        observer.observe(loadMore.value);
    }
}

function scrollToTop(): void {
    // The grid is in the template, so it exists once mounted.
    (grid.value as HTMLUListElement).scrollTop = 0;
}

// Brings an image's card into view, as the edit panel steps to it.
function scrollToImage(imageId: string): void {
    const cards = (grid.value as HTMLUListElement).children;
    Array.from(cards)
        .find((card) => (card as HTMLElement).dataset.imageId === imageId)
        ?.scrollIntoView({ block: "nearest" });
}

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
        ref="grid"
        class="image-grid"
        :style="{
            gridTemplateColumns: `repeat(auto-fill, minmax(${props.cardMinWidth}, 1fr))`,
        }"
    >
        <li
            v-for="image in props.images"
            :key="image.id"
            :data-image-id="image.id"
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
        <li
            v-if="props.remainingCount > 0"
            ref="loadMore"
            class="load-more"
        >
            <button
                type="button"
                @click="emit(MORE_REQUESTED_EVENT)"
            >
                {{ moreLabel }}
            </button>
        </li>
    </ul>
</template>

<style scoped>
/* The grid scrolls in its own box, which fills the rest of the tab's main
   column; on a short screen the box keeps a usable height and the tab
   scrolls. The padding leaves room for the selection and drop outlines. */
.image-grid {
    display: grid;
    flex: 1 1 0;
    align-content: start;
    gap: 1.2rem;
    min-block-size: 24rem;
    padding: 0.4rem;
    margin: 0;
    overflow-y: auto;
    list-style: none;
}

/* A whole row, under the last card. */
.image-grid .load-more {
    display: flex;
    grid-column: 1 / -1;
    justify-content: center;
    padding-block: 0.8rem;
}

.image-grid .load-more button {
    padding: 0.6rem 1.4rem;
    border: 0.1rem solid var(--p-content-border-color);
    border-radius: 0.4rem;
    background: var(--p-content-background);
    color: var(--p-text-color);
    font: inherit;
    font-size: 1.2rem;
    cursor: pointer;
}

.image-grid .load-more button:hover {
    border-color: var(--p-primary-color);
    color: var(--p-primary-color);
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

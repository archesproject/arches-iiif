<script setup lang="ts">
import { ref } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";

import {
    droppedFiles,
    isFileDrag,
} from "@/arches_iiif/ServicePage/ImagesTab/image-uploads.ts";

const ADD_REQUESTED_EVENT = "add-requested" as const;
const IMAGE_VIEWED_EVENT = "image-viewed" as const;

// Files dropped on the add area; none when Browse files was clicked.
interface AddRequestedEvent {
    files: File[];
}

// The Images tab of a service with one image (or none): the image, and a
// place to add more. There is nothing to search, select or reorder.
const props = defineProps<{
    // Null when the service has no images yet.
    name: string | null;
    details: string;
    thumbnailUrl: string | null;
    // False for a partner's service, which can't take more images.
    canAdd: boolean;
}>();

const emit = defineEmits<{
    (event: typeof ADD_REQUESTED_EVENT, payload: AddRequestedEvent): void;
    (event: typeof IMAGE_VIEWED_EVENT): void;
}>();

const { $gettext } = useGettext();

const isDropTarget = ref(false);

function dragOver(event: DragEvent): void {
    if (isFileDrag(event)) {
        event.preventDefault();
        isDropTarget.value = true;
    }
}

function drop(event: DragEvent): void {
    isDropTarget.value = false;
    const files = droppedFiles(event);
    if (files.length > 0) {
        event.preventDefault();
        emit(ADD_REQUESTED_EVENT, { files });
    }
}
</script>

<template>
    <div class="single-image">
        <button
            v-if="props.name !== null"
            class="card"
            type="button"
            :title="$gettext('Open it in the Viewer')"
            @click="emit(IMAGE_VIEWED_EVENT)"
        >
            <span class="picture">
                <img
                    v-if="props.thumbnailUrl"
                    :src="props.thumbnailUrl"
                    alt=""
                />
            </span>
            <span class="caption">
                <strong>{{ props.name }}</strong>
                <span class="details">{{ props.details }}</span>
            </span>
        </button>
        <div
            v-if="props.canAdd"
            class="add-area"
            :class="{ 'drop-target': isDropTarget }"
            @dragover="dragOver"
            @dragleave="isDropTarget = false"
            @drop="drop"
        >
            <strong>
                {{
                    props.name === null
                        ? $gettext("Add images")
                        : $gettext("Add more images")
                }}
            </strong>
            <span class="hint">
                {{
                    $gettext(
                        "Drop files here or browse. With two or more images you can reorder them.",
                    )
                }}
            </span>
            <Button
                size="small"
                variant="outlined"
                :label="$gettext('Browse files')"
                @click="emit(ADD_REQUESTED_EVENT, { files: [] })"
            />
        </div>
    </div>
</template>

<style scoped>
.single-image {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: 2rem;
}

.single-image .card {
    display: flex;
    flex-direction: column;
    inline-size: 30rem;
    padding: 0;
    overflow: hidden;
    border: 0.1rem solid var(--iiif-card-border);
    border-radius: 0.4rem;
    background: var(--p-content-background);
    color: var(--p-text-color);
    font: inherit;
    text-align: start;
    cursor: pointer;
}

.single-image .picture {
    position: relative;
    display: block;
    aspect-ratio: 4 / 3;
    background: var(--p-content-hover-background);
}

.single-image .picture img {
    position: absolute;
    inset: 0;
    inline-size: 100%;
    block-size: 100%;
    object-fit: contain;
}

.single-image .caption {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
    padding: 1rem 1.2rem;
}

.single-image .details,
.single-image .hint {
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}

.single-image .add-area {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.8rem;
    inline-size: 30rem;
    aspect-ratio: 4 / 3;
    padding: 1.6rem;
    border: 0.2rem dashed var(--p-form-field-border-color);
    border-radius: 0.4rem;
    text-align: center;
}

.single-image .add-area.drop-target {
    border-color: var(--p-primary-color);
    background: var(--p-highlight-background);
}

.single-image .add-area .p-button {
    min-block-size: 3rem;
}
</style>

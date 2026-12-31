<script setup lang="ts">
import { useGettext } from "vue3-gettext";

const SELECTION_TOGGLED_EVENT = "selection-toggled" as const;
const OPENED_EVENT = "opened" as const;
const VIEWED_EVENT = "viewed" as const;

const props = defineProps<{
    name: string;
    // True when the name is a stand-in (the file name) for a missing label.
    nameIsFallback: boolean;
    position: number;
    thumbnailUrl: string;
    aspectRatio: string;
    missingBadges: string[];
    selected: boolean;
    showDragHandle: boolean;
}>();

const emit = defineEmits<{
    (event: typeof SELECTION_TOGGLED_EVENT): void;
    (event: typeof OPENED_EVENT): void;
    (event: typeof VIEWED_EVENT): void;
}>();

const { $gettext, interpolate } = useGettext();
</script>

<template>
    <div
        class="image-card"
        :class="{ selected: props.selected }"
    >
        <input
            class="select"
            type="checkbox"
            :checked="props.selected"
            :aria-label="
                interpolate($gettext('Select %{name}'), { name: props.name })
            "
            @change="emit(SELECTION_TOGGLED_EVENT)"
        />
        <span
            v-if="props.showDragHandle"
            class="drag-handle"
            :title="$gettext('Drag to reorder')"
            aria-hidden="true"
        >
            <i class="pi pi-bars" />
        </span>
        <button
            class="open-image"
            type="button"
            :title="$gettext('Double-click to open it in the Viewer')"
            @click="emit(OPENED_EVENT)"
            @dblclick="emit(VIEWED_EVENT)"
        >
            <span
                class="picture"
                :style="{ aspectRatio: props.aspectRatio }"
            >
                <img
                    :src="props.thumbnailUrl"
                    alt=""
                    loading="lazy"
                    draggable="false"
                />
                <span class="position">{{ props.position }}</span>
            </span>
            <span class="text">
                <span
                    class="name"
                    :class="{ fallback: props.nameIsFallback }"
                >
                    {{ props.name }}
                </span>
                <span class="missing-badges">
                    <span
                        v-for="badge in props.missingBadges"
                        :key="badge"
                        class="missing-badge"
                    >
                        {{ badge }}
                    </span>
                </span>
            </span>
        </button>
    </div>
</template>

<style scoped>
.image-card {
    position: relative;
    overflow: hidden;
    border: 0.2rem solid var(--iiif-card-border);
    border-radius: 0.4rem;
    background: var(--p-content-background);
    transition: border-color 0.15s;
}

.image-card:hover,
.image-card:focus-within {
    border-color: var(--p-primary-color);
}

.image-card.selected {
    outline: 0.2rem solid var(--p-primary-color);
    outline-offset: -0.1rem;
}

.image-card .select {
    position: absolute;
    inset-block-start: 0.6rem;
    inset-inline-start: 0.6rem;
    z-index: 1;
    inline-size: 1.6rem;
    block-size: 1.6rem;
    margin: 0;
}

.image-card .drag-handle {
    position: absolute;
    inset-block-start: 0.6rem;
    inset-inline-end: 3.4rem;
    z-index: 1;
    display: flex;
    padding: 0.1rem 0.3rem;
    border-radius: 0.2rem;
    background: var(--iiif-overlay-light-background);
    color: var(--p-text-muted-color);
    font-size: 1rem;
    cursor: grab;
}

.image-card .open-image {
    display: flex;
    flex-direction: column;
    inline-size: 100%;
    padding: 0;
    border: 0;
    background: none;
    color: var(--p-text-color);
    font: inherit;
    text-align: start;
    cursor: pointer;
}

.image-card .picture {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--p-content-hover-background);
}

.image-card .picture img {
    position: absolute;
    inset: 0;
    inline-size: 100%;
    block-size: 100%;
    object-fit: contain;
}

.image-card .position {
    position: absolute;
    inset-block-start: 0.6rem;
    inset-inline-end: 0.6rem;
    padding: 0.1rem 0.5rem;
    border-radius: 0.2rem;
    background: var(--iiif-overlay-badge-background);
    color: var(--iiif-overlay-badge-color);
    font-size: 1.1rem;
    font-weight: 600;
}

.image-card .text {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
    min-inline-size: 0;
    padding: 0.6rem 0.8rem 0.8rem;
}

.image-card .name {
    overflow: hidden;
    font-size: 1.2rem;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.image-card .name.fallback {
    color: var(--p-text-muted-color);
    font-style: italic;
}

.image-card .missing-badges {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    min-block-size: 1.6rem;
}

.image-card .missing-badge {
    padding: 0.1rem 0.5rem;
    border-radius: 10rem;
    background: var(--iiif-tag-warn-background);
    color: var(--iiif-tag-warn-color);
    font-size: 1rem;
    font-weight: 600;
}
</style>

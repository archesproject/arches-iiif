<script setup lang="ts">
import { useGettext } from "vue3-gettext";

const PICKED_EVENT = "picked" as const;

// A run of images between the sections, in its place in the outline. It
// isn't a problem, so it reads as a quiet note, not a warning.
const props = defineProps<{
    rangeText: string;
    isSelected: boolean;
}>();

const emit = defineEmits<{
    (event: typeof PICKED_EVENT): void;
}>();

const { $gettext } = useGettext();
</script>

<template>
    <button
        class="gap-row"
        type="button"
        :class="{ 'is-selected': props.isSelected }"
        :aria-current="props.isSelected ? 'true' : undefined"
        @click="emit(PICKED_EVENT)"
    >
        <span class="name">{{ $gettext("Not in a section") }}</span>
        <span class="range">{{ props.rangeText }}</span>
    </button>
</template>

<style scoped>
/* Lines up with a section's name, past the twisty's space. */
.gap-row {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.2rem 0.8rem;
    inline-size: 100%;
    padding: 0.6rem 0.8rem 0.6rem 3.6rem;
    border: 0.1rem dashed var(--p-content-border-color);
    border-radius: 0.4rem;
    background: none;
    color: var(--p-text-muted-color);
    font: inherit;
    font-size: 1.2rem;
    text-align: start;
    cursor: pointer;
}

.gap-row:hover {
    background: var(--p-content-hover-background);
}

.gap-row.is-selected {
    border-color: var(--p-primary-color);
    background: var(--p-highlight-background);
    color: var(--p-text-color);
}

.gap-row .name {
    font-style: italic;
}
</style>

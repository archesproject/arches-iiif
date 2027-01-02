<script setup lang="ts">
import Button from "openvue/button";

const CLICKED_EVENT = "clicked" as const;

// A round trash button that turns red on hover, for deleting something
// (a service, an Other field).
const props = withDefaults(
    defineProps<{
        // Names what it deletes, for screen readers.
        label: string;
        tooltip: string;
        disabled?: boolean;
    }>(),
    { disabled: false },
);

const emit = defineEmits<{
    (event: typeof CLICKED_EVENT): void;
}>();
</script>

<template>
    <!-- A disabled button gets no hover, so the tooltip is on its wrapper. -->
    <span
        v-tooltip.top="props.tooltip"
        class="trash-button"
    >
        <Button
            icon="pi pi-trash"
            severity="danger"
            variant="text"
            size="small"
            :aria-label="props.label"
            :disabled="props.disabled"
            @click="emit(CLICKED_EVENT)"
        />
    </span>
</template>

<style scoped>
.trash-button {
    display: inline-flex;
    flex: none;
}

.trash-button :deep(.p-button) {
    inline-size: 2.8rem;
    block-size: 2.8rem;
    min-block-size: 2.8rem;
    padding: 0;
    border: 0.1rem solid transparent;
    border-radius: 50%;
}

.trash-button :deep(.p-button:not(:disabled):hover) {
    border-color: var(--iiif-danger-color);
    background: var(--iiif-tag-danger-background);
}

.trash-button :deep(.p-button-icon) {
    font-size: 1.3rem;
}
</style>

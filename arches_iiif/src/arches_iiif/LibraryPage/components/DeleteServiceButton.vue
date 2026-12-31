<script setup lang="ts">
import { computed } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";

const DELETE_REQUESTED_EVENT = "delete-requested" as const;

// Asks to delete a service. A service whose images have annotations in
// Arches can't be deleted, so the button is off and says why.
const props = defineProps<{
    title: string;
    annotatedImageCount: number;
}>();

const emit = defineEmits<{
    (event: typeof DELETE_REQUESTED_EVENT): void;
}>();

const { $gettext, interpolate } = useGettext();

const isBlocked = computed((): boolean => props.annotatedImageCount > 0);

const buttonLabel = computed((): string =>
    interpolate($gettext("Delete “%{title}”"), { title: props.title }),
);

// A disabled button gets no hover, so the tooltip is on its wrapper.
const tooltip = computed((): string =>
    isBlocked.value
        ? $gettext(
              "Arches can't delete it while annotations point at its images.",
          )
        : $gettext("Delete this service"),
);
</script>

<template>
    <span
        v-tooltip.top="tooltip"
        class="delete-service-button"
    >
        <Button
            icon="pi pi-trash"
            severity="danger"
            variant="text"
            size="small"
            :aria-label="buttonLabel"
            :disabled="isBlocked"
            @click="emit(DELETE_REQUESTED_EVENT)"
        />
    </span>
</template>

<style scoped>
.delete-service-button {
    display: inline-flex;
    flex: none;
}

.delete-service-button :deep(.p-button) {
    inline-size: 2.8rem;
    block-size: 2.8rem;
    padding: 0;
    border: 0.1rem solid transparent;
    border-radius: 50%;
}

.delete-service-button :deep(.p-button:not(:disabled):hover) {
    border-color: var(--iiif-danger-color);
    background: var(--iiif-tag-danger-background);
}

.delete-service-button :deep(.p-button-icon) {
    font-size: 1.3rem;
}
</style>

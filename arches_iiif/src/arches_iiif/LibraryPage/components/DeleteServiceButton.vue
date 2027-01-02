<script setup lang="ts">
import { computed } from "vue";
import { useGettext } from "vue3-gettext";

import TrashButton from "@/arches_iiif/components/TrashButton.vue";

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

const tooltip = computed((): string =>
    isBlocked.value
        ? $gettext(
              "Arches can't delete it while annotations point at its images.",
          )
        : $gettext("Delete this service"),
);
</script>

<template>
    <TrashButton
        class="delete-service-button"
        :label="buttonLabel"
        :tooltip="tooltip"
        :disabled="isBlocked"
        @clicked="emit(DELETE_REQUESTED_EVENT)"
    />
</template>

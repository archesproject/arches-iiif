<script setup lang="ts">
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";

const SAVE_REQUESTED_EVENT = "save-requested" as const;
const CANCEL_REQUESTED_EVENT = "cancel-requested" as const;

// Save and Cancel in a Details card's header: each card saves, or puts
// back, only its own fields.
const props = defineProps<{
    // The card has changes not saved yet.
    hasChanges: boolean;
    // Its changes can be saved: nothing is missing.
    canSave: boolean;
    // This card is saving.
    isSaving: boolean;
    // A card is saving: nothing else starts meanwhile.
    isBusy: boolean;
}>();

const emit = defineEmits<{
    (event: typeof SAVE_REQUESTED_EVENT): void;
    (event: typeof CANCEL_REQUESTED_EVENT): void;
}>();

const { $gettext } = useGettext();
</script>

<template>
    <div
        class="card-actions"
        role="group"
        :aria-label="$gettext('Changes')"
    >
        <Button
            class="save"
            size="small"
            :label="$gettext('Save')"
            :loading="props.isSaving"
            :disabled="!props.canSave || props.isBusy"
            @click="emit(SAVE_REQUESTED_EVENT)"
        />
        <Button
            class="cancel"
            size="small"
            severity="secondary"
            variant="outlined"
            :label="$gettext('Cancel')"
            :disabled="!props.hasChanges || props.isBusy"
            @click="emit(CANCEL_REQUESTED_EVENT)"
        />
    </div>
</template>

<style scoped>
.card-actions {
    display: flex;
    align-items: center;
    gap: 0.6rem;
}
</style>

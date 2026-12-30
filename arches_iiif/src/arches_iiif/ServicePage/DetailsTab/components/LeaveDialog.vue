<script setup lang="ts">
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import Dialog from "openvue/dialog";

const LEFT_EVENT = "left" as const;
const STAYED_EVENT = "stayed" as const;
const SAVE_REQUESTED_EVENT = "save-requested" as const;

// Asks before leaving the Details tab with changes not saved.
const props = defineProps<{
    serviceTitle: string;
    // Where the user was going, such as "the Images tab".
    destination: string;
    isSaving: boolean;
}>();

const emit = defineEmits<{
    (event: typeof LEFT_EVENT): void;
    (event: typeof STAYED_EVENT): void;
    (event: typeof SAVE_REQUESTED_EVENT): void;
}>();

const visible = defineModel<boolean>("visible", { required: true });

const { $gettext, interpolate } = useGettext();

// The dialog's own close (× or Escape) keeps the page.
function close(): void {
    emit(STAYED_EVENT);
}
</script>

<template>
    <Dialog
        v-model:visible="visible"
        class="leave-dialog"
        role="alertdialog"
        :modal="true"
        :header="$gettext('Leave without saving?')"
        @update:visible="close"
    >
        <div class="leave-form">
            <p>
                {{
                    interpolate(
                        $gettext(
                            "You have unsaved changes to the details of “%{service}”. If you go to %{destination} now, they will be lost.",
                        ),
                        {
                            service: props.serviceTitle,
                            destination: props.destination,
                        },
                    )
                }}
            </p>
            <p class="muted">
                {{
                    $gettext(
                        "Closing the browser tab or leaving Arches asks too.",
                    )
                }}
            </p>
            <div class="actions">
                <Button
                    class="leave"
                    variant="outlined"
                    severity="danger"
                    :label="$gettext('Leave without saving')"
                    :disabled="props.isSaving"
                    @click="emit(LEFT_EVENT)"
                />
                <Button
                    variant="outlined"
                    :label="$gettext('Stay on this page')"
                    :disabled="props.isSaving"
                    @click="emit(STAYED_EVENT)"
                />
                <Button
                    :label="$gettext('Save and go')"
                    :loading="props.isSaving"
                    @click="emit(SAVE_REQUESTED_EVENT)"
                />
            </div>
        </div>
    </Dialog>
</template>

<style scoped>
.leave-form {
    display: flex;
    flex-direction: column;
    gap: 1.2rem;
    inline-size: 48rem;
    max-inline-size: 100%;
    font-size: 1.3rem;
    line-height: 1.5;
}

.leave-form p {
    margin: 0;
}

.leave-form .muted {
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}

.leave-form .actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 0.8rem;
}
</style>

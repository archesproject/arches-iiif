<script setup lang="ts">
import { computed } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import Dialog from "openvue/dialog";

const CONFIRMED_EVENT = "confirmed" as const;
const CANCELLED_EVENT = "cancelled" as const;

// Asks before deleting a service, and says what goes with it.
const props = defineProps<{
    title: string;
    imageCount: number;
    // The live version; null for a draft.
    publishedVersion: number | null;
    isDeleting: boolean;
}>();

const emit = defineEmits<{
    (event: typeof CONFIRMED_EVENT): void;
    (event: typeof CANCELLED_EVENT): void;
}>();

const visible = defineModel<boolean>("visible", { required: true });

const { $gettext, $ngettext, interpolate } = useGettext();

const header = computed((): string =>
    interpolate($gettext("Delete “%{title}”?"), { title: props.title }),
);

const contentText = computed((): string =>
    interpolate(
        $ngettext(
            "Its %{count} image, sections and other fields are deleted. The image files stay on the image server.",
            "Its %{count} images, sections and other fields are deleted. The image files stay on the image server.",
            props.imageCount,
        ),
        { count: props.imageCount },
    ),
);

const publishedText = computed((): string =>
    interpolate(
        $gettext(
            "Version %{version} is live: viewers and linked resources lose it, and Arches' copy of the manifest is removed.",
        ),
        { version: props.publishedVersion },
    ),
);

// The dialog's own close (× or Escape) cancels.
function close(): void {
    emit(CANCELLED_EVENT);
}
</script>

<template>
    <Dialog
        v-model:visible="visible"
        class="delete-service-dialog"
        role="alertdialog"
        :modal="true"
        :header="header"
        @update:visible="close"
    >
        <div class="delete-form">
            <ul>
                <li>{{ contentText }}</li>
                <li v-if="props.publishedVersion !== null">
                    {{ publishedText }}
                </li>
            </ul>
            <strong class="warning">{{
                $gettext("This can't be undone.")
            }}</strong>
            <div class="actions">
                <Button
                    class="cancel"
                    severity="secondary"
                    variant="outlined"
                    :label="$gettext('Cancel')"
                    :disabled="props.isDeleting"
                    @click="emit(CANCELLED_EVENT)"
                />
                <Button
                    class="confirm"
                    severity="danger"
                    :label="$gettext('Delete service')"
                    :loading="props.isDeleting"
                    @click="emit(CONFIRMED_EVENT)"
                />
            </div>
        </div>
    </Dialog>
</template>

<style scoped>
.delete-form {
    display: flex;
    flex-direction: column;
    gap: 1.4rem;
    inline-size: 48rem;
    max-inline-size: 100%;
    font-size: 1.3rem;
    line-height: 1.5;
}

.delete-form ul {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    margin: 0;
    padding-inline-start: 1.8rem;
}

.delete-form .warning {
    color: var(--iiif-danger-color);
}

.delete-form .actions {
    display: flex;
    justify-content: flex-end;
    gap: 0.8rem;
}
</style>

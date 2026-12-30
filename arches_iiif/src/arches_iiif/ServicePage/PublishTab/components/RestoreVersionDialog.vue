<script setup lang="ts">
import { computed } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import Dialog from "openvue/dialog";

const CONFIRMED_EVENT = "confirmed" as const;

// Asks before publishing an older version's manifests again, as the next
// version. The tabs' edits stay as they are.
const props = defineProps<{
    // The version to restore, and the number it is published as.
    number: number;
    nextNumber: number;
}>();

const emit = defineEmits<{
    (event: typeof CONFIRMED_EVENT): void;
}>();

const visible = defineModel<boolean>("visible", { required: true });

const { $gettext, interpolate } = useGettext();

const header = computed((): string =>
    interpolate($gettext("Restore version %{number}?"), {
        number: props.number,
    }),
);

const explanation = computed((): string =>
    interpolate(
        $gettext(
            "Version %{number}’s manifests are published again, as version %{next}. Viewers and linked resources see it at once, and version %{live} stays in the list.",
        ),
        {
            number: props.number,
            next: props.nextNumber,
            live: props.nextNumber - 1,
        },
    ),
);

const confirmLabel = computed((): string =>
    interpolate($gettext("Publish it as version %{next}"), {
        next: props.nextNumber,
    }),
);

function confirm(): void {
    visible.value = false;
    emit(CONFIRMED_EVENT);
}
</script>

<template>
    <Dialog
        v-model:visible="visible"
        class="restore-version-dialog"
        :modal="true"
        :header="header"
    >
        <div class="restore-form">
            <p>{{ explanation }}</p>
            <p class="muted">
                {{
                    $gettext(
                        "Your edits in the tabs aren’t changed. Anything that differs from the restored version shows as waiting, for when you next publish.",
                    )
                }}
            </p>
            <div class="actions">
                <Button
                    variant="outlined"
                    :label="$gettext('Cancel')"
                    @click="visible = false"
                />
                <Button
                    :label="confirmLabel"
                    @click="confirm"
                />
            </div>
        </div>
    </Dialog>
</template>

<style scoped>
.restore-form {
    display: flex;
    flex-direction: column;
    gap: 1.2rem;
    inline-size: 50rem;
    max-inline-size: 100%;
    font-size: 1.3rem;
}

.restore-form p {
    margin: 0;
}

.restore-form .muted {
    color: var(--p-text-muted-color);
}

.restore-form .actions {
    display: flex;
    justify-content: flex-end;
    gap: 0.8rem;
}
</style>

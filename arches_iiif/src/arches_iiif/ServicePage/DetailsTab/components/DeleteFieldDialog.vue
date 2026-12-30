<script setup lang="ts">
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import Dialog from "openvue/dialog";

const CONFIRMED_EVENT = "confirmed" as const;

// Asks before marking a field that has values to be deleted: its values
// on every image or section go with it when the tab is saved.
const props = defineProps<{
    name: string;
    // Says how many values go, such as "40 images".
    valuesText: string;
}>();

const emit = defineEmits<{
    (event: typeof CONFIRMED_EVENT): void;
}>();

const visible = defineModel<boolean>("visible", { required: true });

const { $gettext, interpolate } = useGettext();

// Says so before closing: closing forgets which field it asked about.
function confirm(): void {
    emit(CONFIRMED_EVENT);
    visible.value = false;
}
</script>

<template>
    <Dialog
        v-model:visible="visible"
        class="delete-field-dialog"
        :modal="true"
        :header="
            interpolate($gettext('Delete “%{field}”?'), { field: props.name })
        "
    >
        <div class="delete-field-form">
            <p>
                {{
                    interpolate(
                        $gettext(
                            "Its values on %{values} go too, when you save. Until then Undo brings the field back.",
                        ),
                        { values: props.valuesText },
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
                    severity="danger"
                    :label="$gettext('Delete field')"
                    @click="confirm"
                />
            </div>
        </div>
    </Dialog>
</template>

<style scoped>
.delete-field-form {
    display: flex;
    flex-direction: column;
    gap: 1.2rem;
    inline-size: 44rem;
    max-inline-size: 100%;
    font-size: 1.3rem;
}

.delete-field-form p {
    margin: 0;
}

.delete-field-form .actions {
    display: flex;
    justify-content: flex-end;
    gap: 0.8rem;
}
</style>

<script setup lang="ts">
import { ref, watch } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import Dialog from "openvue/dialog";
import InputNumber from "openvue/inputnumber";

const MOVED_EVENT = "moved" as const;

interface MovedEvent {
    position: number;
}

const props = defineProps<{
    count: number;
    // The highest position they can go to.
    lastPosition: number;
}>();

const emit = defineEmits<{
    (event: typeof MOVED_EVENT, payload: MovedEvent): void;
}>();

const visible = defineModel<boolean>("visible", { required: true });

const { $gettext, $ngettext, interpolate } = useGettext();

const position = ref(1);

watch(visible, (isVisible) => {
    if (isVisible) {
        position.value = 1;
    }
});

function move(): void {
    const chosen = Math.min(Math.max(position.value, 1), props.lastPosition);
    visible.value = false;
    emit(MOVED_EVENT, { position: chosen });
}
</script>

<template>
    <Dialog
        v-model:visible="visible"
        class="move-images-dialog"
        :modal="true"
        :header="
            interpolate(
                $ngettext(
                    'Move %{count} image',
                    'Move %{count} images',
                    props.count,
                ),
                { count: props.count },
            )
        "
    >
        <form
            class="move-form"
            @submit.prevent="move"
        >
            <label for="move-images-position">
                {{ $gettext("Move to position") }}
            </label>
            <InputNumber
                v-model="position"
                input-id="move-images-position"
                :min="1"
                :max="props.lastPosition"
                :use-grouping="false"
            />
            <p class="hint">
                {{
                    interpolate(
                        $gettext(
                            "From 1 to %{last}. They keep their order; the first of them goes to this position.",
                        ),
                        { last: props.lastPosition },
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
                    type="submit"
                    :label="$gettext('Move')"
                />
            </div>
        </form>
    </Dialog>
</template>

<style scoped>
.move-form {
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
    inline-size: 36rem;
    max-inline-size: 100%;
}

.move-form label {
    font-weight: 600;
}

.move-form .hint {
    margin: 0;
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}

.move-form .actions {
    display: flex;
    justify-content: flex-end;
    gap: 0.8rem;
    margin-block-start: 0.8rem;
}
</style>

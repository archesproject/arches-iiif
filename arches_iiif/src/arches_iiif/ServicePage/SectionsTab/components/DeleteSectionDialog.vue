<script setup lang="ts">
import { ref, watch } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import Dialog from "openvue/dialog";
import RadioButton from "openvue/radiobutton";

import type { DeleteSectionChildren } from "@/arches_iiif/types.ts";

const CONFIRMED_EVENT = "confirmed" as const;
const KEEP: DeleteSectionChildren = "keep";
const DELETE: DeleteSectionChildren = "delete";

interface ConfirmedEvent {
    children: DeleteSectionChildren;
}

// Asks before deleting a section, and what happens to the sections inside
// it: kept (moved up a level) unless chosen otherwise.
const props = defineProps<{
    label: string;
    // The sections directly inside it, and all of them at any depth.
    childCount: number;
    insideCount: number;
    // The section it is inside, or "" at the top level.
    parentLabel: string;
}>();

const emit = defineEmits<{
    (event: typeof CONFIRMED_EVENT, payload: ConfirmedEvent): void;
}>();

const visible = defineModel<boolean>("visible", { required: true });

const { $gettext, $ngettext, interpolate } = useGettext();

const children = ref<DeleteSectionChildren>(KEEP);

watch(visible, (isVisible) => {
    if (isVisible) {
        children.value = KEEP;
    }
});

function keepText(): string {
    const values = { count: props.childCount, parent: props.parentLabel };
    return props.parentLabel
        ? interpolate(
              $ngettext(
                  "Keep them: %{count} smaller section moves up a level, into “%{parent}”",
                  "Keep them: %{count} smaller sections move up a level, into “%{parent}”",
                  props.childCount,
              ),
              values,
          )
        : interpolate(
              $ngettext(
                  "Keep them: %{count} smaller section moves up a level, to the top",
                  "Keep them: %{count} smaller sections move up a level, to the top",
                  props.childCount,
              ),
              values,
          );
}

function deleteLabel(): string {
    return children.value === DELETE && props.insideCount > 0
        ? interpolate($gettext("Delete %{count} sections"), {
              count: props.insideCount + 1,
          })
        : $gettext("Delete section");
}

function confirm(): void {
    visible.value = false;
    emit(CONFIRMED_EVENT, { children: children.value });
}
</script>

<template>
    <Dialog
        v-model:visible="visible"
        class="delete-section-dialog"
        :modal="true"
        :header="
            interpolate($gettext('Delete “%{section}”?'), {
                section: props.label,
            })
        "
    >
        <div class="delete-form">
            <p class="muted">
                {{
                    $gettext(
                        "Only the section goes. Its images stay in the service, in the same order.",
                    )
                }}
            </p>
            <fieldset v-if="props.insideCount > 0">
                <legend>{{ $gettext("The sections inside it") }}</legend>
                <label class="choice">
                    <RadioButton
                        v-model="children"
                        input-id="delete-section-keep"
                        name="delete-section-children"
                        :value="KEEP"
                    />
                    <span class="choice-text">
                        <span>{{ keepText() }}</span>
                        <span class="muted">
                            {{ $gettext("(recommended)") }}
                        </span>
                    </span>
                </label>
                <label class="choice">
                    <RadioButton
                        v-model="children"
                        input-id="delete-section-all"
                        name="delete-section-children"
                        :value="DELETE"
                    />
                    <span>
                        {{
                            interpolate(
                                $ngettext(
                                    "Delete the %{count} smaller section inside it too",
                                    "Delete the %{count} smaller sections inside it too",
                                    props.insideCount,
                                ),
                                { count: props.insideCount },
                            )
                        }}
                    </span>
                </label>
            </fieldset>
            <div class="actions">
                <Button
                    variant="outlined"
                    :label="$gettext('Cancel')"
                    @click="visible = false"
                />
                <Button
                    severity="danger"
                    :label="deleteLabel()"
                    @click="confirm"
                />
            </div>
        </div>
    </Dialog>
</template>

<style scoped>
.delete-form {
    display: flex;
    flex-direction: column;
    gap: 1.2rem;
    inline-size: 50rem;
    max-inline-size: 100%;
    font-size: 1.3rem;
}

.delete-form .muted {
    color: var(--p-text-muted-color);
}

.delete-form fieldset {
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
    margin: 0;
    padding: 0;
    border: 0;
}

.delete-form legend {
    margin: 0;
    padding: 0 0 0.6rem;
    border: 0;
    font-size: 1.3rem;
    font-weight: 600;
}

.delete-form .choice {
    display: flex;
    align-items: flex-start;
    gap: 0.8rem;
    font-weight: 400;
    cursor: pointer;
}

.delete-form .choice-text {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
}

.delete-form .actions {
    display: flex;
    justify-content: flex-end;
    gap: 0.8rem;
}
</style>

<script setup lang="ts">
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";

import TrashButton from "@/arches_iiif/components/TrashButton.vue";

const SAVE_REQUESTED_EVENT = "save-requested" as const;
const CANCEL_REQUESTED_EVENT = "cancel-requested" as const;
const DELETE_REQUESTED_EVENT = "delete-requested" as const;

// The selected section beside the outline: where it is, its name and
// images, Save, Cancel and Delete for an editable one, then its editor (the
// default slot).
const props = defineProps<{
    // The sections it is inside, such as "Vol. 2 › Letters"; blank at the
    // top level.
    path: string;
    label: string;
    rangeText: string;
    canEdit: boolean;
    isSaving: boolean;
    // Just saved by its Save.
    isSaved: boolean;
    // The editor holds typing not saved yet, for Cancel to put back.
    hasEdits: boolean;
}>();

const emit = defineEmits<{
    (event: typeof SAVE_REQUESTED_EVENT): void;
    (event: typeof CANCEL_REQUESTED_EVENT): void;
    (event: typeof DELETE_REQUESTED_EVENT): void;
}>();

const { $gettext, interpolate } = useGettext();
</script>

<template>
    <section
        class="section-panel"
        :aria-label="
            interpolate($gettext('Section %{section}'), {
                section: props.label,
            })
        "
    >
        <div class="panel-header">
            <div class="heading">
                <span
                    v-if="props.path"
                    class="path"
                >
                    {{ props.path }}
                </span>
                <h3>
                    <span class="name">{{ props.label }}</span>
                    <span class="range">{{ props.rangeText }}</span>
                </h3>
            </div>
            <div
                v-if="props.canEdit"
                class="panel-actions"
            >
                <span
                    v-if="props.isSaved"
                    class="saved"
                    role="status"
                >
                    <i
                        class="pi pi-check"
                        aria-hidden="true"
                    />
                    <span>{{ $gettext("Saved") }}</span>
                </span>
                <!-- Keeps the focus in the field, so Save saves what is
                     being typed rather than leaving the field saving it. -->
                <Button
                    class="save"
                    size="small"
                    :label="$gettext('Save')"
                    :loading="props.isSaving"
                    :disabled="props.isSaving"
                    @mousedown.prevent
                    @click="emit(SAVE_REQUESTED_EVENT)"
                />
                <!-- Also keeps the focus: leaving a field would save it. -->
                <Button
                    class="cancel"
                    size="small"
                    severity="secondary"
                    variant="outlined"
                    :label="$gettext('Cancel')"
                    :disabled="!props.hasEdits || props.isSaving"
                    @mousedown.prevent
                    @click="emit(CANCEL_REQUESTED_EVENT)"
                />
                <TrashButton
                    class="delete"
                    :label="
                        interpolate($gettext('Delete %{section}'), {
                            section: props.label,
                        })
                    "
                    :tooltip="$gettext('Delete this section')"
                    :disabled="props.isSaving"
                    @clicked="emit(DELETE_REQUESTED_EVENT)"
                />
            </div>
        </div>
        <div class="panel-body">
            <slot />
        </div>
    </section>
</template>

<style scoped>
.section-panel {
    display: flex;
    flex-direction: column;
    border: 0.1rem solid var(--iiif-card-border);
    border-radius: 0.4rem;
    background: var(--p-content-background);
}

.section-panel .panel-header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 1rem;
    padding: 1.4rem 2rem;
    border-block-end: 0.1rem solid var(--p-content-border-color);
}

.section-panel .heading {
    display: flex;
    flex: 1 1 24rem;
    flex-direction: column;
    gap: 0.2rem;
    min-inline-size: 0;
}

.section-panel .path {
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}

.section-panel h3 {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.8rem;
    margin: 0;
    font-size: 1.6rem;
}

.section-panel h3 .range {
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
    font-weight: 400;
}

.section-panel .panel-actions {
    display: flex;
    flex: none;
    align-items: center;
    gap: 0.6rem;
}

.section-panel .saved {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    color: var(--iiif-success-color);
    font-size: 1.2rem;
    font-weight: 600;
}

.section-panel .panel-body {
    display: flex;
    flex-direction: column;
    gap: 1.4rem;
    padding: 1.6rem 2rem;
}
</style>

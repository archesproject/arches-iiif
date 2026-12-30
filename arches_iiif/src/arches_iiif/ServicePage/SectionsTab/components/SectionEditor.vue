<script setup lang="ts">
import { ref, watch } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import InputNumber from "openvue/inputnumber";
import InputText from "openvue/inputtext";
import Message from "openvue/message";

import LaterFeature from "@/arches_iiif/components/LaterFeature.vue";
import PanelField from "@/arches_iiif/ServicePage/components/PanelField.vue";

import { useLaterFeatures } from "@/arches_iiif/composables/use-later-features.ts";

const LABEL_CHANGED_EVENT = "label-changed" as const;
const RANGE_CHANGED_EVENT = "range-changed" as const;
const VIEWER_REQUESTED_EVENT = "viewer-requested" as const;
const IMAGES_REQUESTED_EVENT = "images-requested" as const;

interface LabelChangedEvent {
    label: string;
}

interface RangeChangedEvent {
    first: number;
    last: number;
}

// An open section's own fields, each saved when it is left, and links to
// its images. Its image grid and Other fields come in a later release.
const props = defineProps<{
    sectionId: string;
    label: string;
    // Such as "EN", and what it means.
    language: string;
    languageTitle: string;
    firstPosition: number;
    lastPosition: number;
    imageCount: number;
    // Why the last change wasn't saved.
    error: string;
    isSaving: boolean;
}>();

const emit = defineEmits<{
    (event: typeof LABEL_CHANGED_EVENT, payload: LabelChangedEvent): void;
    (event: typeof RANGE_CHANGED_EVENT, payload: RangeChangedEvent): void;
    (event: typeof VIEWER_REQUESTED_EVENT): void;
    (event: typeof IMAGES_REQUESTED_EVENT): void;
}>();

const { $gettext } = useGettext();
const laterFeatures = useLaterFeatures();

const labelText = ref(props.label);
const first = ref<number | null>(props.firstPosition);
const last = ref<number | null>(props.lastPosition);

// What was saved, or put back after a failed save.
watch(
    () => [props.label, props.firstPosition, props.lastPosition, props.error],
    () => {
        labelText.value = props.label;
        first.value = props.firstPosition;
        last.value = props.lastPosition;
    },
);

function saveLabel(): void {
    if (labelText.value.trim() !== props.label) {
        emit(LABEL_CHANGED_EVENT, { label: labelText.value });
    }
}

// A blank edge goes back to what it was.
function saveRange(): void {
    const chosen = {
        first: first.value ?? props.firstPosition,
        last: last.value ?? props.lastPosition,
    };
    first.value = chosen.first;
    last.value = chosen.last;
    if (
        chosen.first !== props.firstPosition ||
        chosen.last !== props.lastPosition
    ) {
        emit(RANGE_CHANGED_EVENT, chosen);
    }
}
</script>

<template>
    <div class="section-editor">
        <div class="own-fields">
            <PanelField
                class="label-field"
                property="label"
                :label="$gettext('Label')"
                :control-id="`section-label-${props.sectionId}`"
                :language="props.language"
                :language-title="props.languageTitle"
            >
                <InputText
                    :id="`section-label-${props.sectionId}`"
                    v-model="labelText"
                    :disabled="props.isSaving"
                    @change="saveLabel"
                />
            </PanelField>
            <PanelField
                :label="$gettext('From image #')"
                :control-id="`section-first-${props.sectionId}`"
            >
                <InputNumber
                    v-model="first"
                    :input-id="`section-first-${props.sectionId}`"
                    :min="1"
                    :max="props.imageCount"
                    :use-grouping="false"
                    :disabled="props.isSaving"
                    @blur="saveRange"
                    @keydown.enter="saveRange"
                />
            </PanelField>
            <PanelField
                :label="$gettext('To image #')"
                :control-id="`section-last-${props.sectionId}`"
            >
                <InputNumber
                    v-model="last"
                    :input-id="`section-last-${props.sectionId}`"
                    :min="1"
                    :max="props.imageCount"
                    :use-grouping="false"
                    :disabled="props.isSaving"
                    @blur="saveRange"
                    @keydown.enter="saveRange"
                />
            </PanelField>
        </div>
        <Message
            v-if="props.error"
            class="save-error"
            severity="warn"
            role="alert"
        >
            {{ props.error }}
        </Message>
        <div class="other-fields">
            <div class="heading-line">
                <strong>{{ $gettext("Other fields for this section") }}</strong>
                <span class="muted">
                    {{ $gettext("IIIF “metadata” on the range") }}
                </span>
            </div>
            <LaterFeature :message="laterFeatures.sectionDetails">
                <button
                    class="add-field"
                    type="button"
                    :disabled="true"
                >
                    {{ $gettext("+ Add field") }}
                </button>
            </LaterFeature>
        </div>
        <div class="actions">
            <Button
                size="small"
                variant="outlined"
                :label="$gettext('Open in the Viewer')"
                @click="emit(VIEWER_REQUESTED_EVENT)"
            />
            <Button
                size="small"
                variant="outlined"
                :label="$gettext('Show its images')"
                @click="emit(IMAGES_REQUESTED_EVENT)"
            />
        </div>
    </div>
</template>

<style scoped>
.section-editor {
    display: flex;
    flex-direction: column;
    gap: 1.4rem;
}

.section-editor .own-fields {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    align-items: end;
    gap: 1.2rem;
}

.section-editor .own-fields .label-field {
    grid-column: span 2;
}

.section-editor .own-fields :is(.p-inputtext, .p-inputnumber) {
    inline-size: 100%;
}

.section-editor .other-fields,
.section-editor .actions {
    display: flex;
    gap: 0.8rem;
    padding-block-start: 1.2rem;
    border-block-start: 0.1rem solid var(--p-content-border-color);
}

.section-editor .other-fields {
    flex-direction: column;
    align-items: flex-start;
    gap: 0.6rem;
}

.section-editor .other-fields .heading-line {
    display: flex;
    align-items: baseline;
    gap: 0.8rem;
    align-self: stretch;
}

.section-editor .other-fields strong {
    flex: 1;
    font-size: 1.3rem;
}

.section-editor .other-fields .muted {
    color: var(--p-text-muted-color);
    font-size: 1.1rem;
}

.section-editor .add-field {
    padding: 0;
    border: 0;
    background: none;
    color: var(--p-primary-color);
    font: inherit;
    font-size: 1.2rem;
    text-decoration: underline;
}

.section-editor .add-field:disabled {
    cursor: default;
    opacity: 0.6;
}

.section-editor .actions {
    flex-wrap: wrap;
    align-items: center;
}
</style>

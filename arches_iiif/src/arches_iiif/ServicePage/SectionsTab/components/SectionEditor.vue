<script setup lang="ts">
import { ref, watch } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import InputNumber from "openvue/inputnumber";
import InputText from "openvue/inputtext";
import Message from "openvue/message";

import PanelField from "@/arches_iiif/ServicePage/components/PanelField.vue";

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

// An open section's own fields, each saved when it is left or by save()
// (its row's Save), then the default slot (its images and Other fields),
// then links to its images.
const props = defineProps<{
    sectionId: string;
    label: string;
    // What the label shows when it is empty: its text in another language.
    labelHint: string;
    // Such as "EN", and what it means.
    language: string;
    languageTitle: string;
    firstPosition: number;
    lastPosition: number;
    imageCount: number;
    // Why the last change wasn't saved.
    error: string;
    isSaving: boolean;
    // A partner's section: shown, not edited.
    readOnly: boolean;
}>();

const emit = defineEmits<{
    (event: typeof LABEL_CHANGED_EVENT, payload: LabelChangedEvent): void;
    (event: typeof RANGE_CHANGED_EVENT, payload: RangeChangedEvent): void;
    (event: typeof VIEWER_REQUESTED_EVENT): void;
    (event: typeof IMAGES_REQUESTED_EVENT): void;
}>();

defineExpose({ save });

const { $gettext } = useGettext();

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

function save(): void {
    saveLabel();
    saveRange();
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
                    :placeholder="props.labelHint"
                    :disabled="props.isSaving"
                    :readonly="props.readOnly"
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
                    :readonly="props.readOnly"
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
                    :readonly="props.readOnly"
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
        <slot />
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

.section-editor .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.8rem;
    padding-block-start: 1.2rem;
    border-block-start: 0.1rem solid var(--p-content-border-color);
}
</style>

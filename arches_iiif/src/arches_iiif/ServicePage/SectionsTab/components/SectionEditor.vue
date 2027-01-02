<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import InputNumber from "openvue/inputnumber";
import InputText from "openvue/inputtext";
import Message from "openvue/message";

import PanelField from "@/arches_iiif/ServicePage/components/PanelField.vue";

import type { SectionEdits } from "@/arches_iiif/ServicePage/SectionsTab/types.ts";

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

// An open section's own fields, each saved when it is left (its row's Save
// saves what unsavedEdits() gives), then the default slot (its images and Other fields),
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
    // The section it is inside, and that section's images; blank and
    // unused at the top level.
    parentLabel: string;
    parentFirst: number;
    parentLast: number;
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

const { $gettext, interpolate } = useGettext();

const labelText = ref(props.label);
const first = ref<number | null>(props.firstPosition);
const last = ref<number | null>(props.lastPosition);

// An inner section stays within its parent's images, so an edge outside
// them is pointed out as it is typed, and not saved.
const rangeWarning = computed((): string => {
    if (!props.parentLabel) {
        return "";
    }
    const values = {
        parent: props.parentLabel,
        first: props.parentFirst,
        last: props.parentLast,
    };
    if (first.value !== null && first.value < props.parentFirst) {
        return interpolate(
            $gettext(
                "An inner section can't start before its parent section: “%{parent}” starts at image %{first}.",
            ),
            values,
        );
    }
    if (last.value !== null && last.value > props.parentLast) {
        return interpolate(
            $gettext(
                "An inner section can't end after its parent section: “%{parent}” ends at image %{last}.",
            ),
            values,
        );
    }
    return "";
});

// Typed and not saved yet: a blank edge counts, as it isn't what's saved.
const hasEdits = computed(
    (): boolean =>
        labelText.value.trim() !== props.label ||
        first.value !== props.firstPosition ||
        last.value !== props.lastPosition,
);

// After hasEdits, which it exposes.
defineExpose({ hasEdits, unsavedEdits, discard });

// What was saved, or put back after a failed save.
watch(
    () => [props.label, props.firstPosition, props.lastPosition, props.error],
    discard,
);

// Puts the fields back as saved.
function discard(): void {
    labelText.value = props.label;
    first.value = props.firstPosition;
    last.value = props.lastPosition;
}

function labelEdit(): string | null {
    return labelText.value.trim() !== props.label ? labelText.value : null;
}

// A blank edge goes back to what it was.
function rangeEdit(): RangeChangedEvent | null {
    const chosen = {
        first: first.value ?? props.firstPosition,
        last: last.value ?? props.lastPosition,
    };
    first.value = chosen.first;
    last.value = chosen.last;
    return chosen.first !== props.firstPosition ||
        chosen.last !== props.lastPosition
        ? chosen
        : null;
}

// What an edge holds while it is being typed: blank when cleared.
function typedNumber(value: unknown): number | null {
    return typeof value === "number" ? value : null;
}

function unsavedEdits(): SectionEdits {
    return {
        label: labelEdit(),
        range: rangeEdit(),
        rangeWarning: rangeWarning.value,
    };
}

// Not while saving: Save disables the field it left the focus in, which
// fires its change before the saved label arrives.
function saveLabel(): void {
    if (props.isSaving) {
        return;
    }
    const label = labelEdit();
    if (label !== null) {
        emit(LABEL_CHANGED_EVENT, { label });
    }
}

function saveRange(): void {
    if (props.isSaving || rangeWarning.value) {
        return;
    }
    const range = rangeEdit();
    if (range) {
        emit(RANGE_CHANGED_EVENT, range);
    }
}
</script>

<template>
    <div class="section-editor">
        <div
            class="own-fields"
            :class="{ 'read-only': props.readOnly }"
        >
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
                    @input="first = typedNumber($event.value)"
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
                    @input="last = typedNumber($event.value)"
                    @blur="saveRange"
                    @keydown.enter="saveRange"
                />
            </PanelField>
        </div>
        <Message
            v-if="rangeWarning"
            class="range-warning"
            severity="warn"
            role="alert"
        >
            {{ rangeWarning }}
        </Message>
        <span
            v-else-if="props.parentLabel && !props.readOnly"
            class="range-hint"
        >
            {{
                interpolate(
                    $gettext(
                        "Inside “%{parent}”, so it can only use images %{first}–%{last}.",
                    ),
                    {
                        parent: props.parentLabel,
                        first: props.parentFirst,
                        last: props.parentLast,
                    },
                )
            }}
        </span>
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

/* Read-only text looks disabled, as on the image panels, but can still be
   selected and copied. */
.section-editor .own-fields.read-only :deep(input) {
    background: var(--p-inputtext-disabled-background);
    color: var(--p-inputtext-disabled-color);
}

.section-editor .range-hint {
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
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

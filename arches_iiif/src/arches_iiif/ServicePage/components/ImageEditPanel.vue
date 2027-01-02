<script setup lang="ts">
import { computed, ref } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import { useConfirm } from "openvue/useconfirm";

import LaterFeature from "@/arches_iiif/components/LaterFeature.vue";
import EditingLanguage from "@/arches_iiif/ServicePage/components/EditingLanguage.vue";
import ImageFieldsForm from "@/arches_iiif/ServicePage/components/ImageFieldsForm.vue";
import ImageHeading from "@/arches_iiif/ServicePage/components/ImageHeading.vue";

import { useLaterFeatures } from "@/arches_iiif/composables/use-later-features.ts";
import { useImageDraft } from "@/arches_iiif/ServicePage/composables/use-image-draft.ts";
import { textIn } from "@/arches_iiif/utils/language-map.ts";
import { plainSummary } from "@/arches_iiif/utils/summary-html.ts";

import type {
    ImageDraft,
    OtherField,
    StepRequestedEvent,
} from "@/arches_iiif/ServicePage/types.ts";
import type { LanguageMap, ServiceImage } from "@/arches_iiif/types.ts";

const IMAGE_SAVED_EVENT = "image-saved" as const;
const FIELD_VALUE_SAVED_EVENT = "field-value-saved" as const;
const STEP_REQUESTED_EVENT = "step-requested" as const;
const IMAGE_VIEWED_EVENT = "image-viewed" as const;
const PANEL_CLOSED_EVENT = "panel-closed" as const;
const EDIT_TOGETHER_REQUESTED_EVENT = "edit-together-requested" as const;
const FORM_ID = "image-edit";
const SAVE_AND_NEXT_KEY = "Enter";

interface ImageSavedEvent {
    image: ServiceImage;
}

interface FieldValueSavedEvent {
    imageId: string;
    fieldId: string;
    value: LanguageMap;
}

// Edits one image's fields. The parent keys it by image, so a new image
// starts a new draft.
const props = withDefaults(
    defineProps<{
        serviceId: string;
        image: ServiceImage;
        total: number;
        otherFields: OtherField[];
        // The image's Other field values by field id.
        values: Map<string, LanguageMap> | undefined;
        // The service is paged, so the image has a place in its two-page
        // view.
        showsPageMode: boolean;
        // The image comes from a partner's manifest: its fields show but
        // can't be changed.
        readOnly?: boolean;
        // On the Images tab the panel steps through the images the grid
        // shows, with arrows, Save and next, and Ctrl or ⌘ + Enter.
        canStep?: boolean;
        hasPrevious?: boolean;
        hasNext?: boolean;
        // While a filter is set: its name, the image's place among the
        // images it shows, and for a Missing filter, how many of them have
        // the field now and how many still lack it.
        stepFilter?: string;
        stepIndex?: number;
        stepCount?: number;
        doneCount?: number | null;
        leftCount?: number | null;
        // A larger picture of the image, with a link to the Viewer.
        previewUrl?: string | null;
        // The summary of the image before it in the grid, to copy.
        previousPosition?: number | null;
        previousSummary?: string;
        // The footer's Close puts the image down (the Images tab clears
        // the selection); a service's only image has nothing to go back to.
        canClose?: boolean;
        // How many images are selected in the grid. Selecting more doesn't
        // change the panel: with two or more a note offers to edit them
        // together.
        selectedCount?: number;
    }>(),
    {
        readOnly: false,
        canStep: false,
        hasPrevious: false,
        hasNext: false,
        stepFilter: "",
        stepIndex: 0,
        stepCount: 0,
        doneCount: null,
        leftCount: null,
        previewUrl: null,
        previousPosition: null,
        previousSummary: "",
        canClose: false,
        selectedCount: 0,
    },
);

const emit = defineEmits<{
    (event: typeof IMAGE_SAVED_EVENT, payload: ImageSavedEvent): void;
    (
        event: typeof FIELD_VALUE_SAVED_EVENT,
        payload: FieldValueSavedEvent,
    ): void;
    (event: typeof STEP_REQUESTED_EVENT, payload: StepRequestedEvent): void;
    (event: typeof IMAGE_VIEWED_EVENT): void;
    (event: typeof PANEL_CLOSED_EVENT): void;
    (event: typeof EDIT_TOGETHER_REQUESTED_EVENT): void;
}>();

defineExpose({ leaveImage });

const { $gettext, interpolate, current } = useGettext();
const confirm = useConfirm();
const laterFeatures = useLaterFeatures();
const {
    draft,
    languages,
    hints,
    languageValues,
    isSaving,
    isChanged,
    canSave,
    updateDraft,
    discard,
    save,
} = useImageDraft(props, {
    onImageSaved: (image) => emit(IMAGE_SAVED_EVENT, { image }),
    onFieldValueSaved: (imageId, fieldId, value) =>
        emit(FIELD_VALUE_SAVED_EVENT, { imageId, fieldId, value }),
});

const savedMessage = ref("");
// Which button saves: Save and next shows the spinner for its own save.
const isSavingNext = ref(false);

const name = computed(
    (): string => textIn(props.image.label, current) || props.image.file_name,
);

const showsSelectionNote = computed(
    (): boolean => props.selectedCount > 1 && !props.readOnly,
);

const selectionNote = computed((): string =>
    interpolate(
        $gettext(
            "%{count} images selected. This panel still edits #%{position} only.",
        ),
        { count: props.selectedCount, position: props.image.position },
    ),
);

const editTogetherLabel = computed((): string =>
    interpolate($gettext("Edit %{count} together"), {
        count: props.selectedCount,
    }),
);

const details = computed((): string =>
    interpolate($gettext("%{file} · %{width} × %{height}"), {
        file: props.image.file_name,
        width: props.image.width,
        height: props.image.height,
    }),
);

const isStepping = computed((): boolean => props.canStep && !props.readOnly);

const showsSaveAndNext = computed(
    (): boolean => isStepping.value && props.hasNext,
);

const canSaveAndNext = computed(
    (): boolean =>
        props.hasNext && !isSaving.value && (!isChanged.value || canSave.value),
);

const progressText = computed((): string =>
    interpolate($gettext("%{filter} · image %{index} of %{count}"), {
        filter: props.stepFilter,
        index: props.stepIndex,
        count: props.stepCount,
    }),
);

const doneText = computed((): string =>
    interpolate($gettext("%{done} filled in, %{left} to go"), {
        done: props.doneCount as number,
        left: props.leftCount as number,
    }),
);

const donePercent = computed(
    (): string =>
        `${Math.round(((props.doneCount as number) / props.stepCount) * 100)}%`,
);

const copyLabel = computed((): string =>
    interpolate($gettext("Copy #%{position}’s summary"), {
        position: props.previousPosition as number,
    }),
);

const previousSummaryText = computed((): string =>
    plainSummary(props.previousSummary),
);

const showsCopy = computed(
    (): boolean =>
        !props.readOnly &&
        props.previousPosition !== null &&
        props.previousSummary.trim() !== "" &&
        props.previousSummary !== draft.value.summary,
);

function edit(changed: ImageDraft): void {
    updateDraft(changed);
    savedMessage.value = "";
}

function discardChanges(): void {
    discard();
    savedMessage.value = "";
}

async function saveChanges(): Promise<void> {
    if (await save()) {
        savedMessage.value = $gettext("Saved.");
    }
}

function copyPreviousSummary(): void {
    edit({ ...draft.value, summary: props.previousSummary });
}

// Before the panel leaves this image, for another or to close, unsaved
// changes are saved or dropped, as the user says; closing the question
// stays on this image.
function leaveImage(then: () => void): void {
    if (!isChanged.value) {
        then();
        return;
    }
    confirm.require({
        header: $gettext("Save your changes?"),
        message: interpolate(
            $gettext(
                "“%{name}” has changes that aren’t saved. Save them before leaving this image?",
            ),
            { name: name.value },
        ),
        icon: "pi pi-exclamation-triangle",
        rejectProps: {
            label: $gettext("Discard and go"),
            severity: "secondary",
            variant: "outlined",
        },
        acceptProps: {
            label: $gettext("Save and go"),
            disabled: !canSave.value,
        },
        accept: async () => {
            if (await save()) {
                then();
            }
        },
        reject: () => {
            discard();
            then();
        },
    });
}

function requestStep(direction: StepRequestedEvent["direction"]): void {
    leaveImage(() => emit(STEP_REQUESTED_EVENT, { direction }));
}

function requestClose(): void {
    leaveImage(() => emit(PANEL_CLOSED_EVENT));
}

function requestEditTogether(): void {
    leaveImage(() => emit(EDIT_TOGETHER_REQUESTED_EVENT));
}

async function saveAndNext(): Promise<void> {
    if (!canSaveAndNext.value) {
        return;
    }
    if (isChanged.value) {
        isSavingNext.value = true;
        const saved = await save();
        isSavingNext.value = false;
        if (!saved) {
            return;
        }
    }
    emit(STEP_REQUESTED_EVENT, { direction: "next" });
}

function onKeydown(event: KeyboardEvent): void {
    if (
        isStepping.value &&
        event.key === SAVE_AND_NEXT_KEY &&
        (event.ctrlKey || event.metaKey)
    ) {
        event.preventDefault();
        void saveAndNext();
    }
}
</script>

<template>
    <section
        class="image-edit-panel"
        :aria-label="$gettext('Edit image')"
        @keydown="onKeydown"
    >
        <ImageHeading
            :name="name"
            :position="props.image.position"
            :total="props.total"
            :details="details"
            :can-step="props.canStep"
            :has-previous="props.hasPrevious"
            :has-next="props.hasNext"
            @step-requested="requestStep($event.direction)"
        />
        <div
            v-if="showsSelectionNote"
            class="selection-note"
            role="status"
        >
            <span>{{ selectionNote }}</span>
            <Button
                class="edit-together"
                size="small"
                variant="text"
                :label="editTogetherLabel"
                :disabled="isSaving"
                @click="requestEditTogether"
            />
        </div>
        <div
            v-if="props.canStep && props.stepFilter"
            class="step-progress"
        >
            <div class="step-text">
                <span>{{ progressText }}</span>
                <span v-if="props.doneCount !== null">{{ doneText }}</span>
            </div>
            <div
                v-if="props.doneCount !== null"
                class="step-track"
                role="progressbar"
                :aria-valuenow="props.doneCount"
                :aria-valuemin="0"
                :aria-valuemax="props.stepCount"
                :aria-label="doneText"
            >
                <span
                    class="step-done"
                    :style="{ inlineSize: donePercent }"
                />
            </div>
        </div>
        <div
            v-if="props.previewUrl"
            class="preview"
        >
            <img
                :src="props.previewUrl"
                alt=""
            />
            <button
                class="open-viewer"
                type="button"
                @click="emit(IMAGE_VIEWED_EVENT)"
            >
                {{ $gettext("Open in Viewer") }}
            </button>
        </div>
        <EditingLanguage
            :values="languageValues"
            :can-add="!props.readOnly"
        />
        <ImageFieldsForm
            :draft="draft"
            :id-prefix="FORM_ID"
            :other-fields="props.otherFields"
            :languages="languages"
            :hints="hints"
            :shows-page-mode="props.showsPageMode"
            :read-only="props.readOnly"
            @update:draft="edit"
        >
            <template #after-summary>
                <div
                    v-if="showsCopy"
                    class="copy-previous"
                >
                    <button
                        type="button"
                        @click="copyPreviousSummary"
                    >
                        {{ copyLabel }}
                    </button>
                    <span class="copy-text">{{ previousSummaryText }}</span>
                </div>
            </template>
        </ImageFieldsForm>
        <div class="linked-resource">
            <span class="title">{{ $gettext("Linked resource") }}</span>
            <LaterFeature :message="laterFeatures.resourceLinks">
                <span class="none">{{ $gettext("None") }}</span>
            </LaterFeature>
        </div>
        <p
            v-if="props.readOnly"
            class="read-only-note"
        >
            {{
                $gettext(
                    "From the partner’s manifest, so these fields are read only. Ask the partner to change them, or make an editable copy.",
                )
            }}
        </p>
        <div
            v-if="!props.readOnly || props.canClose"
            class="footer"
        >
            <div class="actions">
                <Button
                    v-if="showsSaveAndNext"
                    class="save-next"
                    icon="pi pi-angle-right"
                    icon-pos="right"
                    :label="$gettext('Save and next')"
                    :disabled="!canSaveAndNext"
                    :loading="isSavingNext"
                    @click="saveAndNext"
                />
                <Button
                    v-if="!props.readOnly"
                    :variant="showsSaveAndNext ? 'outlined' : undefined"
                    :label="$gettext('Save')"
                    :disabled="!canSave"
                    :loading="isSaving && !isSavingNext"
                    @click="saveChanges"
                />
                <Button
                    v-if="!props.readOnly"
                    severity="secondary"
                    variant="outlined"
                    :label="$gettext('Discard changes')"
                    :disabled="!isChanged || isSaving"
                    @click="discardChanges"
                />
                <Button
                    v-if="props.canClose"
                    class="close-panel"
                    severity="secondary"
                    variant="outlined"
                    icon="pi pi-times"
                    :label="$gettext('Close')"
                    :disabled="isSaving"
                    @click="requestClose"
                />
            </div>
            <p
                v-if="showsSaveAndNext"
                class="shortcut"
            >
                {{
                    $gettext(
                        "Ctrl or ⌘ + Enter saves and goes to the next image.",
                    )
                }}
            </p>
            <p
                v-if="!props.readOnly"
                class="saved"
                aria-live="polite"
            >
                {{ savedMessage }}
            </p>
        </div>
    </section>
</template>

<style scoped>
.image-edit-panel {
    display: flex;
    flex-direction: column;
    gap: 1.2rem;
}

/* Selecting more images doesn't switch the panel to bulk edit: this says
   so, and offers it. */
.image-edit-panel .selection-note {
    display: flex;
    flex: none;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.4rem 1rem;
    padding: 0.6rem 1rem;
    border-radius: 0.4rem;
    background: var(--p-highlight-background);
    color: var(--p-text-color);
    font-size: 1.2rem;
}

.image-edit-panel .selection-note span {
    flex: 1 1 20rem;
}

.image-edit-panel .step-progress {
    display: flex;
    flex: none;
    flex-direction: column;
    gap: 0.6rem;
    padding: 0.8rem 1rem;
    border-radius: 0.4rem;
    background: var(--p-content-hover-background);
    font-size: 1.2rem;
}

.image-edit-panel .step-progress .step-text {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 0.4rem 1.2rem;
    color: var(--iiif-subdued-title);
}

.image-edit-panel .step-progress .step-track {
    display: flex;
    block-size: 0.6rem;
    overflow: hidden;
    border-radius: 0.3rem;
    background: var(--p-content-border-color);
}

.image-edit-panel .step-progress .step-done {
    background: var(--iiif-live-color);
}

.image-edit-panel .preview {
    position: relative;
    display: grid;
    flex: none;
    place-items: center;
    block-size: 20rem;
    overflow: hidden;
    border-radius: 0.4rem;
    background: var(--iiif-viewer-thumbnail-background);
}

.image-edit-panel .preview img {
    inline-size: 100%;
    block-size: 100%;
    object-fit: contain;
}

.image-edit-panel .preview .open-viewer {
    position: absolute;
    inset-inline-end: 0.8rem;
    inset-block-end: 0.8rem;
    padding: 0.3rem 0.8rem;
    border: 0;
    border-radius: 0.3rem;
    background: var(--iiif-overlay-light-background);
    color: var(--p-primary-color);
    font-size: 1.2rem;
    font-weight: 600;
    cursor: pointer;
}

.image-edit-panel .copy-previous {
    display: flex;
    align-items: baseline;
    gap: 0.6rem;
    min-inline-size: 0;
    font-size: 1.2rem;
}

.image-edit-panel .copy-previous button {
    flex: none;
    padding: 0;
    border: 0;
    background: none;
    color: var(--p-primary-color);
    font-weight: 600;
    text-decoration: underline;
    cursor: pointer;
}

.image-edit-panel .copy-previous .copy-text {
    overflow: hidden;
    color: var(--p-text-muted-color);
    text-overflow: ellipsis;
    white-space: nowrap;
}

.image-edit-panel .shortcut {
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}

.image-edit-panel .linked-resource {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
}

.image-edit-panel .linked-resource .title {
    color: var(--iiif-subdued-title);
    font-size: 1.2rem;
    font-weight: 600;
}

.image-edit-panel .linked-resource .none {
    color: var(--p-text-muted-color);
}

.image-edit-panel .read-only-note {
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}

/* The buttons stay in view at the foot of the panel as it scrolls, so
   stepping through images never needs a scroll to reach them. */
.image-edit-panel .footer {
    position: sticky;
    inset-block-end: 0;
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    padding-block: 1rem 0.4rem;
    border-block-start: 0.1rem solid var(--p-content-border-color);
    background: var(--p-content-background);
    /* Covers the side panel's bottom padding, where the fields would
       otherwise show below the buttons as they scroll. */
    box-shadow: 0 1.8rem 0 var(--p-content-background);
}

.image-edit-panel .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.8rem;
}

.image-edit-panel .actions .save-next {
    flex-basis: 100%;
}

/* Close sits apart from the save buttons, at the far end of their row.
   (Not "close": Bootstrap, which Arches loads, fades that class.) */
.image-edit-panel .actions .close-panel {
    margin-inline-start: auto;
}

.image-edit-panel .saved {
    min-block-size: 1.6rem;
    color: var(--iiif-live-color);
    font-size: 1.2rem;
}
</style>

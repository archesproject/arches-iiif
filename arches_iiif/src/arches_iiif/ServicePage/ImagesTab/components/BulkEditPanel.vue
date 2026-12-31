<script setup lang="ts">
import { computed, ref } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import { useConfirm } from "openvue/useconfirm";
import { useToast } from "openvue/usetoast";

import LaterFeature from "@/arches_iiif/components/LaterFeature.vue";
import ImageFieldsForm from "@/arches_iiif/ServicePage/components/ImageFieldsForm.vue";

import { useLaterFeatures } from "@/arches_iiif/composables/use-later-features.ts";
import {
    EMPTY_DRAFT,
    draftFromImage,
    hasBulkValues,
    isValidDate,
} from "@/arches_iiif/ServicePage/image-drafts.ts";
import { applyBulkEdit } from "@/arches_iiif/ServicePage/image-edits.ts";
import {
    useHoldsLanguage,
    useService,
} from "@/arches_iiif/ServicePage/service-context.ts";

import type {
    ImageDraft,
    OtherField,
} from "@/arches_iiif/ServicePage/types.ts";
import type { LanguageMap, ServiceImage } from "@/arches_iiif/types.ts";

const IMAGE_SAVED_EVENT = "image-saved" as const;
const FIELD_VALUE_SAVED_EVENT = "field-value-saved" as const;
const TOAST_LIFE_MS = 6000;
const FORM_ID = "bulk-edit";

interface ImageSavedEvent {
    image: ServiceImage;
}

interface FieldValueSavedEvent {
    imageId: string;
    fieldId: string;
    value: LanguageMap;
}

// Gives the selected images the same values for the fields filled in here.
const props = defineProps<{
    serviceId: string;
    images: ServiceImage[];
    otherFields: OtherField[];
    fieldValues: Map<string, Map<string, LanguageMap>>;
}>();

const emit = defineEmits<{
    (event: typeof IMAGE_SAVED_EVENT, payload: ImageSavedEvent): void;
    (
        event: typeof FIELD_VALUE_SAVED_EVENT,
        payload: FieldValueSavedEvent,
    ): void;
}>();

const { $gettext, $ngettext, interpolate } = useGettext();
const { editingLanguage } = useService();
const confirm = useConfirm();
const toast = useToast();
const laterFeatures = useLaterFeatures();

const bulk = ref<ImageDraft>(EMPTY_DRAFT);
const doneCount = ref<number | null>(null);

const count = computed((): number => props.images.length);

// For each field, the one value every image shares, or how many differ.
const placeholders = computed((): ImageDraft => {
    const drafts = props.images.map((image) =>
        draftFromImage(
            image,
            props.fieldValues.get(image.id),
            props.otherFields,
            editingLanguage.value,
        ),
    );
    const describe = (texts: string[]): string => {
        const distinct = new Set(texts);
        if (distinct.size > 1) {
            return interpolate($gettext("Mixed (%{count} values)"), {
                count: distinct.size,
            });
        }
        return texts[0] || $gettext("Not set on any");
    };
    return {
        label: describe(drafts.map((draft) => draft.label)),
        summary: describe(drafts.map((draft) => draft.summary)),
        date: describe(drafts.map((draft) => draft.date)),
        rights: describe(drafts.map((draft) => draft.rights)),
        fields: Object.fromEntries(
            props.otherFields.map((field) => [
                field.id,
                describe(drafts.map((draft) => draft.fields[field.id])),
            ]),
        ),
        // Bulk edit doesn't show the page mode.
        pageMode: "",
    };
});

const isApplying = computed((): boolean => doneCount.value !== null);

const canApply = computed(
    (): boolean =>
        hasBulkValues(bulk.value) &&
        isValidDate(bulk.value.date) &&
        !isApplying.value,
);

const hasValues = computed((): boolean => hasBulkValues(bulk.value));

useHoldsLanguage(hasValues);

const applyLabel = computed((): string =>
    doneCount.value === null
        ? interpolate($gettext("Apply to %{count}"), { count: count.value })
        : interpolate($gettext("Applying %{done} of %{count}…"), {
              done: doneCount.value,
              count: count.value,
          }),
);

function requestApply(): void {
    confirm.require({
        header: interpolate(
            $ngettext(
                "Change %{count} image?",
                "Change %{count} images?",
                count.value,
            ),
            { count: count.value },
        ),
        message: $gettext(
            "The fields you filled in replace each image's own values. Fields left blank don't change.",
        ),
        icon: "pi pi-exclamation-triangle",
        rejectProps: {
            label: $gettext("Cancel"),
            severity: "secondary",
            variant: "outlined",
        },
        acceptProps: { label: $gettext("Change them") },
        accept: () => apply(),
    });
}

async function apply(): Promise<void> {
    doneCount.value = 0;
    const result = await applyBulkEdit(
        props.serviceId,
        props.images,
        props.fieldValues,
        props.otherFields,
        bulk.value,
        editingLanguage.value,
        {
            onImageSaved: (image) => emit(IMAGE_SAVED_EVENT, { image }),
            onFieldValueSaved: (imageId, fieldId, value) =>
                emit(FIELD_VALUE_SAVED_EVENT, { imageId, fieldId, value }),
        },
        (done) => {
            doneCount.value = done;
        },
    );
    doneCount.value = null;
    if (result.failedCount === 0) {
        bulk.value = EMPTY_DRAFT;
        toast.add({
            severity: "success",
            summary:
                result.changedCount > 0
                    ? interpolate(
                          $ngettext(
                              "Changed %{count} image",
                              "Changed %{count} images",
                              result.changedCount,
                          ),
                          { count: result.changedCount },
                      )
                    : $gettext("These images already had those values"),
            life: TOAST_LIFE_MS,
        });
        return;
    }
    toast.add({
        severity: "error",
        summary: interpolate(
            $ngettext(
                "%{count} image wasn't changed",
                "%{count} images weren't changed",
                result.failedCount,
            ),
            { count: result.failedCount },
        ),
        detail: result.reasons.join(" "),
        life: TOAST_LIFE_MS,
    });
}
</script>

<template>
    <section
        class="bulk-edit-panel"
        :aria-label="$gettext('Edit images together')"
    >
        <h2>
            {{
                interpolate(
                    $ngettext(
                        "Edit %{count} image",
                        "Edit %{count} images together",
                        count,
                    ),
                    { count },
                )
            }}
        </h2>
        <p class="intro">
            {{ $gettext("Blank fields keep each image's own value.") }}
        </p>
        <ImageFieldsForm
            v-model:draft="bulk"
            :id-prefix="FORM_ID"
            :other-fields="props.otherFields"
            :placeholders="placeholders"
        />
        <div class="actions">
            <Button
                :label="applyLabel"
                :disabled="!canApply"
                :loading="isApplying"
                @click="requestApply"
            />
            <LaterFeature :message="laterFeatures.contentState">
                <Button
                    variant="outlined"
                    :label="$gettext('Open in a IIIF viewer')"
                    :disabled="true"
                />
            </LaterFeature>
        </div>
    </section>
</template>

<style scoped>
.bulk-edit-panel {
    display: flex;
    flex-direction: column;
    gap: 1.2rem;
}

.bulk-edit-panel h2 {
    font-size: 1.5rem;
}

.bulk-edit-panel .intro {
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}

.bulk-edit-panel .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.8rem;
}
</style>

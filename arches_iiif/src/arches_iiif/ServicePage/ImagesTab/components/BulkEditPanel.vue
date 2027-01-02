<script setup lang="ts">
import { computed, ref } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import { useConfirm } from "openvue/useconfirm";
import { useToast } from "openvue/usetoast";

import ImageFieldsForm from "@/arches_iiif/ServicePage/components/ImageFieldsForm.vue";

import {
    EMPTY_DRAFT,
    draftFromImage,
    hasBulkValues,
    isValidDate,
} from "@/arches_iiif/ServicePage/image-drafts.ts";
import { applyBulkEdit } from "@/arches_iiif/ServicePage/image-edits.ts";
import { thumbnailUrl } from "@/arches_iiif/utils/iiif-image.ts";
import { textIn } from "@/arches_iiif/utils/language-map.ts";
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
const BACK_REQUESTED_EVENT = "back-requested" as const;
const IMAGE_UNSELECTED_EVENT = "image-unselected" as const;
const FORM_ID = "bulk-edit";
// The strip shows this many of the images; a count stands for the rest.
const MAX_THUMBNAILS = 8;
const THUMBNAIL_SIZE = 160;

interface ImageSavedEvent {
    image: ServiceImage;
}

interface ImageUnselectedEvent {
    imageId: string;
}

interface Thumbnail {
    id: string;
    position: number;
    url: string;
    removeLabel: string;
}

interface FieldValueSavedEvent {
    imageId: string;
    fieldId: string;
    value: LanguageMap;
}

// Gives the selected images the same values for the fields filled in here.
const props = withDefaults(
    defineProps<{
        serviceId: string;
        images: ServiceImage[];
        otherFields: OtherField[];
        fieldValues: Map<string, Map<string, LanguageMap>>;
        // The image open before bulk edit ("#5 Harbour wall"), to go back
        // to; empty when none was.
        backLabel?: string;
    }>(),
    { backLabel: "" },
);

const emit = defineEmits<{
    (event: typeof IMAGE_SAVED_EVENT, payload: ImageSavedEvent): void;
    (
        event: typeof FIELD_VALUE_SAVED_EVENT,
        payload: FieldValueSavedEvent,
    ): void;
    (event: typeof BACK_REQUESTED_EVENT): void;
    (event: typeof IMAGE_UNSELECTED_EVENT, payload: ImageUnselectedEvent): void;
}>();

const { $gettext, $ngettext, interpolate, current } = useGettext();
const { editingLanguage } = useService();
const confirm = useConfirm();
const toast = useToast();

const bulk = ref<ImageDraft>(EMPTY_DRAFT);
const doneCount = ref<number | null>(null);

const count = computed((): number => props.images.length);

// The images this panel changes, so it shows why it opened; ✕ takes one
// out of the selection.
const thumbnails = computed((): Thumbnail[] =>
    props.images.slice(0, MAX_THUMBNAILS).map((image) => ({
        id: image.id,
        position: image.position,
        url: thumbnailUrl(
            image.image_service_url,
            THUMBNAIL_SIZE,
            Math.max(image.width, image.height),
        ),
        removeLabel: interpolate($gettext("Leave out #%{position} %{name}"), {
            position: image.position,
            name: textIn(image.label, current) || image.file_name,
        }),
    })),
);

const moreCount = computed((): number =>
    Math.max(0, count.value - MAX_THUMBNAILS),
);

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

// Empties what has been filled in; nothing has been applied yet.
function clearValues(): void {
    bulk.value = EMPTY_DRAFT;
}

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
        <button
            v-if="props.backLabel"
            class="back"
            type="button"
            @click="emit(BACK_REQUESTED_EVENT)"
        >
            <i
                class="pi pi-chevron-left"
                aria-hidden="true"
            />
            <span>
                {{
                    interpolate($gettext("Back to %{image}"), {
                        image: props.backLabel,
                    })
                }}
            </span>
        </button>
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
        <ul
            class="thumbnails"
            :aria-label="$gettext('The images this changes')"
        >
            <li
                v-for="thumbnail in thumbnails"
                :key="thumbnail.id"
                class="thumbnail"
            >
                <img
                    :src="thumbnail.url"
                    alt=""
                />
                <span class="position">{{ thumbnail.position }}</span>
                <button
                    class="leave-out"
                    type="button"
                    :title="thumbnail.removeLabel"
                    :aria-label="thumbnail.removeLabel"
                    @click="
                        emit(IMAGE_UNSELECTED_EVENT, { imageId: thumbnail.id })
                    "
                >
                    <i
                        class="pi pi-times"
                        aria-hidden="true"
                    />
                </button>
            </li>
            <li
                v-if="moreCount > 0"
                class="more"
            >
                {{
                    interpolate($gettext("+%{count} more"), {
                        count: moreCount,
                    })
                }}
            </li>
        </ul>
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
            <Button
                class="cancel"
                severity="secondary"
                variant="outlined"
                :label="$gettext('Cancel')"
                :disabled="!hasValues || isApplying"
                @click="clearValues"
            />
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

.bulk-edit-panel .back {
    display: inline-flex;
    align-items: center;
    align-self: flex-start;
    gap: 0.4rem;
    padding: 0;
    border: 0;
    background: none;
    color: var(--p-primary-color);
    font: inherit;
    font-size: 1.3rem;
    font-weight: 600;
    cursor: pointer;
}

.bulk-edit-panel .back .pi {
    font-size: 1.1rem;
}

.bulk-edit-panel .thumbnails {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.6rem;
    padding: 0;
    margin: 0;
    list-style: none;
}

.bulk-edit-panel .thumbnail {
    position: relative;
    inline-size: 6.4rem;
    block-size: 4.8rem;
    border-radius: 0.3rem;
    background: var(--iiif-viewer-thumbnail-background);
    overflow: hidden;
}

.bulk-edit-panel .thumbnail img {
    inline-size: 100%;
    block-size: 100%;
    object-fit: cover;
}

.bulk-edit-panel .thumbnail .position {
    position: absolute;
    inset-block-start: 0.2rem;
    inset-inline-end: 0.2rem;
    padding: 0 0.4rem;
    border-radius: 0.2rem;
    background: var(--iiif-overlay-badge-background);
    color: var(--iiif-overlay-badge-color);
    font-size: 1rem;
    font-weight: 600;
}

.bulk-edit-panel .thumbnail .leave-out {
    position: absolute;
    inset-block-start: 0.2rem;
    inset-inline-start: 0.2rem;
    display: grid;
    place-items: center;
    inline-size: 1.8rem;
    block-size: 1.8rem;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: var(--iiif-overlay-light-background);
    color: var(--p-text-color);
    cursor: pointer;
}

.bulk-edit-panel .thumbnail .leave-out .pi {
    font-size: 0.9rem;
}

.bulk-edit-panel .more {
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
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

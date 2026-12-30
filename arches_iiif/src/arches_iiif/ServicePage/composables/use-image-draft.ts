import { computed, nextTick, ref } from "vue";
import { useGettext } from "vue3-gettext";

import { useToast } from "openvue/usetoast";

import {
    draftFromImage,
    isSameDraft,
    isValidDate,
} from "@/arches_iiif/ServicePage/image-drafts.ts";
import { saveImageDraft } from "@/arches_iiif/ServicePage/image-edits.ts";
import { shownLanguage } from "@/arches_iiif/utils/language-map.ts";

import type { ComputedRef, Ref } from "vue";

import type { SavedChanges } from "@/arches_iiif/ServicePage/image-edits.ts";
import type {
    ImageDraft,
    OtherField,
} from "@/arches_iiif/ServicePage/types.ts";
import type { LanguageMap, ServiceImage } from "@/arches_iiif/types.ts";

const TOAST_LIFE_MS = 6000;

// The image a panel edits: its props.
export interface DraftSource {
    serviceId: string;
    image: ServiceImage;
    otherFields: OtherField[];
    // The image's Other field values by field id.
    values: Map<string, LanguageMap> | undefined;
}

export interface ImageDraftEditing {
    draft: Ref<ImageDraft>;
    // The language each text field edits, by field.
    languages: ComputedRef<Record<string, string>>;
    isSaving: Ref<boolean>;
    isChanged: ComputedRef<boolean>;
    canSave: ComputedRef<boolean>;
    updateDraft: (changed: ImageDraft) => void;
    discard: () => void;
    // True when everything was saved; a failure is shown as a toast.
    save: () => Promise<boolean>;
}

// The draft an image panel edits, and saving it. The panel is keyed by
// image, so a new image starts a new draft.
export function useImageDraft(
    source: DraftSource,
    saved: SavedChanges,
): ImageDraftEditing {
    const { $gettext, current } = useGettext();
    const toast = useToast();

    const savedDraft = computed((): ImageDraft =>
        draftFromImage(
            source.image,
            source.values,
            source.otherFields,
            current,
        ),
    );
    const draft = ref<ImageDraft>(savedDraft.value);
    const isSaving = ref(false);

    // The language each text field edits: the one it shows (see
    // shownLanguage).
    const languages = computed((): Record<string, string> => ({
        label: shownLanguage(source.image.label, current),
        summary: shownLanguage(source.image.summary, current),
        ...Object.fromEntries(
            source.otherFields.map((field) => [
                field.id,
                shownLanguage(source.values?.get(field.id) ?? {}, current),
            ]),
        ),
    }));

    const isChanged = computed(
        (): boolean => !isSameDraft(draft.value, savedDraft.value),
    );

    const canSave = computed(
        (): boolean =>
            isChanged.value && isValidDate(draft.value.date) && !isSaving.value,
    );

    function updateDraft(changed: ImageDraft): void {
        draft.value = changed;
    }

    function discard(): void {
        draft.value = savedDraft.value;
    }

    async function save(): Promise<boolean> {
        isSaving.value = true;
        try {
            await saveImageDraft(
                source.serviceId,
                source.image,
                source.values,
                draft.value,
                current,
                saved,
            );
            // The parent passes the saved image back down on its next
            // render.
            await nextTick();
            draft.value = savedDraft.value;
            return true;
        } catch (caught) {
            toast.add({
                severity: "error",
                summary: $gettext("The changes weren't all saved"),
                detail:
                    caught instanceof Error ? caught.message : String(caught),
                life: TOAST_LIFE_MS,
            });
            return false;
        } finally {
            isSaving.value = false;
        }
    }

    return {
        draft,
        languages,
        isSaving,
        isChanged,
        canSave,
        updateDraft,
        discard,
        save,
    };
}

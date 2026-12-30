import { setFieldValue, updateServiceImage } from "@/arches_iiif/api.ts";
import {
    draftFromImage,
    fieldValueChanges,
    imageChanges,
    withBulkValues,
} from "@/arches_iiif/ServicePage/ImagesTab/image-drafts.ts";

import type { ImageDraft } from "@/arches_iiif/ServicePage/ImagesTab/types.ts";
import type { LanguageMap, ServiceImage } from "@/arches_iiif/types.ts";

// Told about each change as the server saves it, so the page can show it
// even if a later request fails.
export interface SavedChanges {
    onImageSaved: (image: ServiceImage) => void;
    onFieldValueSaved: (
        imageId: string,
        fieldId: string,
        value: LanguageMap,
    ) => void;
}

export interface BulkEditResult {
    changedCount: number;
    failedCount: number;
    // Why each failed image wasn't changed, without repeats.
    reasons: string[];
}

function reasonFor(caught: unknown): string {
    return caught instanceof Error ? caught.message : String(caught);
}

// Saves what the draft changes: the image's own fields in one request, then
// each changed Other field. Returns whether anything changed.
export async function saveImageDraft(
    serviceId: string,
    image: ServiceImage,
    values: Map<string, LanguageMap> | undefined,
    draft: ImageDraft,
    language: string,
    saved: SavedChanges,
): Promise<boolean> {
    const changes = imageChanges(image, draft, language);
    const valueChanges = fieldValueChanges(values, draft, language);
    if (Object.keys(changes).length > 0) {
        saved.onImageSaved(
            await updateServiceImage(serviceId, image.id, changes),
        );
    }
    for (const { fieldId, value } of valueChanges) {
        await setFieldValue(serviceId, fieldId, value, { image: image.id });
        saved.onFieldValueSaved(image.id, fieldId, value);
    }
    return Object.keys(changes).length > 0 || valueChanges.length > 0;
}

// Gives every image the bulk form's filled-in fields, one image at a time.
// An image that fails doesn't stop the rest.
export async function applyBulkEdit(
    serviceId: string,
    images: ServiceImage[],
    fieldValues: Map<string, Map<string, LanguageMap>>,
    // The service's Other fields for images.
    fields: { id: string }[],
    bulk: ImageDraft,
    language: string,
    saved: SavedChanges,
    onProgress: (doneCount: number) => void,
): Promise<BulkEditResult> {
    const reasons = new Set<string>();
    let changedCount = 0;
    let failedCount = 0;
    for (const [index, image] of images.entries()) {
        const values = fieldValues.get(image.id);
        const draft = withBulkValues(
            draftFromImage(image, values, fields, language),
            bulk,
        );
        try {
            if (
                await saveImageDraft(
                    serviceId,
                    image,
                    values,
                    draft,
                    language,
                    saved,
                )
            ) {
                changedCount += 1;
            }
        } catch (caught) {
            failedCount += 1;
            reasons.add(reasonFor(caught));
        }
        onProgress(index + 1);
    }
    return { changedCount, failedCount, reasons: [...reasons] };
}

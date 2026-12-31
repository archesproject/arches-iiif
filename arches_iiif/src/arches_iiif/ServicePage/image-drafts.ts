import {
    pageModeOf,
    withPageMode,
} from "@/arches_iiif/ServicePage/page-modes.ts";
import {
    editableText,
    withEditedText,
} from "@/arches_iiif/utils/language-map.ts";
import {
    summaryForEditing,
    summaryForSaving,
} from "@/arches_iiif/utils/summary-html.ts";

import type {
    FieldValueChange,
    ImageDraft,
} from "@/arches_iiif/ServicePage/types.ts";
import type {
    LanguageMap,
    ServiceImage,
    ServiceImageChanges,
} from "@/arches_iiif/types.ts";

// A year, a year and month, or a full date.
const DATE_PATTERN = /^\d{4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?)?$/;
const START_OF_YEAR = "-01-01";
const START_OF_MONTH = "-01";
const MIDNIGHT_UTC = "T00:00:00Z";
const DATE_LENGTH = "YYYY-MM-DD".length;
// Ends in "Z" or an offset such as "-06:00".
const HAS_TIME_ZONE = /(Z|[+-]\d\d:\d\d)$/i;

export const EMPTY_DRAFT: ImageDraft = {
    label: "",
    summary: "",
    date: "",
    rights: "",
    fields: {},
    pageMode: "",
};

// The date part of a navDate, in UTC, as the Date field shows it. The API
// gives times in the site's time zone when Django's USE_TZ is on, and
// without a zone when it is off.
export function dateText(navDate: string | null): string {
    if (!navDate) {
        return "";
    }
    const utc = HAS_TIME_ZONE.test(navDate)
        ? new Date(navDate).toISOString()
        : navDate;
    return utc.slice(0, DATE_LENGTH);
}

export function isValidDate(text: string): boolean {
    const trimmed = text.trim();
    return trimmed === "" || DATE_PATTERN.test(trimmed);
}

// The navDate for a valid Date field: the start of the year, month or day,
// in UTC. Null when the field is blank.
export function navDateFromText(text: string): string | null {
    const trimmed = text.trim();
    if (!trimmed) {
        return null;
    }
    const [year, month, day] = trimmed.split("-");
    if (!month) {
        return year + START_OF_YEAR + MIDNIGHT_UTC;
    }
    if (!day) {
        return `${year}-${month}${START_OF_MONTH}${MIDNIGHT_UTC}`;
    }
    return trimmed + MIDNIGHT_UTC;
}

// What the panel's fields show for an image: the text in the user's
// language (or what stands in for it), and each Other field's value.
export function draftFromImage(
    image: ServiceImage,
    values: Map<string, LanguageMap> | undefined,
    // The service's Other fields for images.
    fields: { id: string }[],
    language: string,
): ImageDraft {
    return {
        label: editableText(image.label, language),
        summary: summaryForEditing(editableText(image.summary, language)),
        date: dateText(image.nav_date),
        rights: image.rights,
        fields: Object.fromEntries(
            fields.map((field) => [
                field.id,
                editableText(values?.get(field.id) ?? {}, language),
            ]),
        ),
        pageMode: pageModeOf(image.behavior),
    };
}

// The draft with every field the bulk form filled in; blank bulk fields keep
// the image's own value. Bulk edit leaves the page mode alone.
export function withBulkValues(
    draft: ImageDraft,
    bulk: ImageDraft,
): ImageDraft {
    const pick = (own: string, shared: string): string =>
        shared.trim() ? shared : own;
    return {
        label: pick(draft.label, bulk.label),
        summary: pick(draft.summary, bulk.summary),
        date: pick(draft.date, bulk.date),
        rights: pick(draft.rights, bulk.rights),
        fields: Object.fromEntries(
            Object.entries(draft.fields).map(([fieldId, own]) => [
                fieldId,
                pick(own, bulk.fields[fieldId] ?? ""),
            ]),
        ),
        pageMode: draft.pageMode,
    };
}

export function hasBulkValues(bulk: ImageDraft): boolean {
    return [
        bulk.label,
        bulk.summary,
        bulk.date,
        bulk.rights,
        ...Object.values(bulk.fields),
    ].some((text) => text.trim() !== "");
}

export function isSameDraft(first: ImageDraft, second: ImageDraft): boolean {
    return JSON.stringify(first) === JSON.stringify(second);
}

// The image's own fields that the draft changes, for a PATCH.
export function imageChanges(
    image: ServiceImage,
    draft: ImageDraft,
    language: string,
): ServiceImageChanges {
    const changes: ServiceImageChanges = {};
    if (draft.label.trim() !== editableText(image.label, language)) {
        changes.label = withEditedText(image.label, language, draft.label);
    }
    if (
        draft.summary.trim() !==
        summaryForEditing(editableText(image.summary, language))
    ) {
        changes.summary = withEditedText(
            image.summary,
            language,
            summaryForSaving(draft.summary),
        );
    }
    if (draft.date.trim() !== dateText(image.nav_date)) {
        changes.nav_date = navDateFromText(draft.date);
    }
    if (draft.rights !== image.rights) {
        changes.rights = draft.rights;
    }
    if (draft.pageMode !== pageModeOf(image.behavior)) {
        changes.behavior = withPageMode(image.behavior, draft.pageMode);
    }
    return changes;
}

// The Other field values the draft changes; an empty map removes a value.
export function fieldValueChanges(
    values: Map<string, LanguageMap> | undefined,
    draft: ImageDraft,
    language: string,
): FieldValueChange[] {
    return Object.entries(draft.fields).flatMap(([fieldId, text]) => {
        const current = values?.get(fieldId) ?? {};
        return text.trim() === editableText(current, language)
            ? []
            : [{ fieldId, value: withEditedText(current, language, text) }];
    });
}

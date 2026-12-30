import type { LanguageMap, ServiceImage } from "@/arches_iiif/types.ts";

// The Images tab's layout follows the number of images in the service
// (docs/design, "Size bands").
export type SizeBand = "one" | "few" | "some" | "many";

export interface BandLayout {
    // Narrowest card; the grid fits as many columns as it can.
    cardMinWidth: string;
    aspectRatio: string;
    // Thumbnails are requested to fit a square of this many pixels.
    thumbnailSize: number;
    // Images per page, or null for every image on one page.
    pageSize: number | null;
    canDrag: boolean;
    hasToolbar: boolean;
}

// A field an image should have: one of the descriptive fields every image
// has, or an Other field set up for the service's images.
export interface MetadataField {
    key: string;
    label: string;
    // Shown on a card that lacks it, such as "No label".
    missingBadge: string;
    isMissing: (image: ServiceImage) => boolean;
}

export interface ImageFilters {
    search: string;
    missingKey: string | null;
    sectionId: string | null;
    // Only these images (the ones just added), or null for all.
    onlyIds: Set<string> | null;
}

export interface MissingChip {
    key: string;
    label: string;
    count: number;
}

export interface SectionOption {
    value: string;
    label: string;
}

// What the side panel's fields hold for an image, as text. The bulk form uses
// the same shape, with blank fields left alone.
export interface ImageDraft {
    label: string;
    summary: string;
    // A year, year-month or full date; blank for none.
    date: string;
    // A rights statement URI, or blank.
    rights: string;
    // Other field values by field id.
    fields: Record<string, string>;
}

export interface FieldValueChange {
    fieldId: string;
    // An empty map removes the value.
    value: LanguageMap;
}

// An Other field for images, named for the side panel's forms.
export interface OtherField {
    id: string;
    label: string;
}

// One row of the Metadata coverage panel.
export interface CoverageRow {
    key: string;
    label: string;
    filledCount: number;
}

export type UploadState = "waiting" | "uploading" | "added" | "failed";

// A file in the Add images dialog.
export interface UploadRow {
    // Unique within the dialog, for the list's keys.
    key: number;
    file: File;
    state: UploadState;
    // The share of the file sent, from 0 to 1.
    sent: number;
    // Why it failed.
    reason: string;
}

// What the Add images dialog asks for every file it uploads.
export interface AddImagesRequest {
    // The position the first file goes after, or null for the end.
    afterPosition: number | null;
    labelsFromFileNames: boolean;
    // A rights statement URI, or blank.
    rights: string;
    // A year, year-month or full date; blank for none.
    date: string;
}

export interface AddedEvent {
    imageIds: string[];
    // Where they went: after this position, or null for the end.
    afterPosition: number | null;
}

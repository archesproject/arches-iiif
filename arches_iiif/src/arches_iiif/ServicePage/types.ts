import type { LanguageMap } from "@/arches_iiif/types.ts";

// The Images and Viewer tabs' layout follows the number of images in the service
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

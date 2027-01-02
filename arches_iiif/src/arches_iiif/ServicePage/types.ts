import type { PageMode } from "@/arches_iiif/ServicePage/page-modes.ts";
import type { LanguageMap, ServiceImage } from "@/arches_iiif/types.ts";

// The Images and Viewer tabs' layout follows the number of images in the service
// (docs/design, "Size bands").
export type SizeBand = "one" | "few" | "some" | "many";

export interface BandLayout {
    // Narrowest card; the grid fits as many columns as it can.
    cardMinWidth: string;
    aspectRatio: string;
    // Thumbnails are requested to fit a square of this many pixels.
    thumbnailSize: number;
    // Cards drawn at first, and added each time the grid is scrolled to its
    // end; null to draw every image at once.
    batchSize: number | null;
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
    // How the image shows in a two-page view.
    pageMode: PageMode;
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
    // Only the images no top-level section holds.
    outsideSections: boolean;
    // Only these images, or null for all, and why: the ones just added, or
    // the ones whose image server didn't answer the Publish tab's check.
    onlyIds: Set<string> | null;
    onlyReason: "added" | "not-responding";
}

// Stepping to the image before or after the one an image panel shows, in the
// order the Images tab's grid shows them.
export interface StepRequestedEvent {
    direction: "previous" | "next";
}

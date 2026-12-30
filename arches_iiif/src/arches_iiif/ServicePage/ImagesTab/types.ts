import type { ServiceImage } from "@/arches_iiif/types.ts";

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

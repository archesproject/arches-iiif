import type { BandLayout, SizeBand } from "@/arches_iiif/ServicePage/types.ts";

const FEW_IMAGES_MAX = 12;
const SOME_IMAGES_MAX = 60;

export const BAND_LAYOUTS: Record<SizeBand, BandLayout> = {
    one: {
        cardMinWidth: "30rem",
        aspectRatio: "4 / 3",
        thumbnailSize: 600,
        batchSize: null,
        canDrag: false,
        hasToolbar: false,
    },
    few: {
        cardMinWidth: "22rem",
        aspectRatio: "4 / 3",
        thumbnailSize: 440,
        batchSize: null,
        canDrag: true,
        hasToolbar: false,
    },
    some: {
        cardMinWidth: "14rem",
        aspectRatio: "4 / 3",
        thumbnailSize: 280,
        batchSize: null,
        canDrag: true,
        hasToolbar: true,
    },
    // Large services are mostly pages of books and ledgers, so their cards
    // are portrait. Their grid draws more cards as it is scrolled, and they
    // are ordered with Move to… rather than by dragging.
    many: {
        cardMinWidth: "11.2rem",
        aspectRatio: "3 / 4",
        thumbnailSize: 240,
        batchSize: 48,
        canDrag: false,
        hasToolbar: true,
    },
};

// An empty service uses the "one" layout, which offers to add images.
export function sizeBand(imageCount: number): SizeBand {
    if (imageCount <= 1) {
        return "one";
    }
    if (imageCount <= FEW_IMAGES_MAX) {
        return "few";
    }
    return imageCount <= SOME_IMAGES_MAX ? "some" : "many";
}

// Services of 1–12 images open on the Viewer tab. Empty services and larger
// ones open on Images, where images are added, searched and filtered.
export function opensOnViewer(imageCount: number): boolean {
    return imageCount >= 1 && imageCount <= FEW_IMAGES_MAX;
}

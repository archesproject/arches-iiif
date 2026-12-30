import type {
    BandLayout,
    SizeBand,
} from "@/arches_iiif/ServicePage/ImagesTab/types.ts";

const FEW_IMAGES_MAX = 12;
const SOME_IMAGES_MAX = 60;

export const BAND_LAYOUTS: Record<SizeBand, BandLayout> = {
    one: {
        cardMinWidth: "30rem",
        aspectRatio: "4 / 3",
        thumbnailSize: 600,
        pageSize: null,
        canDrag: false,
        hasToolbar: false,
    },
    few: {
        cardMinWidth: "22rem",
        aspectRatio: "4 / 3",
        thumbnailSize: 440,
        pageSize: null,
        canDrag: true,
        hasToolbar: false,
    },
    some: {
        cardMinWidth: "14rem",
        aspectRatio: "4 / 3",
        thumbnailSize: 280,
        pageSize: null,
        canDrag: true,
        hasToolbar: true,
    },
    // Large services are mostly pages of books and ledgers, so their cards
    // are portrait. They are ordered with Move to… rather than by dragging
    // across pages.
    many: {
        cardMinWidth: "11.2rem",
        aspectRatio: "3 / 4",
        thumbnailSize: 240,
        pageSize: 24,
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

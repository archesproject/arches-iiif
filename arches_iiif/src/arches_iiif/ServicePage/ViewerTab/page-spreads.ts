import type { ServiceImage } from "@/arches_iiif/types.ts";

// IIIF behaviors that keep an image out of a two-page spread: one that isn't
// a page (a colour chart, say), and one that is already two pages.
const NON_PAGED = "non-paged";
const FACING_PAGES = "facing-pages";

// The images a two-page view shows together, in order, as IIIF viewers pair
// a paged service: the first page on its own (the front cover), then 2–3,
// 4–5 and so on. Non-paged and facing-pages images stand alone; a page left
// without a partner before one does, or at the end, does too.
export function pageSpreads(images: ServiceImage[]): ServiceImage[][] {
    const spreads: ServiceImage[][] = [];
    let isFirstPage = true;
    let waiting: ServiceImage | null = null;
    for (const image of images) {
        const isPage = !image.behavior.includes(NON_PAGED);
        if (!isPage || image.behavior.includes(FACING_PAGES)) {
            if (waiting) {
                spreads.push([waiting]);
                waiting = null;
            }
            spreads.push([image]);
            isFirstPage = isFirstPage && !isPage;
        } else if (isFirstPage) {
            spreads.push([image]);
            isFirstPage = false;
        } else if (waiting) {
            spreads.push([waiting, image]);
            waiting = null;
        } else {
            waiting = image;
        }
    }
    if (waiting) {
        spreads.push([waiting]);
    }
    return spreads;
}

// The spread the image is in: it alone when it is in none.
export function spreadWith(
    spreads: ServiceImage[][],
    image: ServiceImage,
): ServiceImage[] {
    return (
        spreads.find((spread) =>
            spread.some((page) => page.id === image.id),
        ) ?? [image]
    );
}

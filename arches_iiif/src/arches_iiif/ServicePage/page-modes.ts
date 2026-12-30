import type { Service } from "@/arches_iiif/types.ts";

// The service behavior that makes its images the pages of a book.
export const PAGED = "paged";

// How an image shows in a two-page view: as a page (no behavior of its
// own), on its own because it isn't a page, or on its own because it
// already shows two pages.
export type PageMode = "" | "non-paged" | "facing-pages";

const PAGE_MODE_BEHAVIORS: string[] = ["non-paged", "facing-pages"];

export function isPagedService(service: Service | null): boolean {
    return service?.behavior.includes(PAGED) ?? false;
}

// The page mode an image's behaviors give.
export function pageModeOf(behavior: string[]): PageMode {
    return (behavior.find((name) => PAGE_MODE_BEHAVIORS.includes(name)) ??
        "") as PageMode;
}

// The image's behaviors with the page mode set, keeping any others.
export function withPageMode(behavior: string[], mode: PageMode): string[] {
    const others = behavior.filter(
        (name) => !PAGE_MODE_BEHAVIORS.includes(name),
    );
    return mode ? [...others, mode] : others;
}

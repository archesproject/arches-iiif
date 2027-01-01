import { stripThumbnailUrl } from "@/arches_iiif/ServicePage/ViewerTab/strip-thumbnails.ts";
import { infoUrl } from "@/arches_iiif/utils/iiif-image.ts";

import type { ServiceImage } from "@/arches_iiif/types.ts";

type PreloadedImage = Pick<
    ServiceImage,
    "image_service_url" | "width" | "height"
>;

export interface ImagePreload {
    // Fetches what the viewer starts an image from, so it shows at once.
    preload: (images: PreloadedImage[]) => void;
}

// Loads the next image's thumbnail, which the viewer shows while tiles
// load, and its info.json, into the browser's cache. Each image once.
export function useImagePreload(): ImagePreload {
    const done = new Set<string>();

    function preload(images: PreloadedImage[]): void {
        for (const image of images) {
            const url = image.image_service_url;
            if (done.has(url)) {
                continue;
            }
            done.add(url);
            new Image().src = stripThumbnailUrl(image);
            // Fetched as OpenSeadragon fetches it, so the cached copy is
            // used. A failure only means the viewer fetches it itself.
            fetch(infoUrl(url), { mode: "cors", credentials: "omit" }).catch(
                () => undefined,
            );
        }
    }

    return { preload };
}

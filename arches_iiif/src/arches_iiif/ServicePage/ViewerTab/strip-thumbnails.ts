import { thumbnailUrl } from "@/arches_iiif/utils/iiif-image.ts";

import type { ServiceImage } from "@/arches_iiif/types.ts";

// Twice the strip's largest thumbnail, for sharp thumbnails on
// high-density screens.
export const STRIP_THUMBNAIL_SIZE = 128;

// The strip's thumbnail of an image. The deep-zoom viewer shows the same
// one while the image's tiles load, so the browser has it already.
export function stripThumbnailUrl(
    image: Pick<ServiceImage, "image_service_url" | "width" | "height">,
): string {
    return thumbnailUrl(
        image.image_service_url,
        STRIP_THUMBNAIL_SIZE,
        Math.max(image.width, image.height),
    );
}

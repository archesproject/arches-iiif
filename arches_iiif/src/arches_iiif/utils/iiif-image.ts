// URLs for images from a IIIF Image API service (version 2 or 3).

const QUALITY_AND_FORMAT = "0/default.jpg";

// The whole image, scaled to fit inside a square of `size` pixels.
// "!w,h" means the same in Image API 2 and 3. Given the image's longest
// side, a smaller image is asked for at its own size: servers may refuse
// to scale up (Cantaloupe answers 403).
export function thumbnailUrl(
    imageServiceUrl: string,
    size: number,
    longestSide = 0,
): string {
    const base = imageServiceUrl.replace(/\/+$/, "");
    const fitted = longestSide > 0 ? Math.min(size, longestSide) : size;
    return `${base}/full/!${fitted},${fitted}/${QUALITY_AND_FORMAT}`;
}

// The image's description (info.json), which deep-zoom viewers start from.
export function infoUrl(imageServiceUrl: string): string {
    return `${imageServiceUrl.replace(/\/+$/, "")}/info.json`;
}

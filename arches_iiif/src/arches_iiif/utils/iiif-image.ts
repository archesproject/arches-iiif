// URLs for images from a IIIF Image API service (version 2 or 3).

const QUALITY_AND_FORMAT = "0/default.jpg";

// The whole image, scaled to fit inside a square of `size` pixels.
// "!w,h" means the same in Image API 2 and 3.
export function thumbnailUrl(imageServiceUrl: string, size: number): string {
    const base = imageServiceUrl.replace(/\/+$/, "");
    return `${base}/full/!${size},${size}/${QUALITY_AND_FORMAT}`;
}

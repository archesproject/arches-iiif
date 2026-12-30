// The service-level properties of the manifest a service makes, as
// build_v3() in arches_iiif/manifests.py writes them, for the Details tab
// to show beside its fields. The images ("items") and sections
// ("structures") are left out.

import type {
    LanguageMap,
    Service,
    ServiceImage,
} from "@/arches_iiif/types.ts";

const THUMBNAIL_SIZE = "!300,300";
const LEFT_TO_RIGHT = "left-to-right";
const IMAGE_2_PATH = "/iiif/2/";

export interface MetadataEntry {
    label: LanguageMap;
    value: LanguageMap;
}

function hasText(value: LanguageMap): boolean {
    return Object.values(value).some((strings) => strings.length > 0);
}

// Languages with no strings dropped; IIIF wants at least one per language.
function languageMap(value: LanguageMap, fallback = ""): LanguageMap {
    const cleaned = Object.fromEntries(
        Object.entries(value).filter(([, strings]) => strings.length > 0),
    );
    return Object.keys(cleaned).length > 0 ? cleaned : { none: [fallback] };
}

// The image's IIIF Image service, read from its URL as api_version() does
// for an image without a server.
function imageService(image: ServiceImage): Record<string, unknown> {
    return image.image_service_url.includes(IMAGE_2_PATH)
        ? {
              "@id": image.image_service_url,
              "@type": "ImageService2",
              profile: "level2",
          }
        : {
              id: image.image_service_url,
              type: "ImageService3",
              profile: "level2",
          };
}

function thumbnail(image: ServiceImage): Record<string, unknown>[] {
    const base = image.image_service_url.replace(/\/+$/, "");
    return [
        {
            id: `${base}/full/${THUMBNAIL_SIZE}/0/default.jpg`,
            type: "Image",
            format: "image/jpeg",
            service: [imageService(image)],
        },
    ];
}

export function manifestPreview(
    service: Service,
    images: ServiceImage[],
    metadata: MetadataEntry[],
): Record<string, unknown> {
    const manifest: Record<string, unknown> = {
        type: "Manifest",
        label: languageMap(service.label),
    };
    if (hasText(service.summary)) {
        manifest.summary = languageMap(service.summary);
    }
    const filled = metadata.filter((entry) => hasText(entry.value));
    if (filled.length > 0) {
        manifest.metadata = filled.map((entry) => ({
            label: languageMap(entry.label),
            value: languageMap(entry.value),
        }));
    }
    if (service.required_statement) {
        manifest.requiredStatement = {
            label: languageMap(service.required_statement.label),
            value: languageMap(service.required_statement.value),
        };
    }
    if (service.rights) {
        manifest.rights = service.rights;
    }
    if (service.behavior.length > 0) {
        manifest.behavior = service.behavior;
    }
    if (service.viewing_direction !== LEFT_TO_RIGHT) {
        manifest.viewingDirection = service.viewing_direction;
    }
    // The service's own provider, else the site's, as build_v3() writes it.
    const provider = service.provider ?? service.site_provider;
    if (provider) {
        manifest.provider = provider;
    }
    const cover =
        images.find((image) => image.id === service.thumbnail_image) ??
        images[0];
    if (cover) {
        manifest.thumbnail = thumbnail(cover);
    }
    const start = images.find((image) => image.id === service.start_image);
    if (start) {
        manifest.start = { id: start.canvas_id, type: "Canvas" };
    }
    return manifest;
}

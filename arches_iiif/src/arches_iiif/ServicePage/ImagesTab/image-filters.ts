import type {
    ImageFilters,
    MetadataField,
} from "@/arches_iiif/ServicePage/ImagesTab/types.ts";
import type { Section, ServiceImage } from "@/arches_iiif/types.ts";

// Label and summary in every language, and the file name, in lower case.
function searchableText(image: ServiceImage): string {
    return [
        ...Object.values(image.label).flat(),
        ...Object.values(image.summary).flat(),
        image.file_name,
    ]
        .join("\n")
        .toLowerCase();
}

export function filterImages(
    images: ServiceImage[],
    filters: ImageFilters,
    fields: MetadataField[],
    sections: Section[],
): ServiceImage[] {
    const search = filters.search.trim().toLowerCase();
    const missingField = fields.find(
        (field) => field.key === filters.missingKey,
    );
    const section = sections.find(
        (candidate) => candidate.id === filters.sectionId,
    );
    return images.filter(
        (image) =>
            (!filters.onlyIds || filters.onlyIds.has(image.id)) &&
            (!search || searchableText(image).includes(search)) &&
            (!missingField || missingField.isMissing(image)) &&
            (!section ||
                (image.position >= section.first_position &&
                    image.position <= section.last_position)),
    );
}

export function countMissing(
    images: ServiceImage[],
    field: MetadataField,
): number {
    return images.filter((image) => field.isMissing(image)).length;
}

export function countComplete(
    images: ServiceImage[],
    fields: MetadataField[],
): number {
    return images.filter((image) =>
        fields.every((field) => !field.isMissing(image)),
    ).length;
}

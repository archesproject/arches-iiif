import type {
    ImageFilters,
    MetadataField,
} from "@/arches_iiif/ServicePage/types.ts";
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

// The filters a service starts with: none.
export function noFilters(): ImageFilters {
    return {
        search: "",
        missingKey: null,
        sectionId: null,
        outsideSections: false,
        onlyIds: null,
        onlyReason: "added",
    };
}

export function isFiltering(filters: ImageFilters): boolean {
    return (
        filters.search.trim() !== "" ||
        filters.missingKey !== null ||
        filters.sectionId !== null ||
        filters.outsideSections ||
        filters.onlyIds !== null
    );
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
    const topLevel = sections.filter((each) => each.parent === null);
    return images.filter(
        (image) =>
            (!filters.onlyIds || filters.onlyIds.has(image.id)) &&
            (!search || searchableText(image).includes(search)) &&
            (!missingField || missingField.isMissing(image)) &&
            (!section ||
                (image.position >= section.first_position &&
                    image.position <= section.last_position)) &&
            (!filters.outsideSections ||
                !topLevel.some(
                    (each) =>
                        image.position >= each.first_position &&
                        image.position <= each.last_position,
                )),
    );
}

export function countMissing(
    images: ServiceImage[],
    field: MetadataField,
): number {
    return images.filter((image) => field.isMissing(image)).length;
}

// True when the image has every field it should have.
export function isComplete(
    image: ServiceImage,
    fields: MetadataField[],
): boolean {
    return fields.every((field) => !field.isMissing(image));
}

export function countComplete(
    images: ServiceImage[],
    fields: MetadataField[],
): number {
    return images.filter((image) => isComplete(image, fields)).length;
}

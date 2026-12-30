import Cookies from "js-cookie";

import { generateArchesURL } from "@/arches_vue_components/application";

import type {
    DeleteSectionChildren,
    FieldDefinition,
    FieldLevel,
    FieldValue,
    FieldValueFilter,
    FieldValueTarget,
    ImageServer,
    IndentResult,
    LanguageMap,
    NewSection,
    NewServiceImage,
    Page,
    PageRequest,
    Service,
    ServiceChanges,
    ServiceImage,
    ServiceNeighbours,
    ServiceImageChanges,
    Section,
    SectionChanges,
} from "@/arches_iiif/types.ts";

const URL_NAMES = {
    imageServers: "arches_iiif:api_image_servers",
    services: "arches_iiif:api_services",
    service: "arches_iiif:api_service",
    serviceNeighbours: "arches_iiif:api_service_neighbours",
    serviceImages: "arches_iiif:api_service_images",
    serviceImagesReorder: "arches_iiif:api_service_images_reorder",
    serviceImage: "arches_iiif:api_service_image",
    sections: "arches_iiif:api_service_sections",
    section: "arches_iiif:api_service_section",
    sectionIndent: "arches_iiif:api_service_section_indent",
    sectionOutdent: "arches_iiif:api_service_section_outdent",
    fields: "arches_iiif:api_service_fields",
    field: "arches_iiif:api_service_field",
    fieldValues: "arches_iiif:api_service_field_values",
} as const;

const HTTP_NO_CONTENT = 204;

// An API error with the server's message, ready to show to the user.
// `fields` holds per-field validation messages from a 400 response.
export class ApiError extends Error {
    readonly status: number;
    readonly fields: Record<string, string[]>;

    constructor(
        status: number,
        message: string,
        fields: Record<string, string[]> = {},
    ) {
        super(message);
        this.name = "ApiError";
        this.status = status;
        this.fields = fields;
    }
}

function pageQuery(
    page: PageRequest,
    extra: Record<string, string | undefined> = {},
): Record<string, string | number> {
    const query: Record<string, string | number> = {};
    for (const [key, value] of Object.entries(extra)) {
        if (value !== undefined) {
            query[key] = value;
        }
    }
    if (page.limit !== undefined) {
        query.limit = page.limit;
    }
    if (page.offset !== undefined) {
        query.offset = page.offset;
    }
    return query;
}

async function toApiError(response: Response): Promise<ApiError> {
    let body: unknown;
    try {
        body = await response.json();
    } catch {
        return new ApiError(response.status, response.statusText);
    }
    if (body && typeof body === "object" && "detail" in body) {
        return new ApiError(response.status, String(body.detail));
    }
    if (body && typeof body === "object") {
        const fields = body as Record<string, string[]>;
        const firstMessage = Object.values(fields).flat()[0];
        return new ApiError(
            response.status,
            firstMessage ?? response.statusText,
            fields,
        );
    }
    return new ApiError(response.status, response.statusText);
}

async function request<Result>(
    url: string,
    method: string = "GET",
    body?: unknown,
): Promise<Result> {
    const headers: Record<string, string> = {};
    if (method !== "GET") {
        headers["X-CSRFToken"] = Cookies.get("csrftoken") || "";
    }
    if (body !== undefined) {
        headers["Content-Type"] = "application/json";
    }
    const response = await fetch(url, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!response.ok) {
        throw await toApiError(response);
    }
    if (response.status === HTTP_NO_CONTENT) {
        return undefined as Result;
    }
    return (await response.json()) as Result;
}

export function fetchImageServers(): Promise<ImageServer[]> {
    return request(generateArchesURL(URL_NAMES.imageServers));
}

export function fetchServices(
    page: PageRequest = {},
    search: string = "",
): Promise<Page<Service>> {
    const query = pageQuery(page, search ? { search } : {});
    return request(generateArchesURL(URL_NAMES.services, {}, query));
}

export function fetchService(serviceId: string): Promise<Service> {
    return request(generateArchesURL(URL_NAMES.service, { pk: serviceId }));
}

export function fetchServiceNeighbours(
    serviceId: string,
): Promise<ServiceNeighbours> {
    return request(
        generateArchesURL(URL_NAMES.serviceNeighbours, { pk: serviceId }),
    );
}

export function createService(changes: ServiceChanges): Promise<Service> {
    return request(generateArchesURL(URL_NAMES.services), "POST", changes);
}

export function updateService(
    serviceId: string,
    changes: ServiceChanges,
): Promise<Service> {
    return request(
        generateArchesURL(URL_NAMES.service, { pk: serviceId }),
        "PATCH",
        changes,
    );
}

export function deleteService(serviceId: string): Promise<void> {
    return request(
        generateArchesURL(URL_NAMES.service, { pk: serviceId }),
        "DELETE",
    );
}

export function fetchServiceImages(
    serviceId: string,
    page: PageRequest = {},
): Promise<Page<ServiceImage>> {
    return request(
        generateArchesURL(
            URL_NAMES.serviceImages,
            { service_id: serviceId },
            pageQuery(page),
        ),
    );
}

export function createServiceImage(
    serviceId: string,
    image: NewServiceImage,
): Promise<ServiceImage> {
    return request(
        generateArchesURL(URL_NAMES.serviceImages, { service_id: serviceId }),
        "POST",
        image,
    );
}

export function updateServiceImage(
    serviceId: string,
    imageId: string,
    changes: ServiceImageChanges,
): Promise<ServiceImage> {
    return request(
        generateArchesURL(URL_NAMES.serviceImage, {
            service_id: serviceId,
            pk: imageId,
        }),
        "PATCH",
        changes,
    );
}

export function deleteServiceImage(
    serviceId: string,
    imageId: string,
): Promise<void> {
    return request(
        generateArchesURL(URL_NAMES.serviceImage, {
            service_id: serviceId,
            pk: imageId,
        }),
        "DELETE",
    );
}

export function reorderServiceImages(
    serviceId: string,
    imageIds: string[],
): Promise<void> {
    return request(
        generateArchesURL(URL_NAMES.serviceImagesReorder, {
            service_id: serviceId,
        }),
        "POST",
        { image_ids: imageIds },
    );
}

function sectionUrl(serviceId: string, sectionId: string): string {
    return generateArchesURL(URL_NAMES.section, {
        service_id: serviceId,
        pk: sectionId,
    });
}

export function fetchSections(serviceId: string): Promise<Section[]> {
    return request(
        generateArchesURL(URL_NAMES.sections, { service_id: serviceId }),
    );
}

export function createSection(
    serviceId: string,
    section: NewSection,
): Promise<Section> {
    return request(
        generateArchesURL(URL_NAMES.sections, { service_id: serviceId }),
        "POST",
        section,
    );
}

export function updateSection(
    serviceId: string,
    sectionId: string,
    changes: SectionChanges,
): Promise<Section> {
    return request(sectionUrl(serviceId, sectionId), "PATCH", changes);
}

export function deleteSection(
    serviceId: string,
    sectionId: string,
    children: DeleteSectionChildren = "keep",
): Promise<void> {
    return request(
        generateArchesURL(
            URL_NAMES.section,
            { service_id: serviceId, pk: sectionId },
            { children },
        ),
        "DELETE",
    );
}

export function indentSection(
    serviceId: string,
    sectionId: string,
): Promise<IndentResult> {
    return request(
        generateArchesURL(URL_NAMES.sectionIndent, {
            service_id: serviceId,
            pk: sectionId,
        }),
        "POST",
    );
}

export function outdentSection(
    serviceId: string,
    sectionId: string,
): Promise<Section> {
    return request(
        generateArchesURL(URL_NAMES.sectionOutdent, {
            service_id: serviceId,
            pk: sectionId,
        }),
        "POST",
    );
}

export function fetchFields(serviceId: string): Promise<FieldDefinition[]> {
    return request(
        generateArchesURL(URL_NAMES.fields, { service_id: serviceId }),
    );
}

export function createField(
    serviceId: string,
    level: FieldLevel,
    label: LanguageMap,
): Promise<FieldDefinition> {
    return request(
        generateArchesURL(URL_NAMES.fields, { service_id: serviceId }),
        "POST",
        { level, label },
    );
}

export function renameField(
    serviceId: string,
    fieldId: string,
    label: LanguageMap,
): Promise<FieldDefinition> {
    return request(
        generateArchesURL(URL_NAMES.field, {
            service_id: serviceId,
            pk: fieldId,
        }),
        "PATCH",
        { label },
    );
}

export function deleteField(serviceId: string, fieldId: string): Promise<void> {
    return request(
        generateArchesURL(URL_NAMES.field, {
            service_id: serviceId,
            pk: fieldId,
        }),
        "DELETE",
    );
}

export function fetchFieldValues(
    serviceId: string,
    filter: FieldValueFilter = {},
    page: PageRequest = {},
): Promise<Page<FieldValue>> {
    return request(
        generateArchesURL(
            URL_NAMES.fieldValues,
            { service_id: serviceId },
            pageQuery(page, { ...filter }),
        ),
    );
}

// Sets one field's value for its target. An empty language map removes the
// value, and the promise then resolves to undefined.
export function setFieldValue(
    serviceId: string,
    fieldId: string,
    value: LanguageMap,
    target: FieldValueTarget = {},
): Promise<FieldValue | undefined> {
    return request(
        generateArchesURL(URL_NAMES.fieldValues, { service_id: serviceId }),
        "PUT",
        { definition: fieldId, value, ...target },
    );
}

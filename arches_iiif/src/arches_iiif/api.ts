import Cookies from "js-cookie";

import { generateArchesURL } from "@/arches_vue_components/application";

import type {
    ImageServer,
    NewServiceImage,
    Page,
    PageRequest,
    Service,
    ServiceChanges,
    ServiceImage,
    ServiceImageChanges,
} from "@/arches_iiif/types.ts";

const URL_NAMES = {
    imageServers: "arches_iiif:api_image_servers",
    services: "arches_iiif:api_services",
    service: "arches_iiif:api_service",
    serviceImages: "arches_iiif:api_service_images",
    serviceImagesReorder: "arches_iiif:api_service_images_reorder",
    serviceImage: "arches_iiif:api_service_image",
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
    extra: Record<string, string> = {},
): Record<string, string | number> {
    const query: Record<string, string | number> = { ...extra };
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

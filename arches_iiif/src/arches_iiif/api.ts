import Cookies from "js-cookie";

import { generateArchesURL } from "@/arches_vue_components/application";

import type {
    ArchesLanguage,
    BulkAction,
    BulkBatchResult,
    BulkSelection,
    BulkSummary,
    DeleteSectionChildren,
    FieldDefinition,
    FieldLevel,
    FieldValue,
    FieldValueFilter,
    FieldValueTarget,
    ImageServer,
    ImageServerChanges,
    ImageServerService,
    ImageAddressesAdded,
    ImageAddressesPreview,
    ImageAddressesRequest,
    ImageServerSetup,
    ImageUpload,
    IndentResult,
    LanguageMap,
    ManifestImagesAdded,
    ManifestImagesPreview,
    ManifestPreview,
    NewSection,
    PartnerMode,
    PartnerPreview,
    PartnerServiceCreated,
    NewServiceImage,
    Page,
    PageRequest,
    PublishChanges,
    PublishCheck,
    PublishedVersion,
    PublishedVersionDetail,
    ServerCheckInput,
    ServerCheckResult,
    Service,
    ServiceChanges,
    ServiceImage,
    ServiceNeighbours,
    ServiceImageChanges,
    Section,
    SectionChanges,
    SectionTreeEntry,
    ServiceFilters,
    ServiceOrder,
    SourceCheckResult,
} from "@/arches_iiif/types.ts";

const URL_NAMES = {
    imageServers: "arches_iiif:api_image_servers",
    imageServer: "arches_iiif:api_image_server",
    imageServerTest: "arches_iiif:api_image_server_test",
    imageServerServices: "arches_iiif:api_image_server_services",
    imageServerCheck: "arches_iiif:api_image_server_check",
    imageServerSetup: "arches_iiif:api_image_server_setup",
    // Arches core's list of the languages it has set up.
    languages: "arches:language",
    partnerServices: "arches_iiif:api_partner_services",
    partnerServiceCheck: "arches_iiif:api_partner_service_check",
    sourceCheck: "arches_iiif:api_service_source_check",
    sourceCopy: "arches_iiif:api_service_source_copy",
    services: "arches_iiif:api_services",
    servicesBulkCheck: "arches_iiif:api_services_bulk_check",
    servicesBulkAction: "arches_iiif:api_services_bulk_action",
    service: "arches_iiif:api_service",
    serviceNeighbours: "arches_iiif:api_service_neighbours",
    serviceImages: "arches_iiif:api_service_images",
    serviceImagesReorder: "arches_iiif:api_service_images_reorder",
    serviceImagesUpload: "arches_iiif:api_service_images_upload",
    serviceImagesFromUrls: "arches_iiif:api_service_images_from_urls",
    serviceImagesFromUrlsCheck:
        "arches_iiif:api_service_images_from_urls_check",
    serviceImagesFromManifest: "arches_iiif:api_service_images_from_manifest",
    serviceImagesFromManifestCheck:
        "arches_iiif:api_service_images_from_manifest_check",
    serviceImage: "arches_iiif:api_service_image",
    sections: "arches_iiif:api_service_sections",
    section: "arches_iiif:api_service_section",
    sectionIndent: "arches_iiif:api_service_section_indent",
    sectionOutdent: "arches_iiif:api_service_section_outdent",
    fields: "arches_iiif:api_service_fields",
    field: "arches_iiif:api_service_field",
    fieldValues: "arches_iiif:api_service_field_values",
    publish: "arches_iiif:api_service_publish",
    versions: "arches_iiif:api_service_versions",
    version: "arches_iiif:api_service_version",
    preview: "arches_iiif:api_service_preview",
    restore: "arches_iiif:api_service_version_restore",
    checks: "arches_iiif:api_service_checks",
    changes: "arches_iiif:api_service_changes",
} as const;

const HTTP_NO_CONTENT = 204;
const HTTP_CREATED = 201;
// The status of an ApiError for an upload that never got an answer (the
// connection failed or the upload was cancelled).
export const NO_RESPONSE = 0;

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

// An ApiError from an error response's parsed body (undefined when it
// wasn't JSON).
function errorFromBody(
    status: number,
    statusText: string,
    body: unknown,
): ApiError {
    if (body && typeof body === "object" && "detail" in body) {
        return new ApiError(status, String(body.detail));
    }
    if (body && typeof body === "object") {
        const fields = body as Record<string, string[]>;
        const firstMessage = Object.values(fields).flat()[0];
        return new ApiError(status, firstMessage ?? statusText, fields);
    }
    return new ApiError(status, statusText);
}

async function toApiError(response: Response): Promise<ApiError> {
    let body: unknown;
    try {
        body = await response.json();
    } catch {
        body = undefined;
    }
    return errorFromBody(response.status, response.statusText, body);
}

function parseJson(text: string): unknown {
    try {
        return JSON.parse(text);
    } catch {
        return undefined;
    }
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

// Told of every saved edit to a service's images, sections, fields or
// details, so the page can show that it has unpublished changes.
type ServiceEditedListener = (serviceId: string) => void;
const serviceEditedListeners = new Set<ServiceEditedListener>();

// Returns the function that stops listening.
export function onServiceEdited(listener: ServiceEditedListener): () => void {
    serviceEditedListeners.add(listener);
    return () => serviceEditedListeners.delete(listener);
}

function reportEdit(serviceId: string): void {
    for (const listener of serviceEditedListeners) {
        listener(serviceId);
    }
}

async function editRequest<Result>(
    serviceId: string,
    url: string,
    method: string,
    body?: unknown,
): Promise<Result> {
    const result = await request<Result>(url, method, body);
    reportEdit(serviceId);
    return result;
}

export function fetchImageServers(): Promise<ImageServer[]> {
    return request(generateArchesURL(URL_NAMES.imageServers));
}

// The services that use a server, a page at a time, each with how many of
// its images are there. search matches titles.
export function fetchServerServices(
    serverId: string,
    page: PageRequest = {},
    search: string = "",
    order: ServiceOrder = "title",
): Promise<Page<ImageServerService>> {
    const query = pageQuery(page, { search: search || undefined, order });
    return request(
        generateArchesURL(
            URL_NAMES.imageServerServices,
            { pk: serverId },
            query,
        ),
    );
}

// Needs the add permission. The first local server becomes the default.
export function createImageServer(
    changes: ImageServerChanges,
): Promise<ImageServer> {
    return request(generateArchesURL(URL_NAMES.imageServers), "POST", changes);
}

export function updateImageServer(
    serverId: string,
    changes: ImageServerChanges,
): Promise<ImageServer> {
    return request(
        generateArchesURL(URL_NAMES.imageServer, { pk: serverId }),
        "PATCH",
        changes,
    );
}

// Refused (409) while services use it.
export function deleteImageServer(serverId: string): Promise<void> {
    return request(
        generateArchesURL(URL_NAMES.imageServer, { pk: serverId }),
        "DELETE",
    );
}

// Tests a saved server's connection; the server comes back with the result.
export function testImageServer(serverId: string): Promise<ImageServer> {
    return request(
        generateArchesURL(URL_NAMES.imageServerTest, { pk: serverId }),
        "POST",
    );
}

// Tests a server before adding it. Nothing is saved.
export function checkImageServer(
    input: ServerCheckInput,
): Promise<ServerCheckResult> {
    return request(
        generateArchesURL(URL_NAMES.imageServerCheck),
        "POST",
        input,
    );
}

// What the user may do with servers, and a server found in settings.
export function fetchImageServerSetup(): Promise<ImageServerSetup> {
    return request(generateArchesURL(URL_NAMES.imageServerSetup));
}

// The languages Arches has set up, for choosing one to edit in.
export async function fetchLanguages(): Promise<ArchesLanguage[]> {
    const body = await request<{ languages: ArchesLanguage[] }>(
        generateArchesURL(URL_NAMES.languages),
    );
    return body.languages.map(({ code, name }) => ({ code, name }));
}

// Reads a partner's manifest (a URL or IIIF Content State) and says what
// adding it would give. Nothing is saved.
export function checkPartnerService(url: string): Promise<PartnerPreview> {
    return request(generateArchesURL(URL_NAMES.partnerServiceCheck), "POST", {
        url,
    });
}

// Adds a partner's manifest as a linked service or an editable copy.
export function addPartnerService(
    url: string,
    mode: PartnerMode,
): Promise<PartnerServiceCreated> {
    return request(generateArchesURL(URL_NAMES.partnerServices), "POST", {
        url,
        mode,
    });
}

// Says what each IIIF image address gives: its size, or why it can't be
// added.
export function checkImageAddresses(
    serviceId: string,
    urls: string[],
): Promise<ImageAddressesPreview> {
    return request(
        generateArchesURL(URL_NAMES.serviceImagesFromUrlsCheck, {
            service_id: serviceId,
        }),
        "POST",
        { urls },
    );
}

// Adds images to a service by their IIIF image addresses.
export function addImageAddresses(
    serviceId: string,
    images: ImageAddressesRequest,
): Promise<ImageAddressesAdded> {
    return editRequest(
        serviceId,
        generateArchesURL(URL_NAMES.serviceImagesFromUrls, {
            service_id: serviceId,
        }),
        "POST",
        images,
    );
}

// Lists another manifest's canvases, to choose which to add to a service.
export function checkManifestImages(
    serviceId: string,
    url: string,
): Promise<ManifestImagesPreview> {
    return request(
        generateArchesURL(URL_NAMES.serviceImagesFromManifestCheck, {
            service_id: serviceId,
        }),
        "POST",
        { url },
    );
}

// Adds canvases of another manifest (numbered from 1) to a service, after
// the image at afterPosition, or at the end when it is null.
export function addManifestImages(
    serviceId: string,
    url: string,
    canvases: number[],
    afterPosition: number | null,
): Promise<ManifestImagesAdded> {
    return editRequest(
        serviceId,
        generateArchesURL(URL_NAMES.serviceImagesFromManifest, {
            service_id: serviceId,
        }),
        "POST",
        { url, canvases, after_position: afterPosition },
    );
}

// Check now: reads a linked service's manifest again if it changed.
export function checkServiceSource(
    serviceId: string,
): Promise<SourceCheckResult> {
    return request(
        generateArchesURL(URL_NAMES.sourceCheck, { service_id: serviceId }),
        "POST",
    );
}

// Makes a linked service editable here; it stops following its partner.
export function copyServiceSource(serviceId: string): Promise<Service> {
    return editRequest(
        serviceId,
        generateArchesURL(URL_NAMES.sourceCopy, { service_id: serviceId }),
        "POST",
    );
}

// The library list's query parameters for its filters, leaving out those
// not set. The order isn't a filter.
export function filterParams(filters: ServiceFilters): Record<string, string> {
    const params: Record<string, string | undefined> = {
        search: filters.search || undefined,
        source: filters.source ?? undefined,
        status: filters.status ?? undefined,
        server: filters.server ?? undefined,
        edited_since: filters.editedSince ?? undefined,
    };
    return Object.fromEntries(
        Object.entries(params).filter(
            (entry): entry is [string, string] => entry[1] !== undefined,
        ),
    );
}

// A page of the library: all services, most recently edited first, unless
// filters say otherwise.
export function fetchServices(
    page: PageRequest = {},
    filters: ServiceFilters = {},
): Promise<Page<Service>> {
    const query = pageQuery(page, {
        ...filterParams(filters),
        order: filters.order,
    });
    return request(generateArchesURL(URL_NAMES.services, {}, query));
}

// What publishing or deleting the selected services would do. Nothing is
// changed.
export function checkBulkSelection(
    selection: BulkSelection,
): Promise<BulkSummary> {
    return request(
        generateArchesURL(URL_NAMES.servicesBulkCheck),
        "POST",
        selection,
    );
}

// Publishes or deletes a batch of services (at most BULK_BATCH_SIZE), each
// in turn; one that fails doesn't stop the others.
export const BULK_BATCH_SIZE = 25;

export function runBulkAction(
    action: BulkAction,
    ids: string[],
): Promise<BulkBatchResult> {
    return request(
        generateArchesURL(URL_NAMES.servicesBulkAction, { action }),
        "POST",
        { ids },
    );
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
    return editRequest(
        serviceId,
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
    return editRequest(
        serviceId,
        generateArchesURL(URL_NAMES.serviceImages, { service_id: serviceId }),
        "POST",
        image,
    );
}

// Uploads one image file to the service's image server and adds it to the
// service. onProgress gets the share of the file sent so far, from 0 to 1.
// Uses XMLHttpRequest, as fetch can't report upload progress.
export function uploadServiceImage(
    serviceId: string,
    file: File,
    upload: ImageUpload = {},
    onProgress: (sent: number) => void = () => {},
): Promise<ServiceImage> {
    const form = new FormData();
    form.append("file", file);
    for (const [key, value] of Object.entries(upload)) {
        if (value !== undefined && value !== null) {
            form.append(
                key,
                typeof value === "object"
                    ? JSON.stringify(value)
                    : String(value),
            );
        }
    }
    return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open(
            "POST",
            generateArchesURL(URL_NAMES.serviceImagesUpload, {
                service_id: serviceId,
            }),
        );
        xhr.setRequestHeader("X-CSRFToken", Cookies.get("csrftoken") || "");
        xhr.upload.addEventListener("progress", (event) => {
            if (event.lengthComputable) {
                onProgress(event.loaded / event.total);
            }
        });
        xhr.addEventListener("load", () => {
            const body = parseJson(xhr.responseText);
            if (xhr.status === HTTP_CREATED) {
                reportEdit(serviceId);
                resolve(body as ServiceImage);
            } else {
                reject(errorFromBody(xhr.status, xhr.statusText, body));
            }
        });
        for (const failure of ["error", "abort"]) {
            xhr.addEventListener(failure, () =>
                reject(new ApiError(NO_RESPONSE, failure)),
            );
        }
        xhr.send(form);
    });
}

export function updateServiceImage(
    serviceId: string,
    imageId: string,
    changes: ServiceImageChanges,
): Promise<ServiceImage> {
    return editRequest(
        serviceId,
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
    return editRequest(
        serviceId,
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
    return editRequest(
        serviceId,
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
    return editRequest(
        serviceId,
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
    return editRequest(
        serviceId,
        sectionUrl(serviceId, sectionId),
        "PATCH",
        changes,
    );
}

export function deleteSection(
    serviceId: string,
    sectionId: string,
    children: DeleteSectionChildren = "keep",
): Promise<void> {
    return editRequest(
        serviceId,
        generateArchesURL(
            URL_NAMES.section,
            { service_id: serviceId, pk: sectionId },
            { children },
        ),
        "DELETE",
    );
}

// Replaces all of a service's sections with the tree given, in one
// transaction; resolves to the new sections in tree order.
export function replaceSections(
    serviceId: string,
    sections: SectionTreeEntry[],
): Promise<Section[]> {
    return editRequest(
        serviceId,
        generateArchesURL(URL_NAMES.sections, { service_id: serviceId }),
        "PUT",
        { sections },
    );
}

export function indentSection(
    serviceId: string,
    sectionId: string,
): Promise<IndentResult> {
    return editRequest(
        serviceId,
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
    return editRequest(
        serviceId,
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
    return editRequest(
        serviceId,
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
    return editRequest(
        serviceId,
        generateArchesURL(URL_NAMES.field, {
            service_id: serviceId,
            pk: fieldId,
        }),
        "PATCH",
        { label },
    );
}

export function deleteField(serviceId: string, fieldId: string): Promise<void> {
    return editRequest(
        serviceId,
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
    return editRequest(
        serviceId,
        generateArchesURL(URL_NAMES.fieldValues, { service_id: serviceId }),
        "PUT",
        { definition: fieldId, value, ...target },
    );
}

// Publishes the service as its next version, which goes live at once.
export function publishService(
    serviceId: string,
    note: string = "",
): Promise<PublishedVersion> {
    return request(
        generateArchesURL(URL_NAMES.publish, { service_id: serviceId }),
        "POST",
        { note },
    );
}

// The service's published versions, newest (live) first.
export function fetchVersions(serviceId: string): Promise<PublishedVersion[]> {
    return request(
        generateArchesURL(URL_NAMES.versions, { service_id: serviceId }),
    );
}

// What the Publish tab checks. Fetching each image's info.json can take a
// few seconds.
export async function fetchChecks(serviceId: string): Promise<PublishCheck[]> {
    const body: { checks: PublishCheck[] } = await request(
        generateArchesURL(URL_NAMES.checks, { service_id: serviceId }),
    );
    return body.checks;
}

// What publishing now would change since the live version.
export function fetchChanges(serviceId: string): Promise<PublishChanges> {
    return request(
        generateArchesURL(URL_NAMES.changes, { service_id: serviceId }),
    );
}

// One version, with its manifests and what restoring it would change.
export function fetchVersion(
    serviceId: string,
    number: number,
): Promise<PublishedVersionDetail> {
    return request(
        generateArchesURL(URL_NAMES.version, { service_id: serviceId, number }),
    );
}

// The manifests publishing now would make, from what is saved. Nothing is
// published.
export function fetchManifestPreview(
    serviceId: string,
): Promise<ManifestPreview> {
    return request(
        generateArchesURL(URL_NAMES.preview, { service_id: serviceId }),
    );
}

// Publishes an older version's manifests again, as the next version. The
// service's edits stay as they are.
export function restoreVersion(
    serviceId: string,
    number: number,
): Promise<PublishedVersion> {
    return request(
        generateArchesURL(URL_NAMES.restore, { service_id: serviceId, number }),
        "POST",
        { note: "" },
    );
}

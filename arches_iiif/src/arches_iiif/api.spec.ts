import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
    ApiError,
    NO_RESPONSE,
    createField,
    createSection,
    deleteField,
    deleteSection,
    fetchChanges,
    fetchChecks,
    fetchFieldValues,
    fetchFields,
    fetchSections,
    fetchLanguages,
    fetchManifestPreview,
    fetchVersion,
    fetchVersions,
    indentSection,
    outdentSection,
    publishService,
    renameField,
    restoreVersion,
    replaceSections,
    setFieldValue,
    updateSection,
    createService,
    createServiceImage,
    deleteService,
    deleteServiceImage,
    fetchImageServers,
    fetchServerServices,
    fetchImageServerSetup,
    createImageServer,
    updateImageServer,
    deleteImageServer,
    testImageServer,
    checkImageServer,
    checkPartnerService,
    addPartnerService,
    checkManifestImages,
    addManifestImages,
    checkImageAddresses,
    addImageAddresses,
    checkServiceSource,
    copyServiceSource,
    fetchService,
    fetchServiceNeighbours,
    fetchServiceImages,
    fetchServices,
    checkBulkSelection,
    filterParams,
    runBulkAction,
    onServiceEdited,
    reorderServiceImages,
    updateService,
    updateServiceImage,
    uploadServiceImage,
} from "@/arches_iiif/api.ts";

vi.mock("@/arches_vue_components/application", () => ({
    generateArchesURL: (
        name: string,
        params: Record<string, string> = {},
        query: Record<string, string | number> = {},
    ): string => {
        const path = [name, ...Object.values(params)].join("/");
        const search = new URLSearchParams(
            Object.entries(query).map(([key, value]) => [key, String(value)]),
        ).toString();
        return search ? `${path}?${search}` : path;
    },
}));

vi.mock("js-cookie", () => ({
    default: { get: (): string => "token-123" },
}));

function jsonResponse(status: number, body: unknown): Response {
    return new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
    });
}

describe("arches-iiif API client", () => {
    const fetchMock = vi.fn();

    beforeEach(() => {
        vi.stubGlobal("fetch", fetchMock);
    });

    afterEach(() => {
        fetchMock.mockReset();
        vi.unstubAllGlobals();
    });

    it.each([
        {
            name: "fetchImageServers",
            call: () => fetchImageServers(),
            url: "arches_iiif:api_image_servers",
            method: "GET",
        },
        {
            name: "fetchService",
            call: () => fetchService("s1"),
            url: "arches_iiif:api_service/s1",
            method: "GET",
        },
        {
            name: "fetchServiceNeighbours",
            call: () => fetchServiceNeighbours("s1"),
            url: "arches_iiif:api_service_neighbours/s1",
            method: "GET",
        },
        {
            name: "createService",
            call: () => createService({ label: { en: ["Ledger"] } }),
            url: "arches_iiif:api_services",
            method: "POST",
        },
        {
            name: "deleteImageServer",
            call: () => deleteImageServer("i1"),
            url: "arches_iiif:api_image_server/i1",
            method: "DELETE",
        },
        {
            name: "deleteService",
            call: () => deleteService("s1"),
            url: "arches_iiif:api_service/s1",
            method: "DELETE",
        },
        {
            name: "fetchServiceImages",
            call: () => fetchServiceImages("s1", { offset: 100 }),
            url: "arches_iiif:api_service_images/s1?offset=100",
            method: "GET",
        },
        {
            name: "createServiceImage",
            call: () =>
                createServiceImage("s1", {
                    image_service_url: "http://iiif/3/a",
                    width: 10,
                    height: 20,
                }),
            url: "arches_iiif:api_service_images/s1",
            method: "POST",
        },
        {
            name: "updateServiceImage",
            call: () => updateServiceImage("s1", "i1", { position: 2 }),
            url: "arches_iiif:api_service_image/s1/i1",
            method: "PATCH",
        },
        {
            name: "fetchSections",
            call: () => fetchSections("s1"),
            url: "arches_iiif:api_service_sections/s1",
            method: "GET",
        },
        {
            name: "createSection",
            call: () =>
                createSection("s1", { first_image: "i1", last_image: "i2" }),
            url: "arches_iiif:api_service_sections/s1",
            method: "POST",
        },
        {
            name: "updateSection",
            call: () => updateSection("s1", "r1", { last_image: "i3" }),
            url: "arches_iiif:api_service_section/s1/r1",
            method: "PATCH",
        },
        {
            name: "replaceSections",
            call: () => replaceSections("s1", []),
            url: "arches_iiif:api_service_sections/s1",
            method: "PUT",
        },
        {
            name: "deleteSection",
            call: () => deleteSection("s1", "r1"),
            url: "arches_iiif:api_service_section/s1/r1?children=keep",
            method: "DELETE",
        },
        {
            name: "deleteSection with everything inside",
            call: () => deleteSection("s1", "r1", "delete"),
            url: "arches_iiif:api_service_section/s1/r1?children=delete",
            method: "DELETE",
        },
        {
            name: "indentSection",
            call: () => indentSection("s1", "r1"),
            url: "arches_iiif:api_service_section_indent/s1/r1",
            method: "POST",
        },
        {
            name: "outdentSection",
            call: () => outdentSection("s1", "r1"),
            url: "arches_iiif:api_service_section_outdent/s1/r1",
            method: "POST",
        },
        {
            name: "fetchFields",
            call: () => fetchFields("s1"),
            url: "arches_iiif:api_service_fields/s1",
            method: "GET",
        },
        {
            name: "createField",
            call: () => createField("s1", "image", { en: ["Volume"] }),
            url: "arches_iiif:api_service_fields/s1",
            method: "POST",
        },
        {
            name: "renameField",
            call: () => renameField("s1", "f1", { en: ["Vol."] }),
            url: "arches_iiif:api_service_field/s1/f1",
            method: "PATCH",
        },
        {
            name: "deleteField",
            call: () => deleteField("s1", "f1"),
            url: "arches_iiif:api_service_field/s1/f1",
            method: "DELETE",
        },
        {
            name: "fetchFieldValues",
            call: () => fetchFieldValues("s1", { image: "i1" }, { limit: 10 }),
            url: "arches_iiif:api_service_field_values/s1?image=i1&limit=10",
            method: "GET",
        },
        {
            name: "publishService",
            call: () => publishService("s1"),
            url: "arches_iiif:api_service_publish/s1",
            method: "POST",
        },
        {
            name: "checkBulkSelection",
            call: () => checkBulkSelection({ ids: ["s1"] }),
            url: "arches_iiif:api_services_bulk_check",
            method: "POST",
        },
        {
            name: "runBulkAction",
            call: () => runBulkAction("delete", ["s1"]),
            url: "arches_iiif:api_services_bulk_action/delete",
            method: "POST",
        },
        {
            name: "fetchChanges",
            call: () => fetchChanges("s1"),
            url: "arches_iiif:api_service_changes/s1",
            method: "GET",
        },
        {
            name: "fetchManifestPreview",
            call: () => fetchManifestPreview("s1"),
            url: "arches_iiif:api_service_preview/s1",
            method: "GET",
        },
        {
            name: "fetchVersions",
            call: () => fetchVersions("s1"),
            url: "arches_iiif:api_service_versions/s1",
            method: "GET",
        },
        {
            name: "fetchServerServices",
            call: () => fetchServerServices("i1"),
            url: "arches_iiif:api_image_server_services/i1?order=title",
            method: "GET",
        },
        {
            name: "fetchImageServerSetup",
            call: () => fetchImageServerSetup(),
            url: "arches_iiif:api_image_server_setup",
            method: "GET",
        },
        {
            name: "createImageServer",
            call: () => createImageServer({ name: "Cantaloupe" }),
            url: "arches_iiif:api_image_servers",
            method: "POST",
        },
        {
            name: "updateImageServer",
            call: () => updateImageServer("i1", { name: "Cantaloupe" }),
            url: "arches_iiif:api_image_server/i1",
            method: "PATCH",
        },
        {
            name: "testImageServer",
            call: () => testImageServer("i1"),
            url: "arches_iiif:api_image_server_test/i1",
            method: "POST",
        },
        {
            name: "checkImageServer",
            call: () =>
                checkImageServer({
                    kind: "partner",
                    url: "https://partner.example/iiif/3/",
                }),
            url: "arches_iiif:api_image_server_check",
            method: "POST",
        },
        {
            name: "checkPartnerService",
            call: () => checkPartnerService("https://partner.example/m.json"),
            url: "arches_iiif:api_partner_service_check",
            method: "POST",
        },
        {
            name: "addPartnerService",
            call: () =>
                addPartnerService("https://partner.example/m.json", "link"),
            url: "arches_iiif:api_partner_services",
            method: "POST",
        },
        {
            name: "checkImageAddresses",
            call: () => checkImageAddresses("s1", ["https://images.example/a"]),
            url: "arches_iiif:api_service_images_from_urls_check/s1",
            method: "POST",
        },
        {
            name: "addImageAddresses",
            call: () =>
                addImageAddresses("s1", {
                    images: [{ url: "https://images.example/a" }],
                    after_position: null,
                }),
            url: "arches_iiif:api_service_images_from_urls/s1",
            method: "POST",
        },
        {
            name: "checkManifestImages",
            call: () =>
                checkManifestImages("s1", "https://partner.example/m.json"),
            url: "arches_iiif:api_service_images_from_manifest_check/s1",
            method: "POST",
        },
        {
            name: "addManifestImages",
            call: () =>
                addManifestImages(
                    "s1",
                    "https://partner.example/m.json",
                    [1],
                    null,
                ),
            url: "arches_iiif:api_service_images_from_manifest/s1",
            method: "POST",
        },
        {
            name: "checkServiceSource",
            call: () => checkServiceSource("s1"),
            url: "arches_iiif:api_service_source_check/s1",
            method: "POST",
        },
        {
            name: "copyServiceSource",
            call: () => copyServiceSource("s1"),
            url: "arches_iiif:api_service_source_copy/s1",
            method: "POST",
        },
        {
            name: "fetchVersion",
            call: () => fetchVersion("s1", 2),
            url: "arches_iiif:api_service_version/s1/2",
            method: "GET",
        },
        {
            name: "restoreVersion",
            call: () => restoreVersion("s1", 2),
            url: "arches_iiif:api_service_version_restore/s1/2",
            method: "POST",
        },
    ])("$name calls $method $url", async ({ call, url, method }) => {
        fetchMock.mockResolvedValue(jsonResponse(200, {}));

        await call();

        expect(fetchMock.mock.calls[0][0]).toBe(url);
        expect(fetchMock.mock.calls[0][1].method).toBe(method);
    });

    it("lists Arches' languages by code and name", async () => {
        fetchMock.mockResolvedValue(
            jsonResponse(200, {
                languages: [
                    { id: 1, code: "en", name: "English", scope: "system" },
                    { id: 2, code: "es", name: "Spanish", scope: "data" },
                ],
            }),
        );

        const languages = await fetchLanguages();

        expect(fetchMock.mock.calls[0][0]).toBe("arches:language");
        expect(languages).toEqual([
            { code: "en", name: "English" },
            { code: "es", name: "Spanish" },
        ]);
    });

    it("unwraps the checks", async () => {
        fetchMock.mockResolvedValue(
            jsonResponse(200, { checks: [{ code: "no_images" }] }),
        );

        const checks = await fetchChecks("s1");

        expect(fetchMock.mock.calls[0][0]).toBe(
            "arches_iiif:api_service_checks/s1",
        );
        expect(checks).toEqual([{ code: "no_images" }]);
    });

    it("sends a bulk selection and a batch", async () => {
        fetchMock.mockImplementation(async () =>
            jsonResponse(200, { done: [], failed: [] }),
        );

        await checkBulkSelection({
            filters: { status: "draft" },
            exclude: ["s2"],
        });
        await runBulkAction("publish", ["s1", "s3"]);

        expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
            filters: { status: "draft" },
            exclude: ["s2"],
        });
        expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({
            ids: ["s1", "s3"],
        });
    });

    it("names only the filters that are set, not the order", () => {
        expect(
            filterParams({
                search: "",
                source: null,
                status: "draft",
                server: undefined,
                editedSince: "2027-01-01T00:00:00.000Z",
                order: "title",
            }),
        ).toEqual({
            status: "draft",
            edited_since: "2027-01-01T00:00:00.000Z",
        });
    });

    it("sends the publish note", async () => {
        fetchMock.mockResolvedValue(jsonResponse(201, { number: 1 }));

        const version = await publishService("s1", "Labels fixed");

        expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
            note: "Labels fixed",
        });
        expect(version.number).toBe(1);
    });

    it("uses the status text when an error has no JSON body", async () => {
        fetchMock.mockResolvedValue(
            new Response("Server error", {
                status: 500,
                statusText: "Internal Server Error",
            }),
        );

        const error = (await fetchService("s1").catch(
            (caught: unknown) => caught,
        )) as ApiError;

        expect(error.status).toBe(500);
        expect(error.message).toBe("Internal Server Error");
    });

    it("passes paging and search to the services list", async () => {
        fetchMock.mockResolvedValue(
            jsonResponse(200, {
                count: 0,
                next: null,
                previous: null,
                results: [],
            }),
        );

        await fetchServices({ limit: 24, offset: 48 }, { search: "ledger" });

        expect(fetchMock.mock.calls[0][0]).toBe(
            "arches_iiif:api_services?search=ledger&limit=24&offset=48",
        );
        expect(fetchMock.mock.calls[0][1].method).toBe("GET");
    });

    it("asks for the library's filters and order", async () => {
        fetchMock.mockResolvedValue(
            jsonResponse(200, {
                count: 0,
                next: null,
                previous: null,
                results: [],
            }),
        );

        await fetchServices(
            {},
            {
                source: "remote",
                status: "waiting",
                server: "i1",
                editedSince: "2027-01-01T00:00:00.000Z",
                order: "title",
            },
        );

        expect(fetchMock.mock.calls[0][0]).toBe(
            "arches_iiif:api_services?source=remote&status=waiting&server=i1&edited_since=2027-01-01T00%3A00%3A00.000Z&order=title",
        );
    });

    it("asks for a page of a server's services, filtered and ordered", async () => {
        fetchMock.mockResolvedValue(
            jsonResponse(200, {
                count: 0,
                next: null,
                previous: null,
                results: [],
            }),
        );

        await fetchServerServices(
            "i1",
            { limit: 25, offset: 25 },
            "atlas",
            "newest",
        );

        expect(fetchMock.mock.calls[0][0]).toBe(
            "arches_iiif:api_image_server_services/i1?search=atlas&order=newest&limit=25&offset=25",
        );
    });

    it("sends JSON and the CSRF token on changes", async () => {
        fetchMock.mockResolvedValue(jsonResponse(200, { id: "s1" }));

        await updateService("s1", { label: { en: ["Ledger"] } });

        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toBe("arches_iiif:api_service/s1");
        expect(init.method).toBe("PATCH");
        expect(init.headers).toEqual({
            "X-CSRFToken": "token-123",
            "Content-Type": "application/json",
        });
        expect(JSON.parse(init.body)).toEqual({ label: { en: ["Ledger"] } });
    });

    it("returns nothing for 204 responses", async () => {
        fetchMock.mockResolvedValue(new Response(null, { status: 204 }));

        await expect(
            reorderServiceImages("s1", ["b", "a"]),
        ).resolves.toBeUndefined();
        expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
            image_ids: ["b", "a"],
        });
    });

    it("tells listeners of each saved edit, until they stop listening", async () => {
        const listener = vi.fn();
        const stop = onServiceEdited(listener);
        fetchMock.mockResolvedValue(new Response(null, { status: 204 }));

        await reorderServiceImages("s1", ["b", "a"]);
        await fetchServices();
        expect(listener.mock.calls).toEqual([["s1"]]);

        fetchMock.mockResolvedValue(jsonResponse(409, { detail: "No" }));
        await expect(deleteServiceImage("s1", "a")).rejects.toThrow("No");
        stop();
        fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
        await reorderServiceImages("s1", ["a", "b"]);
        expect(listener).toHaveBeenCalledTimes(1);
    });

    it("sends a replacement tree of sections", async () => {
        fetchMock.mockResolvedValue(jsonResponse(200, []));
        const tree = [
            {
                key: "a",
                parent: null,
                first_image: "i1",
                last_image: "i2",
            },
        ];

        await replaceSections("s1", tree);

        expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
            sections: tree,
        });
    });

    it("sends the partner's manifest and how to add it", async () => {
        fetchMock.mockImplementation(() =>
            Promise.resolve(jsonResponse(200, {})),
        );

        await checkPartnerService("https://partner.example/m.json");
        await addPartnerService("https://partner.example/m.json", "copy");

        expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
            url: "https://partner.example/m.json",
        });
        expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({
            url: "https://partner.example/m.json",
            mode: "copy",
        });
    });

    it("sends the image addresses, and what the images start with", async () => {
        fetchMock.mockImplementation(() =>
            Promise.resolve(jsonResponse(200, {})),
        );
        const images = {
            images: [{ url: "https://images.example/a", label: { en: ["a"] } }],
            after_position: 2,
            rights: "",
        };

        await checkImageAddresses("s1", ["https://images.example/a", ""]);
        await addImageAddresses("s1", images);

        expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
            urls: ["https://images.example/a", ""],
        });
        expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual(images);
    });

    it("sends another manifest's chosen canvases and where they go", async () => {
        fetchMock.mockImplementation(() =>
            Promise.resolve(jsonResponse(200, {})),
        );

        await checkManifestImages("s1", "https://partner.example/m.json");
        await addManifestImages(
            "s1",
            "https://partner.example/m.json",
            [2, 3],
            4,
        );

        expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
            url: "https://partner.example/m.json",
        });
        expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({
            url: "https://partner.example/m.json",
            canvases: [2, 3],
            after_position: 4,
        });
    });

    it("turns a conflict into an ApiError with the server's reason", async () => {
        fetchMock.mockResolvedValue(
            jsonResponse(409, {
                detail: "This image starts or ends a section.",
            }),
        );

        const error = await deleteServiceImage("s1", "i1").catch(
            (caught: unknown) => caught,
        );

        expect(error).toBeInstanceOf(ApiError);
        expect((error as ApiError).status).toBe(409);
        expect((error as ApiError).message).toBe(
            "This image starts or ends a section.",
        );
    });

    it("keeps per-field messages from validation errors", async () => {
        fetchMock.mockResolvedValue(
            jsonResponse(400, {
                label: ["Expected a language map (an object)."],
            }),
        );

        const error = (await updateService("s1", {}).catch(
            (caught: unknown) => caught,
        )) as ApiError;

        expect(error.message).toBe("Expected a language map (an object).");
        expect(error.fields).toEqual({
            label: ["Expected a language map (an object)."],
        });
    });

    it("sets a field value for its target", async () => {
        fetchMock.mockResolvedValue(jsonResponse(201, { id: "v1" }));

        await setFieldValue("s1", "f1", { en: ["Vol. 1"] }, { image: "i1" });

        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toBe("arches_iiif:api_service_field_values/s1");
        expect(init.method).toBe("PUT");
        expect(JSON.parse(init.body)).toEqual({
            definition: "f1",
            value: { en: ["Vol. 1"] },
            image: "i1",
        });
    });
});

// Stands in for XMLHttpRequest: records the request, and lets a test fire
// its progress, load and failure events.
class FakeXhr {
    static latest: FakeXhr;
    method = "";
    url = "";
    headers: Record<string, string> = {};
    body: FormData | null = null;
    status = 0;
    statusText = "";
    responseText = "";
    listeners: Record<string, (() => void)[]> = {};
    uploadListeners: ((event: ProgressEvent) => void)[] = [];
    upload = {
        addEventListener: (
            _event: string,
            listener: (event: ProgressEvent) => void,
        ): void => {
            this.uploadListeners.push(listener);
        },
    };

    constructor() {
        FakeXhr.latest = this;
    }

    open(method: string, url: string): void {
        this.method = method;
        this.url = url;
    }

    setRequestHeader(name: string, value: string): void {
        this.headers[name] = value;
    }

    addEventListener(event: string, listener: () => void): void {
        (this.listeners[event] ??= []).push(listener);
    }

    send(body: FormData): void {
        this.body = body;
    }

    progress(loaded: number, total: number, lengthComputable = true): void {
        for (const listener of this.uploadListeners) {
            listener({ loaded, total, lengthComputable } as ProgressEvent);
        }
    }

    answer(status: number, body: string, statusText = ""): void {
        this.status = status;
        this.statusText = statusText;
        this.responseText = body;
        this.fire("load");
    }

    fire(event: string): void {
        for (const listener of this.listeners[event] ?? []) {
            listener();
        }
    }
}

describe("uploadServiceImage", () => {
    beforeEach(() => {
        vi.stubGlobal("XMLHttpRequest", FakeXhr);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    const file = new File(["image bytes"], "page.jpg", { type: "image/jpeg" });

    it("sends the file and its starting fields, reporting progress", async () => {
        const progress = vi.fn();
        const uploaded = uploadServiceImage(
            "service-1",
            file,
            {
                position: 2,
                label: { en: ["Front"] },
                rights: "http://creativecommons.org/publicdomain/zero/1.0/",
                nav_date: null,
            },
            progress,
        );
        const xhr = FakeXhr.latest;

        expect(xhr.method).toBe("POST");
        expect(xhr.url).toBe("arches_iiif:api_service_images_upload/service-1");
        expect(xhr.headers["X-CSRFToken"]).toBe("token-123");
        expect(xhr.body!.get("file")).toBeInstanceOf(File);
        expect(xhr.body!.get("position")).toBe("2");
        expect(xhr.body!.get("label")).toBe('{"en":["Front"]}');
        expect(xhr.body!.has("nav_date")).toBe(false);

        xhr.progress(5, 10);
        xhr.progress(5, 0, false);
        expect(progress.mock.calls).toEqual([[0.5]]);

        xhr.answer(201, JSON.stringify({ id: "image-9" }));
        await expect(uploaded).resolves.toEqual({ id: "image-9" });
    });

    it("tells listeners of an upload once the image is added", async () => {
        const listener = vi.fn();
        const stop = onServiceEdited(listener);

        const failed = uploadServiceImage("service-1", file);
        FakeXhr.latest.answer(400, "{}");
        await expect(failed).rejects.toBeInstanceOf(ApiError);
        const uploaded = uploadServiceImage("service-1", file);
        FakeXhr.latest.answer(201, "{}");
        await uploaded;
        stop();

        expect(listener.mock.calls).toEqual([["service-1"]]);
    });

    it("works without starting fields or a progress callback", async () => {
        const uploaded = uploadServiceImage("service-1", file);
        const xhr = FakeXhr.latest;

        expect([...xhr.body!.keys()]).toEqual(["file"]);
        xhr.progress(10, 10);
        xhr.answer(201, "{}");
        await expect(uploaded).resolves.toEqual({});
    });

    it("rejects with the server's reason", async () => {
        const uploaded = uploadServiceImage("service-1", file);

        FakeXhr.latest.answer(
            400,
            JSON.stringify({
                file: ["This isn't a JPEG, PNG, TIFF or JPEG 2000 image."],
            }),
            "Bad Request",
        );

        await expect(uploaded).rejects.toMatchObject({
            status: 400,
            message: "This isn't a JPEG, PNG, TIFF or JPEG 2000 image.",
        });
    });

    it("rejects with the status text when the answer isn't JSON", async () => {
        const uploaded = uploadServiceImage("service-1", file);

        FakeXhr.latest.answer(502, "<html>Bad gateway</html>", "Bad Gateway");

        await expect(uploaded).rejects.toMatchObject({
            status: 502,
            message: "Bad Gateway",
        });
    });

    it("rejects with no status when there is no answer", async () => {
        const failed = uploadServiceImage("service-1", file);
        FakeXhr.latest.fire("error");
        const cancelled = uploadServiceImage("service-1", file);
        FakeXhr.latest.fire("abort");

        await expect(failed).rejects.toBeInstanceOf(ApiError);
        await expect(failed).rejects.toMatchObject({
            status: NO_RESPONSE,
            message: "error",
        });
        await expect(cancelled).rejects.toMatchObject({ message: "abort" });
    });
});

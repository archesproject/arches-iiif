import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
    ApiError,
    createField,
    createSection,
    deleteField,
    deleteSection,
    fetchFieldValues,
    fetchFields,
    fetchSections,
    indentSection,
    outdentSection,
    renameField,
    setFieldValue,
    updateSection,
    createService,
    createServiceImage,
    deleteService,
    deleteServiceImage,
    fetchImageServers,
    fetchService,
    fetchServiceNeighbours,
    fetchServiceImages,
    fetchServices,
    reorderServiceImages,
    updateService,
    updateServiceImage,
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
    ])("$name calls $method $url", async ({ call, url, method }) => {
        fetchMock.mockResolvedValue(jsonResponse(200, {}));

        await call();

        expect(fetchMock.mock.calls[0][0]).toBe(url);
        expect(fetchMock.mock.calls[0][1].method).toBe(method);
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

        await fetchServices({ limit: 24, offset: 48 }, "ledger");

        expect(fetchMock.mock.calls[0][0]).toBe(
            "arches_iiif:api_services?search=ledger&limit=24&offset=48",
        );
        expect(fetchMock.mock.calls[0][1].method).toBe("GET");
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

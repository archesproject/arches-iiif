import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
    ApiError,
    deleteServiceImage,
    fetchServices,
    reorderServiceImages,
    updateService,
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
});

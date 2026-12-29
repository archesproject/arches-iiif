import { flushPromises } from "@vue/test-utils";
import { ref } from "vue";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fetchServices } from "@/arches_iiif/api.ts";
import { useServiceList } from "@/arches_iiif/LibraryPage/composables/use-service-list.ts";
import { makeService } from "@/arches_iiif/test-utils.ts";

import type { Page, Service } from "@/arches_iiif/types.ts";

vi.mock("@/arches_iiif/api.ts", () => ({ fetchServices: vi.fn() }));

const fetchServicesMock = vi.mocked(fetchServices);

function deferred() {
    let resolve!: (value: Page<Service>) => void;
    let reject!: (reason: unknown) => void;
    const promise = new Promise<Page<Service>>((res, rej) => {
        resolve = res;
        reject = rej;
    });
    return { promise, resolve, reject };
}

function page(label: string): Page<Service> {
    return {
        count: 1,
        next: null,
        previous: null,
        results: [makeService({ label: { en: [label] } })],
    };
}

beforeEach(() => {
    fetchServicesMock.mockReset();
});

describe("useServiceList", () => {
    it("ignores a response that arrives after a newer one", async () => {
        const older = deferred();
        const newer = deferred();
        fetchServicesMock
            .mockReturnValueOnce(older.promise)
            .mockReturnValueOnce(newer.promise);
        const search = ref("a");
        const list = useServiceList(search, ref(0), 24);

        search.value = "ab";
        await flushPromises();
        newer.resolve(page("Newer"));
        await flushPromises();
        older.resolve(page("Older"));
        await flushPromises();

        expect(list.services.value[0].label).toEqual({ en: ["Newer"] });
        expect(list.isLoading.value).toBe(false);
    });

    it("ignores an error from a request that was replaced", async () => {
        const older = deferred();
        fetchServicesMock
            .mockReturnValueOnce(older.promise)
            .mockResolvedValueOnce(page("Newer"));
        const search = ref("a");
        const list = useServiceList(search, ref(0), 24);

        search.value = "ab";
        await flushPromises();
        older.reject("offline");
        await flushPromises();

        expect(list.error.value).toBeNull();
        expect(list.count.value).toBe(1);
    });

    it("reports errors that aren't Error objects", async () => {
        fetchServicesMock.mockRejectedValue("offline");

        const list = useServiceList(ref(""), ref(0), 24);
        await flushPromises();

        expect(list.error.value).toBe("offline");
        expect(list.services.value).toEqual([]);
    });
});

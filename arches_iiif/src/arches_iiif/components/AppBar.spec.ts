import { enableAutoUnmount, flushPromises } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import IiifApp from "@/arches_iiif/IiifApp.vue";
import { fetchImageServers, fetchServices } from "@/arches_iiif/api.ts";
import { mountPage } from "@/arches_iiif/test-utils.ts";

vi.mock("@/arches_iiif/api.ts", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/arches_iiif/api.ts")>()),
    fetchServices: vi.fn(),
    fetchImageServers: vi.fn(),
}));

const fetchServicesMock = vi.mocked(fetchServices);
const fetchImageServersMock = vi.mocked(fetchImageServers);

async function mountApp(path = "/plugins/arches-iiif") {
    const mounted = await mountPage(IiifApp, { path });
    await flushPromises();
    return mounted;
}

enableAutoUnmount(afterEach);

beforeEach(() => {
    fetchServicesMock.mockReset();
    fetchImageServersMock.mockReset();
    fetchServicesMock.mockResolvedValue({
        count: 7,
        next: null,
        previous: null,
        results: [],
    });
    fetchImageServersMock.mockResolvedValue([]);
});

describe("AppBar", () => {
    it("shows the counts and marks the library as the current page", async () => {
        const { wrapper } = await mountApp();

        const pills = wrapper.findAll(".app-bar .pill");
        expect(pills[0].find(".count").text()).toBe("7");
        expect(pills[0].attributes("aria-current")).toBe("page");
        expect(pills[1].find(".count").text()).toBe("0");
        expect(pills[1].attributes("aria-disabled")).toBe("true");
        expect(wrapper.find(".app-bar .new-service").attributes("href")).toBe(
            "/plugins/arches-iiif/new",
        );
    });

    it("hides the new-service button on the new-service page", async () => {
        const { wrapper } = await mountApp("/plugins/arches-iiif/new");

        expect(wrapper.find(".app-bar .new-service").exists()).toBe(false);
        expect(
            wrapper.find(".app-bar .pill").attributes("aria-current"),
        ).toBeUndefined();
    });

    it("leaves out counts it can't load", async () => {
        fetchServicesMock.mockRejectedValue(new Error("offline"));
        fetchImageServersMock.mockRejectedValue(new Error("offline"));

        const { wrapper } = await mountApp("/plugins/arches-iiif/new");

        expect(wrapper.find(".app-bar .count").exists()).toBe(false);
    });
});

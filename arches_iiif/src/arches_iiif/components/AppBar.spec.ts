import { enableAutoUnmount, flushPromises } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import IiifApp from "@/arches_iiif/IiifApp.vue";
import { fetchImageServers, fetchServices } from "@/arches_iiif/api.ts";
import { makeImageServer, mountPage } from "@/arches_iiif/test-utils.ts";

vi.mock("@/arches_iiif/api.ts", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/arches_iiif/api.ts")>()),
    fetchServices: vi.fn(),
    fetchImageServers: vi.fn(),
    fetchImageServerSetup: vi.fn().mockResolvedValue({
        can_add: true,
        can_change: true,
        can_delete: true,
        suggested: null,
    }),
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
        expect(pills[1].attributes("href")).toBe(
            "/plugins/arches-iiif/servers",
        );
        expect(pills[1].attributes("aria-current")).toBeUndefined();
        expect(wrapper.find(".app-bar .new-service").attributes("href")).toBe(
            "/plugins/arches-iiif/new",
        );
    });

    describe("the image servers badge", () => {
        it("says when no server is set up", async () => {
            const { wrapper } = await mountApp();

            const badge = wrapper.findAll(".app-bar .pill")[1].find(".count");
            expect(badge.text()).toBe("Not set up");
            expect(badge.classes()).toContain("warn");
        });

        it("counts the servers online", async () => {
            fetchImageServersMock.mockResolvedValue([
                makeImageServer({ id: "a", status: "online" }),
                makeImageServer({ id: "b", status: "offline" }),
            ]);

            const { wrapper } = await mountApp();

            const badge = wrapper.findAll(".app-bar .pill")[1].find(".count");
            expect(badge.text()).toBe("● 1 online");
            expect(badge.classes()).not.toContain("warn");
        });

        it("counts the servers when none is online", async () => {
            fetchImageServersMock.mockResolvedValue([
                makeImageServer({ id: "a", status: "unknown" }),
                makeImageServer({ id: "b", status: "offline" }),
            ]);

            const { wrapper } = await mountApp();

            expect(
                wrapper.findAll(".app-bar .pill")[1].find(".count").text(),
            ).toBe("2");
        });

        it("marks the servers pill as the current page on it", async () => {
            const { wrapper } = await mountApp("/plugins/arches-iiif/servers");

            const pills = wrapper.findAll(".app-bar .pill");
            expect(pills[1].attributes("aria-current")).toBe("page");
            expect(pills[1].classes()).toContain("active");
            expect(pills[0].classes()).not.toContain("active");
        });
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

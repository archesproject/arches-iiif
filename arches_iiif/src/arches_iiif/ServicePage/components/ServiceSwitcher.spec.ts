import { enableAutoUnmount, flushPromises } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import ServiceSwitcher from "@/arches_iiif/ServicePage/components/ServiceSwitcher.vue";
import { fetchServices } from "@/arches_iiif/api.ts";
import { makeService, mountPage } from "@/arches_iiif/test-utils.ts";

vi.mock("@/arches_iiif/api.ts", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/arches_iiif/api.ts")>()),
    fetchServices: vi.fn(),
}));

const fetchServicesMock = vi.mocked(fetchServices);

const SERVICES = [
    makeService({ id: "service-1", image_count: 12 }),
    makeService({
        id: "service-2",
        label: {},
        image_count: 0,
        cover_image_service_url: null,
    }),
];

async function openSwitcher(path?: string) {
    const mounted = await mountPage(ServiceSwitcher, {
        path,
        props: { serviceId: "service-1", title: "Ledger" },
    });
    await flushPromises();
    await mounted.wrapper.find("button.current").trigger("click");
    await flushPromises();
    return mounted;
}

function panel(): HTMLElement {
    const element = document.body.querySelector<HTMLElement>(
        ".service-switcher-panel",
    );
    if (!element) {
        throw new Error("The switcher's panel isn't open.");
    }
    return element;
}

enableAutoUnmount(afterEach);

beforeEach(() => {
    vi.useRealTimers();
    fetchServicesMock.mockReset();
    fetchServicesMock.mockResolvedValue({
        count: 2,
        next: null,
        previous: null,
        results: SERVICES,
    });
});

describe("ServiceSwitcher", () => {
    it("lists services to switch to, marking this one", async () => {
        const { wrapper } = await openSwitcher();

        expect(wrapper.find("button.current").attributes("aria-expanded")).toBe(
            "true",
        );
        const links = [
            ...panel().querySelectorAll<HTMLAnchorElement>(".service"),
        ];
        expect(links.map((link) => link.getAttribute("href"))).toEqual([
            "/plugins/arches-iiif/services/service-1",
            "/plugins/arches-iiif/services/service-2",
        ]);
        expect(links[0].getAttribute("aria-current")).toBe("page");
        expect(links[0].querySelector("img")?.getAttribute("src")).toBe(
            "http://localhost:8182/iiif/3/ledger-1.jpg/full/!64,64/0/default.jpg",
        );
        expect(links[1].querySelector(".name")?.textContent).toBe(
            "Untitled image service",
        );
        expect(links[1].querySelector("img")).toBeNull();
        expect(links[1].querySelector(".count")?.getAttribute("title")).toBe(
            "0 images",
        );
        expect(panel().querySelector(".all")?.getAttribute("href")).toBe(
            "/plugins/arches-iiif",
        );
    });

    it("keeps the tab that is open", async () => {
        await openSwitcher("/plugins/arches-iiif/services/service-1/sections");

        expect(
            [...panel().querySelectorAll(".service")].map((link) =>
                link.getAttribute("href"),
            ),
        ).toEqual([
            "/plugins/arches-iiif/services/service-1/sections",
            "/plugins/arches-iiif/services/service-2/sections",
        ]);
    });

    it("searches as you type, after a pause", async () => {
        vi.useFakeTimers();
        await openSwitcher();
        const input = panel().querySelector<HTMLInputElement>("input")!;

        input.value = "ledger";
        input.dispatchEvent(new Event("input"));
        await vi.advanceTimersByTimeAsync(300);

        expect(fetchServicesMock).toHaveBeenLastCalledWith(
            { limit: 8, offset: 0 },
            "ledger",
            null,
            null,
        );
    });

    it("says when nothing matches", async () => {
        fetchServicesMock.mockResolvedValueOnce({
            count: 0,
            next: null,
            previous: null,
            results: [],
        });
        await openSwitcher();
        expect(panel().querySelector(".message")?.textContent).toContain(
            "No services match.",
        );
    });

    it("shows a failed load", async () => {
        fetchServicesMock.mockRejectedValueOnce(new Error("offline"));

        await openSwitcher();

        expect(panel().querySelector(".message")?.textContent).toContain(
            "offline",
        );
    });

    it("closes when a service is picked", async () => {
        const { wrapper, router } = await openSwitcher();

        panel().querySelector<HTMLAnchorElement>(".service")!.click();
        await flushPromises();

        expect(router.currentRoute.value.params.serviceId).toBe("service-1");
        expect(wrapper.find("button.current").attributes("aria-expanded")).toBe(
            "false",
        );
    });
});

import { enableAutoUnmount, flushPromises } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import ServiceStepper from "@/arches_iiif/ServicePage/components/ServiceStepper.vue";
import { fetchServiceNeighbours } from "@/arches_iiif/api.ts";
import { mountPage } from "@/arches_iiif/test-utils.ts";

import type { ServiceNeighbours } from "@/arches_iiif/types.ts";

vi.mock("@/arches_iiif/api.ts", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/arches_iiif/api.ts")>()),
    fetchServiceNeighbours: vi.fn(),
}));

const fetchNeighboursMock = vi.mocked(fetchServiceNeighbours);

const NEIGHBOURS: ServiceNeighbours = {
    position: 2,
    count: 5,
    previous: { id: "service-1", label: { en: ["Meteorite"] } },
    next: { id: "service-3", label: {} },
};

async function mountStepper(serviceId = "service-2", path?: string) {
    const mounted = await mountPage(ServiceStepper, {
        path,
        props: { serviceId },
    });
    await flushPromises();
    return mounted;
}

enableAutoUnmount(afterEach);

beforeEach(() => {
    fetchNeighboursMock.mockReset();
});

describe("ServiceStepper", () => {
    it("links to the services either side and says where this one is", async () => {
        fetchNeighboursMock.mockResolvedValue(NEIGHBOURS);

        const { wrapper } = await mountStepper();

        expect(fetchNeighboursMock).toHaveBeenCalledWith("service-2");
        expect(wrapper.find(".position").text()).toBe("Service 2 of 5");
        const [previous, next] = wrapper.findAll("a.step");
        expect(previous.attributes("href")).toBe(
            "/plugins/arches-iiif/services/service-1",
        );
        expect(previous.attributes("aria-label")).toBe(
            "Previous service: Meteorite",
        );
        expect(next.attributes("href")).toBe(
            "/plugins/arches-iiif/services/service-3",
        );
        expect(next.attributes("aria-label")).toBe(
            "Next service: Untitled image service",
        );
    });

    it("keeps the tab that is open", async () => {
        fetchNeighboursMock.mockResolvedValue(NEIGHBOURS);

        const { wrapper } = await mountStepper(
            "service-2",
            "/plugins/arches-iiif/services/service-2/details",
        );

        expect(
            wrapper.findAll("a.step").map((link) => link.attributes("href")),
        ).toEqual([
            "/plugins/arches-iiif/services/service-1/details",
            "/plugins/arches-iiif/services/service-3/details",
        ]);
    });

    it("is hidden when this is the only service", async () => {
        fetchNeighboursMock.mockResolvedValue({
            position: 1,
            count: 1,
            previous: null,
            next: null,
        });

        const { wrapper } = await mountStepper();

        expect(wrapper.find(".service-stepper").exists()).toBe(false);
    });

    it("is hidden without a service on each side", async () => {
        fetchNeighboursMock.mockResolvedValue({ ...NEIGHBOURS, next: null });

        const { wrapper } = await mountStepper();

        expect(wrapper.find(".service-stepper").exists()).toBe(false);
    });

    it("is hidden when the neighbours can't be loaded", async () => {
        fetchNeighboursMock.mockResolvedValueOnce(NEIGHBOURS);
        const { wrapper } = await mountStepper();
        fetchNeighboursMock.mockRejectedValueOnce(new Error("offline"));

        await wrapper.setProps({ serviceId: "service-3" });
        await flushPromises();

        expect(wrapper.find(".service-stepper").exists()).toBe(false);
    });

    it("ignores a slow answer for a service it has moved on from", async () => {
        let finishFirst = (_neighbours: ServiceNeighbours) => {};
        fetchNeighboursMock.mockReturnValueOnce(
            new Promise((resolve) => {
                finishFirst = resolve;
            }),
        );
        fetchNeighboursMock.mockResolvedValueOnce({
            ...NEIGHBOURS,
            position: 3,
        });
        const { wrapper } = await mountStepper();
        await wrapper.setProps({ serviceId: "service-3" });
        await flushPromises();

        finishFirst(NEIGHBOURS);
        await flushPromises();

        expect(wrapper.find(".position").text()).toBe("Service 3 of 5");
    });
});

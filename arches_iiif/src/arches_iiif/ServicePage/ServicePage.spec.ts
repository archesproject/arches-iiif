import { flushPromises } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

import ServicePage from "@/arches_iiif/ServicePage/ServicePage.vue";
import { ApiError, fetchService } from "@/arches_iiif/api.ts";
import { makeService, mountPage } from "@/arches_iiif/test-utils.ts";

vi.mock("@/arches_iiif/api.ts", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/arches_iiif/api.ts")>()),
    fetchService: vi.fn(),
}));

const fetchServiceMock = vi.mocked(fetchService);

async function mountService(serviceId = "service-1") {
    const mounted = await mountPage(ServicePage, {
        path: `/plugins/arches-iiif/services/${serviceId}`,
        props: { serviceId },
    });
    await flushPromises();
    return mounted;
}

beforeEach(() => {
    fetchServiceMock.mockReset();
});

describe("ServicePage", () => {
    it("shows the service's title and image count", async () => {
        fetchServiceMock.mockResolvedValue(makeService({ image_count: 1 }));

        const { wrapper } = await mountService();

        expect(wrapper.find("h1").text()).toBe("Ledger");
        expect(wrapper.text()).toContain("1 image");
        expect(fetchServiceMock).toHaveBeenCalledWith("service-1");
    });

    it("loads again when it is shown another service", async () => {
        fetchServiceMock.mockResolvedValueOnce(makeService());
        fetchServiceMock.mockResolvedValueOnce(
            makeService({ id: "service-2", label: {} }),
        );
        const { wrapper } = await mountService();

        await wrapper.setProps({ serviceId: "service-2" });
        await flushPromises();

        expect(wrapper.find("h1").text()).toBe("Untitled image service");
    });

    it("shows a placeholder while loading", async () => {
        fetchServiceMock.mockReturnValue(new Promise(() => {}));

        const { wrapper } = await mountService();

        expect(wrapper.find(".p-skeleton").exists()).toBe(true);
    });

    it("explains a service that doesn't exist", async () => {
        fetchServiceMock.mockRejectedValue(new ApiError(404, "Not found."));

        const { wrapper } = await mountService();

        expect(wrapper.text()).toContain(
            "This image service doesn't exist. It may have been deleted.",
        );
    });

    it("shows other errors as they are", async () => {
        fetchServiceMock.mockRejectedValueOnce(
            new ApiError(500, "Server error"),
        );
        const { wrapper } = await mountService();
        expect(wrapper.text()).toContain("Server error");

        fetchServiceMock.mockRejectedValueOnce("offline");
        await wrapper.setProps({ serviceId: "service-2" });
        await flushPromises();
        expect(wrapper.text()).toContain("offline");
    });
});

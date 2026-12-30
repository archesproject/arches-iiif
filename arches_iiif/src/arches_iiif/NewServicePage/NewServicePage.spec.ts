import { flushPromises } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

import Select from "openvue/select";

import NewServicePage from "@/arches_iiif/NewServicePage/NewServicePage.vue";
import {
    ApiError,
    createService,
    fetchImageServers,
} from "@/arches_iiif/api.ts";
import { makeService, mountPage } from "@/arches_iiif/test-utils.ts";

import type { ImageServer } from "@/arches_iiif/types.ts";

vi.mock("@/arches_iiif/api.ts", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/arches_iiif/api.ts")>()),
    createService: vi.fn(),
    fetchImageServers: vi.fn(),
}));

const createServiceMock = vi.mocked(createService);
const fetchImageServersMock = vi.mocked(fetchImageServers);

function server(overrides: Partial<ImageServer>): ImageServer {
    return {
        id: "server",
        name: "Server",
        kind: "local",
        base_url: "http://localhost:8182/iiif/3/",
        api_version: "3",
        is_default: false,
        ...overrides,
    };
}

async function mountForm() {
    const mounted = await mountPage(NewServicePage, {
        path: "/plugins/arches-iiif/new",
    });
    await flushPromises();
    return mounted;
}

beforeEach(() => {
    createServiceMock.mockReset();
    fetchImageServersMock.mockReset();
    fetchImageServersMock.mockResolvedValue([
        server({ id: "local-a", name: "Local A" }),
        server({ id: "local-b", name: "Local B", is_default: true }),
        server({ id: "partner", name: "Partner", kind: "partner" }),
    ]);
});

describe("NewServicePage", () => {
    it("creates the service and opens it", async () => {
        createServiceMock.mockResolvedValue(makeService({ id: "new-id" }));
        const { wrapper, router } = await mountForm();

        await wrapper.find("#new-service-title").setValue("  Ledger ");
        await wrapper.find("#new-service-summary").setValue("Accounts");
        await wrapper.find("form").trigger("submit");
        await flushPromises();

        expect(createServiceMock).toHaveBeenCalledWith({
            label: { en: ["Ledger"] },
            summary: { en: ["Accounts"] },
            image_server: "local-b",
        });
        expect(router.currentRoute.value.fullPath).toBe(
            "/plugins/arches-iiif/services/new-id/images",
        );
    });

    it("offers only local servers, starting with the default", async () => {
        const { wrapper } = await mountForm();

        expect(wrapper.find("#new-service-server").exists()).toBe(true);
        expect(wrapper.text()).toContain("Local B");
    });

    it("saves the server the user picks", async () => {
        createServiceMock.mockResolvedValue(makeService());
        const { wrapper } = await mountForm();

        wrapper.findComponent(Select).vm.$emit("update:modelValue", "local-a");
        await wrapper.find("#new-service-title").setValue("Ledger");
        await wrapper.find("form").trigger("submit");
        await flushPromises();

        expect(createServiceMock.mock.calls[0][0].image_server).toBe("local-a");
    });

    it("picks the first local server when none is the default", async () => {
        fetchImageServersMock.mockResolvedValue([server({ id: "only" })]);
        createServiceMock.mockResolvedValue(makeService());
        const { wrapper } = await mountForm();

        await wrapper.find("#new-service-title").setValue("Ledger");
        await wrapper.find("form").trigger("submit");
        await flushPromises();

        expect(createServiceMock.mock.calls[0][0].image_server).toBe("only");
    });

    it("disables the server choice when there are no local servers", async () => {
        fetchImageServersMock.mockResolvedValue([server({ kind: "partner" })]);
        createServiceMock.mockResolvedValue(makeService());
        const { wrapper } = await mountForm();

        expect(wrapper.find(".p-select").classes()).toContain("p-disabled");
        expect(wrapper.text()).toContain("No image server is set up yet");
        await wrapper.find("#new-service-title").setValue("Ledger");
        await wrapper.find("form").trigger("submit");
        await flushPromises();
        expect(createServiceMock.mock.calls[0][0]).toMatchObject({
            summary: {},
            image_server: null,
        });
    });

    it("still works when the servers can't be loaded", async () => {
        fetchImageServersMock.mockRejectedValue(new Error("offline"));

        const { wrapper } = await mountForm();

        expect(wrapper.find(".p-select").classes()).toContain("p-disabled");
        expect(wrapper.find("#new-service-title").exists()).toBe(true);
    });

    it("asks for a title before saving", async () => {
        const { wrapper } = await mountForm();

        await wrapper.find("#new-service-title").setValue("   ");
        await wrapper.find("form").trigger("submit");

        expect(createServiceMock).not.toHaveBeenCalled();
        expect(wrapper.text()).toContain("Give the service a title.");
        expect(
            wrapper.find("#new-service-title").attributes("aria-describedby"),
        ).toBe("new-service-title-error");

        await wrapper.find("#new-service-title").setValue("Ledger");
        expect(wrapper.find("#new-service-title-error").exists()).toBe(false);
    });

    it("shows the controls a later release switches on, disabled", async () => {
        const { wrapper } = await mountForm();

        const tabs = wrapper.findAll("[role='tab']");
        expect(tabs.map((tab) => tab.text())).toEqual([
            "Upload images",
            "Import a manifest by URL",
        ]);
        expect(tabs[0].attributes("aria-selected")).toBe("true");
        expect(tabs[1].attributes("disabled")).toBeDefined();
        const chooseFiles = wrapper
            .findAll("button")
            .find((button) => button.text() === "Choose files");
        expect(chooseFiles!.attributes("disabled")).toBeDefined();
        expect(
            wrapper.find("#new-service-resource").attributes("disabled"),
        ).toBeDefined();
        expect(wrapper.text()).toContain("Manage image servers");
    });

    it("shows the server's message next to the field it is about", async () => {
        createServiceMock.mockRejectedValue(
            new ApiError(400, "Expected a language map.", {
                label: ["Expected a language map."],
            }),
        );
        const { wrapper, router } = await mountForm();

        await wrapper.find("#new-service-title").setValue("Ledger");
        await wrapper.find("form").trigger("submit");
        await flushPromises();

        expect(wrapper.find("#new-service-title-error").text()).toBe(
            "Expected a language map.",
        );
        expect(router.currentRoute.value.fullPath).toBe(
            "/plugins/arches-iiif/new",
        );
    });

    it("shows other failures above the form", async () => {
        createServiceMock.mockRejectedValueOnce(
            new ApiError(403, "Not allowed."),
        );
        createServiceMock.mockRejectedValueOnce("offline");
        const { wrapper } = await mountForm();
        await wrapper.find("#new-service-title").setValue("Ledger");

        await wrapper.find("form").trigger("submit");
        await flushPromises();
        expect(wrapper.find(".p-message-error").text()).toContain(
            "Not allowed.",
        );
        expect(wrapper.find("#new-service-title-error").exists()).toBe(false);

        await wrapper.find("form").trigger("submit");
        await flushPromises();
        expect(wrapper.find(".p-message-error").text()).toContain("offline");
    });
});

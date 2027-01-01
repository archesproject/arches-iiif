import { flushPromises } from "@vue/test-utils";
import { defineComponent, h } from "vue";
import { beforeEach, describe, expect, it, vi } from "vitest";

import Select from "openvue/select";

import NewServicePage from "@/arches_iiif/NewServicePage/NewServicePage.vue";
import PartnerServiceForm from "@/arches_iiif/components/PartnerServiceForm.vue";
import { providePendingUploads } from "@/arches_iiif/composables/use-pending-uploads.ts";
import {
    ApiError,
    createService,
    fetchImageServerSetup,
    fetchImageServers,
} from "@/arches_iiif/api.ts";
import { routeNames } from "@/arches_iiif/route-names.ts";
import {
    makeImageServer,
    makeServerSetup,
    makeService,
    mountPage,
} from "@/arches_iiif/test-utils.ts";

import type { VueWrapper } from "@vue/test-utils";

import type { PendingUploads } from "@/arches_iiif/composables/use-pending-uploads.ts";
import type { ImageServer } from "@/arches_iiif/types.ts";

vi.mock("@/arches_iiif/api.ts", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/arches_iiif/api.ts")>()),
    createService: vi.fn(),
    fetchImageServers: vi.fn(),
    fetchImageServerSetup: vi.fn(),
}));

const createServiceMock = vi.mocked(createService);
const fetchImageServersMock = vi.mocked(fetchImageServers);
const fetchSetupMock = vi.mocked(fetchImageServerSetup);

function server(overrides: Partial<ImageServer>): ImageServer {
    return makeImageServer(overrides);
}

function imageFile(name: string): File {
    return new File(["x"], name, { type: "image/jpeg" });
}

async function dropFiles(wrapper: VueWrapper, files: File[]): Promise<void> {
    await wrapper.find(".drop-area").trigger("dragover");
    await wrapper
        .find(".drop-area")
        .trigger("drop", { dataTransfer: { files } });
}

async function chooseFiles(wrapper: VueWrapper, files: File[]): Promise<void> {
    const input = wrapper.find(".drop-area input[type=file]");
    Object.defineProperty(input.element, "files", {
        value: files,
        configurable: true,
    });
    await input.trigger("change");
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
    fetchSetupMock.mockReset();
    fetchSetupMock.mockResolvedValue(makeServerSetup());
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
            // The default, saved as none so the service follows it.
            image_server: null,
        });
        expect(router.currentRoute.value.fullPath).toBe(
            "/plugins/arches-iiif/services/new-id",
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

    it("still works when the servers can't be loaded", async () => {
        fetchImageServersMock.mockRejectedValue(new Error("offline"));

        const { wrapper } = await mountForm();

        expect(wrapper.find(".p-select").classes()).toContain("p-disabled");
        expect(wrapper.text()).toContain("No image server is set up yet");
        expect(wrapper.find(".needs-server").exists()).toBe(false);
        createServiceMock.mockResolvedValue(makeService());
        await wrapper.find("#new-service-title").setValue("Ledger");
        await wrapper.find("form").trigger("submit");
        await flushPromises();
        expect(createServiceMock.mock.calls[0][0]).toMatchObject({
            summary: {},
            image_server: null,
        });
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
        expect(
            wrapper.find("#new-service-resource").attributes("disabled"),
        ).toBeDefined();
        const manage = wrapper
            .findAll("a")
            .find((link) => link.text() === "Manage image servers");
        expect(manage!.attributes("href")).toBe("/plugins/arches-iiif/servers");
    });

    describe("images dropped or chosen before the service exists", () => {
        it("lists them, and can clear them", async () => {
            const { wrapper } = await mountForm();
            const chooseButton = wrapper
                .findAll(".drop-area button")
                .find((button) => button.text() === "Choose files")!;
            const input = wrapper.find<HTMLInputElement>(
                ".drop-area input[type=file]",
            );
            const clicked = vi.spyOn(input.element, "click");

            expect(chooseButton.attributes("disabled")).toBeUndefined();
            await chooseButton.trigger("click");
            expect(clicked).toHaveBeenCalled();

            await dropFiles(wrapper, [imageFile("a.jpg")]);
            expect(wrapper.find(".drop-area").classes()).not.toContain(
                "drop-target",
            );
            await chooseFiles(wrapper, [imageFile("b.jpg")]);

            expect(wrapper.find(".chosen-files span").text()).toBe(
                "2 images ready. Once the service is created, they open in Add images to upload.",
            );
            expect(
                wrapper.findAll(".chosen-files li").map((item) => item.text()),
            ).toEqual(["a.jpg", "b.jpg"]);
            expect(input.element.value).toBe("");

            await wrapper.find(".chosen-files .clear-files").trigger("click");
            expect(wrapper.find(".chosen-files").exists()).toBe(false);
        });

        it("marks the area while files are dragged over it", async () => {
            const { wrapper } = await mountForm();
            const area = wrapper.find(".drop-area");

            await area.trigger("dragover");
            expect(area.classes()).toContain("drop-target");
            await area.trigger("dragleave");
            expect(area.classes()).not.toContain("drop-target");
        });

        it("says one image is ready, and ignores a drop with no files", async () => {
            const { wrapper } = await mountForm();

            await dropFiles(wrapper, []);
            expect(wrapper.find(".chosen-files").exists()).toBe(false);
            await chooseFiles(wrapper, [imageFile("a.jpg")]);

            expect(wrapper.find(".chosen-files span").text()).toBe(
                "1 image ready. Once the service is created, it opens in Add images to upload.",
            );
        });

        it("opens the new service's Add images with them", async () => {
            createServiceMock.mockResolvedValue(makeService({ id: "new-id" }));
            let pending: PendingUploads | null = null;
            const Host = defineComponent({
                setup() {
                    pending = providePendingUploads();
                    return () => h(NewServicePage);
                },
            });
            const { wrapper, router } = await mountPage(Host, {
                path: "/plugins/arches-iiif/new",
            });
            await flushPromises();
            const file = imageFile("a.jpg");

            await dropFiles(wrapper, [file]);
            await wrapper.find("#new-service-title").setValue("Ledger");
            await wrapper.find("form").trigger("submit");
            await flushPromises();

            expect(router.currentRoute.value.fullPath).toBe(
                "/plugins/arches-iiif/services/new-id/images?add=1",
            );
            expect(pending!.take()).toEqual([file]);
            expect(pending!.take()).toEqual([]);
        });
    });

    it("offers a partner's manifest on the import tab", async () => {
        const { wrapper, router } = await mountForm();
        expect(wrapper.find(".partner-option").exists()).toBe(false);

        await wrapper.findAll("[role='tab']")[1].trigger("click");
        await flushPromises();

        expect(wrapper.find("form").exists()).toBe(false);
        const option = wrapper.find(".partner-option");
        expect(option.find("strong").text()).toBe(
            "Add a partner’s IIIF service",
        );
        // The form is on the page, not behind a button.
        const form = option.findComponent(PartnerServiceForm);
        expect(form.find(".address-row input").exists()).toBe(true);
        expect(document.body.querySelector(".p-dialog")).toBeNull();

        form.vm.$emit("cancelled");
        await flushPromises();
        expect(router.currentRoute.value.name).toBe(routeNames.library);
    });

    it("opens on the import tab when asked to", async () => {
        const { wrapper } = await mountPage(NewServicePage, {
            path: "/plugins/arches-iiif/new?import",
        });
        await flushPromises();

        expect(wrapper.find("form").exists()).toBe(false);
        expect(wrapper.findComponent(PartnerServiceForm).exists()).toBe(true);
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

    describe("before an image server is set up", () => {
        beforeEach(() => {
            fetchImageServersMock.mockResolvedValue([
                server({ id: "partner", name: "Partner", kind: "partner" }),
            ]);
        });

        it("explains why, and an administrator can set one up", async () => {
            const { wrapper } = await mountForm();

            const alert = wrapper.find(".needs-server");
            expect(alert.attributes("role")).toBe("alert");
            expect(alert.text()).toContain(
                "Uploading images needs an image server, and none is set up yet.",
            );
            expect(alert.find(".set-up").attributes("href")).toBe(
                "/plugins/arches-iiif/servers",
            );
            expect(alert.text()).toContain(
                "Add one on the Image servers page.",
            );
            expect(wrapper.findComponent(Select).exists()).toBe(false);
            expect(wrapper.find(".drop-area").classes()).toContain("waiting");
            expect(
                wrapper
                    .findAll(".drop-area button")
                    .find((button) => button.text() === "Choose files")!
                    .attributes("disabled"),
            ).toBeDefined();
            await wrapper.find(".drop-area").trigger("dragover");
            expect(wrapper.find(".drop-area").classes()).not.toContain(
                "drop-target",
            );
            await dropFiles(wrapper, [imageFile("a.jpg")]);
            expect(wrapper.find(".chosen-files").exists()).toBe(false);
            expect(wrapper.find(".drop-area").text()).toContain(
                "Available once an image server is set up.",
            );
            const create = wrapper.find("button[type='submit']");
            expect(create.attributes("disabled")).toBeDefined();
            expect(wrapper.find(".create-note").text()).toBe(
                "Needs an image server",
            );

            // A partner's manifest needs no server: its link opens the import tab.
            const partner = wrapper.find(".images .partner-option");
            expect(partner.find("strong").text()).toBe(
                "Linking a partner’s manifest instead?",
            );
            await partner.find("button").trigger("click");
            await flushPromises();
            expect(wrapper.find("form").exists()).toBe(false);
            expect(wrapper.findComponent(PartnerServiceForm).exists()).toBe(
                true,
            );
        });

        it("says when Arches found one in its settings", async () => {
            fetchSetupMock.mockResolvedValue(
                makeServerSetup({
                    suggested: {
                        name: "Local Cantaloupe",
                        kind: "local",
                        base_url: "http://testserver/iiifserver/iiif/3/",
                        internal_url: "http://localhost:8182/iiif/3/",
                        upload_directory: "",
                        api_version: "3",
                        is_arches_default: true,
                    },
                }),
            );

            const { wrapper } = await mountForm();

            expect(wrapper.find(".needs-server").text()).toContain(
                "Arches found one in your settings; it takes a minute to test and add.",
            );
        });

        it("tells an editor only administrators can add one", async () => {
            fetchSetupMock.mockResolvedValue(
                makeServerSetup({ can_add: false }),
            );

            const { wrapper } = await mountForm();

            const alert = wrapper.find(".needs-server");
            expect(alert.find(".set-up").exists()).toBe(false);
            expect(alert.text()).toContain("Only administrators can add one.");
            expect(
                alert.find(".later-feature button").attributes("disabled"),
            ).toBeDefined();
        });
    });
});

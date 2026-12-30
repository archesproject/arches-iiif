import { enableAutoUnmount, flushPromises } from "@vue/test-utils";
import { defineComponent, h } from "vue";
import { RouterView } from "vue-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import InputText from "openvue/inputtext";
import Select from "openvue/select";
import Textarea from "openvue/textarea";
import Toast from "openvue/toast";

import SidePanel from "@/arches_iiif/ServicePage/components/SidePanel.vue";
import LeaveDialog from "@/arches_iiif/ServicePage/DetailsTab/components/LeaveDialog.vue";
import {
    ApiError,
    fetchFieldValues,
    fetchFields,
    fetchImageServers,
    fetchSections,
    fetchService,
    fetchServiceImages,
    fetchServiceNeighbours,
    fetchServices,
    updateService,
} from "@/arches_iiif/api.ts";
import {
    makeImage,
    makeImages,
    makeSection,
    makeService,
    mountPage,
    pageOf,
} from "@/arches_iiif/test-utils.ts";

import type { DOMWrapper, VueWrapper } from "@vue/test-utils";
import type { Router } from "vue-router";

import type {
    FieldDefinition,
    ImageServer,
    Service,
} from "@/arches_iiif/types.ts";

vi.mock("@/arches_iiif/api.ts", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/arches_iiif/api.ts")>()),
    fetchService: vi.fn(),
    fetchServiceNeighbours: vi.fn(),
    fetchServices: vi.fn(),
    fetchServiceImages: vi.fn(),
    fetchImageServers: vi.fn(),
    fetchFields: vi.fn(),
    fetchFieldValues: vi.fn(),
    fetchSections: vi.fn(),
    updateService: vi.fn(),
}));

const DETAILS_PATH = "/plugins/arches-iiif/services/service-1/details";
const LATER =
    "Editing Other fields on the Details tab is coming in a later release.";
const CC_BY_SA = "http://creativecommons.org/licenses/by-sa/4.0/";

const LOCAL: ImageServer = {
    id: "local",
    name: "Cantaloupe",
    kind: "local",
    base_url: "http://localhost:8182/iiif/3/",
    api_version: "3",
    is_default: true,
};

const PARTNER: ImageServer = {
    id: "partner",
    name: "Partner museum",
    kind: "partner",
    base_url: "https://images.partner.example/iiif/",
    api_version: "3",
    is_default: false,
};

const Host = defineComponent({
    setup() {
        return () => [h(RouterView), h(Toast)];
    },
});

function makeField(
    id: string,
    level: FieldDefinition["level"],
    label: string,
): FieldDefinition {
    return {
        id,
        level,
        label: label ? { en: [label] } : {},
        position: 1,
        filled_count: 0,
        created_at: "",
        updated_at: "",
    };
}

enableAutoUnmount(afterEach);

beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchService).mockResolvedValue(makeService());
    vi.mocked(fetchServiceNeighbours).mockResolvedValue({
        position: 1,
        count: 2,
        previous: null,
        next: { id: "service-2", label: { en: ["Diary"] } },
    });
    vi.mocked(fetchServices).mockResolvedValue(pageOf([]));
    vi.mocked(fetchServiceImages).mockResolvedValue(pageOf(makeImages(3)));
    vi.mocked(fetchImageServers).mockResolvedValue([LOCAL, PARTNER]);
    vi.mocked(fetchFields).mockResolvedValue([]);
    vi.mocked(fetchFieldValues).mockResolvedValue(pageOf([]));
    vi.mocked(fetchSections).mockResolvedValue([]);
});

async function mountTab(service: Service = makeService()) {
    vi.mocked(fetchService).mockResolvedValue(service);
    const mounted = await mountPage(Host, { path: DETAILS_PATH });
    await flushPromises();
    return mounted;
}

function saveButton(wrapper: VueWrapper): DOMWrapper<HTMLButtonElement> {
    return wrapper
        .findAll<HTMLButtonElement>(".service-header .actions button")
        .find((button) => button.text() === "Save")!;
}

function selectOf(wrapper: VueWrapper, controlId: string) {
    return wrapper
        .findAllComponents(Select)
        .find((select) => select.props("labelId") === controlId)!;
}

async function choose(
    wrapper: VueWrapper,
    controlId: string,
    value: unknown,
): Promise<void> {
    selectOf(wrapper, controlId).vm.$emit("update:modelValue", value);
    await flushPromises();
}

async function editTitle(wrapper: VueWrapper, title: string): Promise<void> {
    await wrapper.find("#service-details-label").setValue(title);
    await flushPromises();
}

function manifest(wrapper: VueWrapper): Record<string, unknown> {
    return JSON.parse(wrapper.find(".manifest-panel pre").text());
}

function dialogButton(name: string): HTMLButtonElement {
    return [
        ...document.body.querySelectorAll<HTMLButtonElement>(
            ".p-dialog button",
        ),
    ].find((button) => button.textContent?.includes(name))!;
}

async function goTo(router: Router, path: string): Promise<void> {
    void router.push(path);
    await flushPromises();
}

describe("DetailsTab", () => {
    describe("the Service card", () => {
        it("shows the service's fields, with nothing to save", async () => {
            const { wrapper } = await mountTab(
                makeService({
                    rights: CC_BY_SA,
                    required_statement: {
                        label: { en: ["Attribution"] },
                        value: { en: ["Archives"] },
                    },
                    behavior: ["paged"],
                    viewing_direction: "right-to-left",
                    image_server: "local",
                    start_image: "image-2",
                }),
            );

            expect(
                (
                    wrapper.find("#service-details-label")
                        .element as HTMLInputElement
                ).value,
            ).toBe("Ledger");
            expect(
                (
                    wrapper.find("#service-details-summary")
                        .element as HTMLTextAreaElement
                ).value,
            ).toBe("Accounts, 1921–1924");
            const statement = wrapper.findAll(".statement input");
            expect(
                statement.map(
                    (input) => (input.element as HTMLInputElement).value,
                ),
            ).toEqual(["Attribution", "Archives"]);
            expect(
                [
                    "service-details-image-server",
                    "service-details-rights",
                    "service-details-layout",
                    "service-details-direction",
                    "service-details-start",
                ].map((id) => selectOf(wrapper, id).props("modelValue")),
            ).toEqual(["local", CC_BY_SA, "paged", "right-to-left", "image-2"]);
            expect(wrapper.find(".service-card .language-tag").text()).toBe(
                "English",
            );
            expect(saveButton(wrapper).element.disabled).toBe(true);
            expect(
                wrapper
                    .find(".service-header .actions span[title]")
                    .attributes("title"),
            ).toBe("No changes to save.");
        });

        it("offers the local image servers, and the service's own partner server", async () => {
            const { wrapper } = await mountTab();

            expect(
                selectOf(wrapper, "service-details-image-server")
                    .props("options")
                    .map((option: { label: string }) => option.label),
            ).toEqual(["Cantaloupe · localhost:8182"]);

            const partnered = await mountTab(
                makeService({ image_server: "partner" }),
            );
            expect(
                selectOf(partnered.wrapper, "service-details-image-server")
                    .props("options")
                    .map((option: { value: string }) => option.value),
            ).toEqual(["local", "partner"]);
        });

        it("names a server by its address as given when it isn't a URL", async () => {
            vi.mocked(fetchImageServers).mockResolvedValue([
                { ...LOCAL, base_url: "not a url" },
            ]);
            const { wrapper } = await mountTab();

            expect(
                selectOf(wrapper, "service-details-image-server")
                    .props("options")
                    .map((option: { label: string }) => option.label),
            ).toEqual(["Cantaloupe · not a url"]);
        });

        it("treats a cleared text field as blank", async () => {
            const { wrapper } = await mountTab(
                makeService({
                    required_statement: {
                        label: { en: ["Attribution"] },
                        value: { en: ["Archives"] },
                    },
                }),
            );

            // One edit at a time, as typing makes them: the card's draft
            // model reads the tab's draft, which changes on the next render.
            for (const input of wrapper.findAllComponents(InputText)) {
                input.vm.$emit("update:modelValue", undefined);
                await flushPromises();
            }
            wrapper
                .findComponent(Textarea)
                .vm.$emit("update:modelValue", undefined);
            await flushPromises();

            expect(manifest(wrapper)).toMatchObject({ label: { none: [""] } });
            expect(manifest(wrapper)).not.toHaveProperty("summary");
            expect(manifest(wrapper)).not.toHaveProperty("requiredStatement");
        });

        it("shows no servers when they can't be listed", async () => {
            vi.mocked(fetchImageServers).mockRejectedValue(
                new Error("Offline"),
            );
            const { wrapper } = await mountTab();

            expect(
                selectOf(wrapper, "service-details-image-server").props(
                    "options",
                ),
            ).toEqual([]);
        });

        it("says which image is the cover", async () => {
            const { wrapper } = await mountTab();

            expect(wrapper.find(".cover-name").text()).toBe("#1 Page 1");
            expect(wrapper.find(".cover-note").text()).toBe(
                "The first image, until you pick one with “Use as cover image” in the Viewer",
            );

            const picked = await mountTab(
                makeService({ thumbnail_image: "image-3" }),
            );
            expect(picked.wrapper.find(".cover-name").text()).toBe("#3 Page 3");
            expect(picked.wrapper.find(".cover-note").text()).toBe(
                "Image 3 · use “Use as cover image” in the Viewer to change it",
            );
        });

        it("names images by file name when untitled, and has no cover without images", async () => {
            vi.mocked(fetchServiceImages).mockResolvedValue(
                pageOf([makeImage(1, { label: {} })]),
            );
            const { wrapper } = await mountTab();

            expect(wrapper.find(".cover-name").text()).toBe("#1 page-1.jpg");

            vi.mocked(fetchServiceImages).mockResolvedValue(pageOf([]));
            const empty = await mountTab();
            expect(empty.wrapper.find(".cover-name").exists()).toBe(false);
            expect(empty.wrapper.find(".cover-note").text()).toBe(
                "The first image, once the service has images.",
            );
        });

        it("filters the Open at list for more than twelve images", async () => {
            vi.mocked(fetchServiceImages).mockResolvedValue(
                pageOf(makeImages(13)),
            );
            const { wrapper } = await mountTab();

            const start = selectOf(wrapper, "service-details-start");
            expect(start.props("filter")).toBe(true);
            expect(start.props("modelValue")).toBe("first");
            expect(start.props("options")).toHaveLength(14);
        });

        it("shows the provider when there is one", async () => {
            const { wrapper } = await mountTab();
            expect(wrapper.find(".provider-text").text()).toContain("Not set.");

            const provided = await mountTab(
                makeService({
                    provider: [
                        {
                            id: "https://museum.example/about",
                            type: "Agent",
                            label: { en: ["Example Museum"] },
                            homepage: [{ id: "https://museum.example" }],
                        },
                    ],
                }),
            );
            expect(provided.wrapper.find(".provider-text strong").text()).toBe(
                "Example Museum",
            );
            expect(provided.wrapper.find(".provider-home").text()).toBe(
                "https://museum.example",
            );

            const bare = await mountTab(
                makeService({ provider: [{ id: "x", type: "Agent" }] }),
            );
            expect(bare.wrapper.find(".provider-text strong").text()).toBe("");
            expect(bare.wrapper.find(".provider-home").text()).toBe("");
        });
    });

    describe("saving", () => {
        it("saves only the fields edited, from the header", async () => {
            const { wrapper } = await mountTab();
            const saved = makeService({
                label: { en: ["Ledger 1"] },
                behavior: ["paged"],
                updated_at: "2026-12-30T10:00:00Z",
            });
            vi.mocked(updateService).mockResolvedValue(saved);

            await editTitle(wrapper, "Ledger 1");
            await wrapper.find("#service-details-summary").setValue("");
            await wrapper
                .findAll(".statement input")[1]
                .setValue("Museum archives");
            await choose(wrapper, "service-details-rights", CC_BY_SA);
            await choose(wrapper, "service-details-rights", null);
            await choose(wrapper, "service-details-layout", "paged");
            await choose(wrapper, "service-details-direction", "top-to-bottom");
            await choose(wrapper, "service-details-image-server", "local");
            await choose(wrapper, "service-details-start", "image-2");
            await choose(wrapper, "service-details-start", "first");
            expect(saveButton(wrapper).element.disabled).toBe(false);

            await saveButton(wrapper).trigger("click");
            await flushPromises();

            expect(updateService).toHaveBeenCalledWith("service-1", {
                label: { en: ["Ledger 1"] },
                summary: {},
                required_statement: {
                    label: {},
                    value: { en: ["Museum archives"] },
                },
                behavior: ["paged"],
                viewing_direction: "top-to-bottom",
                image_server: "local",
            });
            expect(wrapper.find(".service-header h1").text()).toBe("Ledger 1");
            expect(document.body.textContent).toContain("Saved");
            expect(saveButton(wrapper).element.disabled).toBe(true);
        });

        it("asks for a title before saving", async () => {
            const { wrapper } = await mountTab();

            await editTitle(wrapper, " ");

            expect(wrapper.find(".service-card").text()).toContain(
                "Give the service a title.",
            );
            expect(saveButton(wrapper).element.disabled).toBe(true);
        });

        it("shows what the server refused, beside each field", async () => {
            const { wrapper } = await mountTab();
            vi.mocked(updateService).mockRejectedValue(
                new ApiError(400, "The service wasn't saved.", {
                    rights: ["Enter a valid URL.", "Use a rights URI."],
                }),
            );

            await choose(wrapper, "service-details-rights", CC_BY_SA);
            await saveButton(wrapper).trigger("click");
            await flushPromises();

            expect(wrapper.find(".details-body > .p-message").text()).toBe(
                "The service wasn't saved.",
            );
            expect(wrapper.find(".service-card").text()).toContain(
                "Enter a valid URL. Use a rights URI.",
            );
            expect(saveButton(wrapper).element.disabled).toBe(false);
        });

        it("says when saving failed for another reason", async () => {
            const { wrapper } = await mountTab();
            vi.mocked(updateService).mockRejectedValue("Offline");

            await editTitle(wrapper, "Ledger 1");
            await saveButton(wrapper).trigger("click");
            await flushPromises();

            expect(wrapper.find(".details-body > .p-message").text()).toBe(
                "Offline",
            );
        });
    });

    describe("leaving with unsaved changes", () => {
        it("names an untitled service, and can't save it without a title", async () => {
            const { wrapper, router } = await mountTab(
                makeService({ label: {} }),
            );
            await wrapper.find("#service-details-summary").setValue("Notes");

            await goTo(
                router,
                "/plugins/arches-iiif/services/service-1/images",
            );
            expect(document.body.textContent).toContain(
                "the details of “Untitled image service”",
            );
            dialogButton("Save and go").click();
            await flushPromises();

            expect(updateService).not.toHaveBeenCalled();
            expect(router.currentRoute.value.name).toBe("service-details");
        });

        it("goes straight to another tab without changes", async () => {
            const { router } = await mountTab();

            await goTo(
                router,
                "/plugins/arches-iiif/services/service-1/images",
            );

            expect(router.currentRoute.value.name).toBe("service-images");
            expect(document.body.querySelector(".p-dialog")).toBeNull();
        });

        it("asks first, and stays when asked to", async () => {
            const { wrapper, router } = await mountTab();
            await editTitle(wrapper, "Ledger 1");

            await goTo(
                router,
                "/plugins/arches-iiif/services/service-1/sections",
            );

            const dialog = document.body.querySelector(".p-dialog")!;
            expect(dialog.textContent).toContain("Leave without saving?");
            expect(dialog.textContent).toContain(
                "You have unsaved changes to the details of “Ledger”. If you go to the Sections tab now, they will be lost.",
            );
            dialogButton("Stay on this page").click();
            await flushPromises();

            expect(router.currentRoute.value.name).toBe("service-details");
            expect(
                (
                    wrapper.find("#service-details-label")
                        .element as HTMLInputElement
                ).value,
            ).toBe("Ledger 1");
        });

        it("leaves without saving", async () => {
            const { wrapper, router } = await mountTab();
            await editTitle(wrapper, "Ledger 1");

            await goTo(
                router,
                "/plugins/arches-iiif/services/service-1/viewer",
            );
            expect(document.body.textContent).toContain("the Viewer tab");
            dialogButton("Leave without saving").click();
            await flushPromises();

            expect(router.currentRoute.value.name).toBe("service-viewer");
            expect(updateService).not.toHaveBeenCalled();
        });

        it("saves and goes, or stays when saving fails", async () => {
            const { wrapper, router } = await mountTab();
            await editTitle(wrapper, "Ledger 1");
            vi.mocked(updateService).mockRejectedValueOnce(
                new Error("Offline"),
            );

            await goTo(router, "/plugins/arches-iiif");
            expect(document.body.textContent).toContain(
                "the list of image services",
            );
            dialogButton("Save and go").click();
            await flushPromises();

            expect(router.currentRoute.value.name).toBe("service-details");
            expect(document.body.querySelector(".p-dialog")).not.toBeNull();

            vi.mocked(updateService).mockResolvedValue(
                makeService({ label: { en: ["Ledger 1"] } }),
            );
            dialogButton("Save and go").click();
            await flushPromises();

            expect(router.currentRoute.value.name).toBe("library");
        });

        it("asks before going to another service, or a page it can't name", async () => {
            const { wrapper, router } = await mountTab();
            await editTitle(wrapper, "Ledger 1");

            await goTo(
                router,
                "/plugins/arches-iiif/services/service-2/details",
            );
            expect(document.body.textContent).toContain(
                "another image service",
            );
            dialogButton("Stay on this page").click();
            await flushPromises();
            expect(router.currentRoute.value.params.serviceId).toBe(
                "service-1",
            );

            await goTo(router, "/plugins/arches-iiif/new");
            expect(document.body.textContent).toContain("another page");
            wrapper.findComponent(LeaveDialog).vm.$emit("stayed");
            wrapper.findComponent(LeaveDialog).vm.$emit("stayed");
            await flushPromises();
            expect(router.currentRoute.value.name).toBe("service-details");
        });

        it("stays when the dialog is closed", async () => {
            const { wrapper, router } = await mountTab();
            await editTitle(wrapper, "Ledger 1");
            await goTo(
                router,
                "/plugins/arches-iiif/services/service-1/images",
            );

            wrapper
                .findComponent(LeaveDialog)
                .findComponent({ name: "Dialog" })
                .vm.$emit("update:visible", false);
            await flushPromises();

            expect(router.currentRoute.value.name).toBe("service-details");
        });

        it("asks the browser before the page unloads", async () => {
            const { wrapper } = await mountTab();
            const event = new Event("beforeunload", { cancelable: true });
            window.dispatchEvent(event);
            expect(event.defaultPrevented).toBe(false);

            await editTitle(wrapper, "Ledger 1");
            const edited = new Event("beforeunload", { cancelable: true });
            window.dispatchEvent(edited);

            expect(edited.defaultPrevented).toBe(true);
        });
    });

    describe("the other cards", () => {
        it("lists the Other fields by level", async () => {
            vi.mocked(fetchFields).mockResolvedValue([
                makeField("collector", "service", "Collector"),
                makeField("box", "image", "Box"),
                makeField("blank", "image", ""),
            ]);
            const { wrapper } = await mountTab();

            expect(
                wrapper
                    .findAll(".other-fields-card .column")
                    .map((column) => column.text()),
            ).toEqual([
                "About this serviceCollector+ Add field" + LATER,
                "Fields on every imageBoxUntitled field+ Add image field" +
                    LATER,
                "Fields on every sectionNone yet.+ Add section field" + LATER,
            ]);
            expect(
                wrapper
                    .findAll(".other-fields-card .add-field")
                    .every(
                        (button) => button.attributes("disabled") !== undefined,
                    ),
            ).toBe(true);
        });

        it("links to the Sections tab, with the count", async () => {
            vi.mocked(fetchSections).mockResolvedValue([
                makeSection("vol-1", 1, 2),
                makeSection("part", 1, 1, { parent: "vol-1" }),
            ]);
            const { wrapper, router } = await mountTab();

            expect(wrapper.find(".sections-link-card h2").text()).toBe(
                "Sections1 section, 1 inside it",
            );
            await wrapper.find(".sections-link-card button").trigger("click");
            await flushPromises();

            expect(router.currentRoute.value.name).toBe("service-sections");
        });

        it("offers to add sections when there are none", async () => {
            const { wrapper } = await mountTab();

            expect(wrapper.find(".sections-link-card").text()).toContain(
                "None yet",
            );
            expect(wrapper.find(".sections-link-card button").text()).toBe(
                "Add sections",
            );
        });

        it("counts only top-level sections when none are inside", async () => {
            vi.mocked(fetchSections).mockResolvedValue([
                makeSection("vol-1", 1, 2),
                makeSection("vol-2", 3, 3),
            ]);
            const { wrapper } = await mountTab();

            expect(wrapper.find(".sections-link-card h2").text()).toBe(
                "Sections2 sections",
            );
        });

        it("says when the images and fields couldn't be loaded", async () => {
            vi.mocked(fetchSections).mockRejectedValue(new Error("Offline"));
            const { wrapper } = await mountTab();

            expect(wrapper.find(".details-body > .p-message").text()).toBe(
                "Offline",
            );
        });
    });

    describe("the manifest panel", () => {
        it("shows the fields as the manifest will, with changes not saved", async () => {
            vi.mocked(fetchFields).mockResolvedValue([
                makeField("collector", "service", "Collector"),
                makeField("unused", "service", "Unused"),
            ]);
            vi.mocked(fetchFieldValues).mockResolvedValue(
                pageOf([
                    {
                        id: "value-1",
                        definition: "collector",
                        image: null,
                        section: null,
                        value: { en: ["A. Smith"] },
                    },
                ]),
            );
            const { wrapper } = await mountTab();

            await choose(wrapper, "service-details-direction", "right-to-left");

            expect(manifest(wrapper)).toMatchObject({
                label: { en: ["Ledger"] },
                metadata: [
                    {
                        label: { en: ["Collector"] },
                        value: { en: ["A. Smith"] },
                    },
                ],
                viewingDirection: "right-to-left",
            });
        });

        it("can be hidden to a rail", async () => {
            const { wrapper } = await mountTab();

            await wrapper.find(".side-panel .hide-panel").trigger("click");

            expect(
                wrapper
                    .findComponent(SidePanel)
                    .find(".panel-rail")
                    .attributes("title"),
            ).toBe("Show the manifest panel");
        });
    });
});

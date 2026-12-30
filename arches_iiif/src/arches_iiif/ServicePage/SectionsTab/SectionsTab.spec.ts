import { enableAutoUnmount, flushPromises } from "@vue/test-utils";
import { defineComponent, h, reactive, ref } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import InputNumber from "openvue/inputnumber";
import Toast from "openvue/toast";

import SectionsTab from "@/arches_iiif/ServicePage/SectionsTab/SectionsTab.vue";
import DeleteSectionDialog from "@/arches_iiif/ServicePage/SectionsTab/components/DeleteSectionDialog.vue";
import { noFilters } from "@/arches_iiif/ServicePage/image-filters.ts";
import { provideService } from "@/arches_iiif/ServicePage/service-context.ts";
import {
    createSection,
    deleteSection,
    fetchFieldValues,
    fetchFields,
    fetchSections,
    fetchServiceImages,
    indentSection,
    outdentSection,
    updateSection,
} from "@/arches_iiif/api.ts";
import {
    makeImages,
    makeSection,
    makeService,
    mountPage,
    pageOf,
} from "@/arches_iiif/test-utils.ts";

import type { DOMWrapper, VueWrapper } from "@vue/test-utils";

import type { Section, Service, ServiceImage } from "@/arches_iiif/types.ts";

vi.mock("@/arches_iiif/api.ts", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/arches_iiif/api.ts")>()),
    fetchServiceImages: vi.fn(),
    fetchFields: vi.fn(),
    fetchFieldValues: vi.fn(),
    fetchSections: vi.fn(),
    createSection: vi.fn(),
    updateSection: vi.fn(),
    deleteSection: vi.fn(),
    indentSection: vi.fn(),
    outdentSection: vi.fn(),
}));

const SECTIONS_PATH = "/plugins/arches-iiif/services/service-1/sections";
const fetchSectionsMock = vi.mocked(fetchSections);
const hostService = ref<Service | null>(null);
const hostFilters = reactive(noFilters());
const reloadService = vi.fn();

// Vol. 1 (1–40) and Vol. 2 (41–80), with the Index (71–80) inside Vol. 2.
const VOL_1 = makeSection("vol-1", 1, 40, { label: { en: ["Vol. 1"] } });
const VOL_2 = makeSection("vol-2", 41, 80, { label: { en: ["Vol. 2"] } });
const INDEX = makeSection("index", 71, 80, {
    parent: "vol-2",
    label: { en: ["Index"] },
});

const Host = defineComponent({
    setup() {
        provideService({
            service: hostService,
            applyService: () => {},
            reload: reloadService,
            filters: hostFilters,
        });
        return () => [h(SectionsTab, { serviceId: "service-1" }), h(Toast)];
    },
});

enableAutoUnmount(afterEach);

beforeEach(() => {
    vi.clearAllMocks();
    hostService.value = makeService();
    Object.assign(hostFilters, noFilters());
    vi.mocked(fetchFields).mockResolvedValue([]);
    vi.mocked(fetchFieldValues).mockResolvedValue(pageOf([]));
    fetchSectionsMock.mockResolvedValue([]);
});

async function mountTab(images: ServiceImage[], sections: Section[] = []) {
    vi.mocked(fetchServiceImages).mockResolvedValue(pageOf(images));
    fetchSectionsMock.mockResolvedValue(sections);
    const mounted = await mountPage(Host, { path: SECTIONS_PATH });
    await flushPromises();
    return mounted;
}

// An element's text, its parts separated by spaces.
function spaced(wrapper: DOMWrapper<Element>): string {
    return [...wrapper.element.children]
        .map((child) => child.textContent!.trim())
        .filter(Boolean)
        .join(" ");
}

function rowTexts(wrapper: VueWrapper): string[] {
    return wrapper.findAll(".section-row .summary").map(spaced);
}

function toolbarButton(
    wrapper: VueWrapper,
    name: string,
): DOMWrapper<HTMLButtonElement> {
    return wrapper
        .findAll<HTMLButtonElement>(".outline-toolbar .action")
        .find((button) => button.text().includes(name))!;
}

async function open(wrapper: VueWrapper, label: string): Promise<void> {
    await wrapper
        .findAll(".section-row .summary")
        .find((summary) => summary.find(".name").text() === label)!
        .trigger("click");
}

function dialogButton(name: string): HTMLButtonElement {
    return [
        ...document.body.querySelectorAll<HTMLButtonElement>(
            ".p-dialog button",
        ),
    ].find((button) => button.textContent?.includes(name))!;
}

describe("SectionsTab", () => {
    describe("without sections", () => {
        it("says a single image can't have sections, and offers more images", async () => {
            const { wrapper, router } = await mountTab(makeImages(1));

            expect(wrapper.find(".empty").text()).toContain(
                "a single image can’t have them",
            );
            expect(wrapper.find(".title-line button").exists()).toBe(false);

            await wrapper.find(".empty button").trigger("click");
            await flushPromises();

            expect(router.currentRoute.value.name).toBe("service-images");
            expect(router.currentRoute.value.query).toEqual({ add: "1" });
        });

        it("adds a section by hand over every image, and opens it", async () => {
            const { wrapper } = await mountTab(makeImages(3));
            const added = makeSection("new", 1, 3, {
                label: { en: ["New section"] },
            });
            vi.mocked(createSection).mockResolvedValue(added);
            fetchSectionsMock.mockResolvedValue([added]);

            expect(wrapper.find(".empty").text()).toContain(
                "front, back and detail",
            );
            await wrapper.find(".empty button").trigger("click");
            await flushPromises();

            expect(createSection).toHaveBeenCalledWith("service-1", {
                first_image: "image-1",
                last_image: "image-3",
                parent: null,
                label: { en: ["New section"] },
            });
            expect(reloadService).toHaveBeenCalled();
            expect(wrapper.find(".done-message").text()).toBe(
                "Added a section at the end.",
            );
            expect(wrapper.find(".section-row.is-open .name").text()).toBe(
                "New section",
            );
            expect(wrapper.find(".empty").exists()).toBe(false);
        });

        it("shows the later ways to create sections disabled", async () => {
            const { wrapper } = await mountTab(makeImages(20));

            const later = wrapper.findAll(".title-line button:disabled");
            expect(later.map((button) => button.text())).toEqual([
                "Create from labels",
                "Create from fields…",
            ]);
        });
    });

    describe("the outline", () => {
        it("lists the sections as a tree with counts and thumbnails", async () => {
            const { wrapper } = await mountTab(makeImages(80), [
                INDEX,
                VOL_2,
                VOL_1,
            ]);

            expect(spaced(wrapper.find(".title-line h2"))).toBe(
                "Sections 2 sections, 1 inside them",
            );
            expect(rowTexts(wrapper)).toEqual([
                "Vol. 1 Images 1–40 · 40 images",
                "Vol. 2 Images 41–80 · 40 images 1 smaller section inside",
                "Index Images 71–80 · 10 images",
            ]);
            const indents = wrapper
                .findAll(".section-list li")
                .map((item) => item.attributes("style"));
            expect(indents).toEqual([
                "padding-inline-start: 0rem;",
                "padding-inline-start: 0rem;",
                "padding-inline-start: 2.6rem;",
            ]);
            expect(
                wrapper.findAll(".section-row")[2].findAll(".thumbnails img")
                    .length,
            ).toBe(3);
            expect(wrapper.find(".outside").exists()).toBe(false);
            expect(wrapper.find(".deep-note").exists()).toBe(false);
        });

        it("names a section of one image, and an untitled one", async () => {
            const { wrapper } = await mountTab(makeImages(5), [
                makeSection("single", 2, 2, { label: {} }),
            ]);

            expect(rowTexts(wrapper)).toEqual([
                "Untitled section Image 2 only",
            ]);
            expect(spaced(wrapper.find(".title-line h2"))).toBe(
                "Sections 1 section",
            );
        });

        it("hides and shows the sections inside one", async () => {
            const { wrapper } = await mountTab(makeImages(80), [
                VOL_1,
                VOL_2,
                INDEX,
            ]);
            const twisty = () => wrapper.find(".section-row .twisty");

            expect(twisty().attributes("aria-label")).toBe(
                "Hide the sections inside Vol. 2",
            );
            await twisty().trigger("click");

            expect(rowTexts(wrapper)).toEqual([
                "Vol. 1 Images 1–40 · 40 images",
                "Vol. 2 Images 41–80 · 40 images 1 smaller section inside 1 hidden",
            ]);
            expect(twisty().attributes("aria-expanded")).toBe("false");
            await twisty().trigger("click");

            expect(rowTexts(wrapper)).toHaveLength(3);
        });

        it("counts the images outside every section", async () => {
            const { wrapper } = await mountTab(makeImages(80), [VOL_1]);

            expect(wrapper.find(".outside strong").text()).toBe(
                "40 images are not in any section",
            );
            expect(
                wrapper.find(".outside button").attributes("disabled"),
            ).toBeDefined();
        });

        it("notes an outline four levels deep", async () => {
            const { wrapper } = await mountTab(makeImages(80), [
                VOL_2,
                makeSection("b", 41, 60, { parent: "vol-2" }),
                makeSection("c", 41, 50, { parent: "b" }),
                makeSection("d", 41, 45, { parent: "c" }),
            ]);

            expect(wrapper.find(".deep-note").text()).toContain(
                "Four or more levels",
            );
        });

        it("says when the images don't load", async () => {
            vi.mocked(fetchServiceImages).mockRejectedValue(
                new Error("Server unavailable"),
            );
            const { wrapper } = await mountPage(Host, { path: SECTIONS_PATH });
            await flushPromises();

            expect(wrapper.find(".sections-tab").text()).toBe(
                "Server unavailable",
            );
        });
    });

    describe("the selected section", () => {
        it("is the first section until one is opened", async () => {
            const { wrapper } = await mountTab(makeImages(80), [
                VOL_1,
                VOL_2,
                INDEX,
            ]);

            expect(
                spaced(wrapper.find(".outline-toolbar .selected-path")),
            ).toBe("Selected: Vol. 1");
            expect(toolbarButton(wrapper, "Indent").element.disabled).toBe(
                true,
            );
            expect(toolbarButton(wrapper, "Indent").attributes("title")).toBe(
                "There is no section just above at this level to put it in",
            );
            expect(toolbarButton(wrapper, "Outdent").attributes("title")).toBe(
                "Already at the top level",
            );

            await open(wrapper, "Index");

            expect(
                spaced(wrapper.find(".outline-toolbar .selected-path")),
            ).toBe("Selected: Vol. 2 › Index");
            expect(toolbarButton(wrapper, "Outdent").element.disabled).toBe(
                false,
            );
            expect(toolbarButton(wrapper, "Outdent").attributes("title")).toBe(
                "Move “Index” out of “Vol. 2”",
            );

            await open(wrapper, "Index");

            expect(wrapper.find(".section-row.is-open").exists()).toBe(false);
        });

        it("indents a section into the one above, which can grow", async () => {
            const { wrapper } = await mountTab(makeImages(80), [VOL_1, VOL_2]);
            await open(wrapper, "Vol. 2");
            expect(toolbarButton(wrapper, "Indent").attributes("title")).toBe(
                "Put “Vol. 2” inside “Vol. 1”",
            );
            const moved = { ...VOL_2, parent: "vol-1" };
            vi.mocked(indentSection).mockResolvedValue({
                section: moved,
                parent_grew: true,
            });
            fetchSectionsMock.mockResolvedValue([
                { ...VOL_1, last_image: "image-80", last_position: 80 },
                moved,
            ]);

            await toolbarButton(wrapper, "Indent").trigger("click");
            await flushPromises();

            expect(indentSection).toHaveBeenCalledWith("service-1", "vol-2");
            expect(wrapper.find(".done-message").text()).toBe(
                "“Vol. 2” is now inside “Vol. 1”, which now runs to image 80 to hold it.",
            );
            expect(rowTexts(wrapper)[0]).toBe(
                "Vol. 1 Images 1–80 · 80 images 1 smaller section inside",
            );
        });

        it("indents without growing the section above", async () => {
            const { wrapper } = await mountTab(makeImages(80), [
                makeSection("all", 1, 80, { label: { en: ["All"] } }),
                VOL_2,
            ]);
            await open(wrapper, "Vol. 2");
            const moved = { ...VOL_2, parent: "all" };
            vi.mocked(indentSection).mockResolvedValue({
                section: moved,
                parent_grew: false,
            });
            fetchSectionsMock.mockResolvedValue([
                makeSection("all", 1, 80, { label: { en: ["All"] } }),
                moved,
            ]);

            await toolbarButton(wrapper, "Indent").trigger("click");
            await flushPromises();

            expect(wrapper.find(".done-message").text()).toBe(
                "“Vol. 2” is now inside “All”.",
            );
        });

        it("outdents to the top, or into the section around the parent", async () => {
            const letters = makeSection("letters", 71, 75, {
                parent: "index",
                label: { en: ["Letters"] },
            });
            const { wrapper } = await mountTab(makeImages(80), [
                VOL_2,
                INDEX,
                letters,
            ]);
            vi.mocked(outdentSection).mockResolvedValue(letters);

            await open(wrapper, "Letters");
            await toolbarButton(wrapper, "Outdent").trigger("click");
            await flushPromises();

            expect(outdentSection).toHaveBeenCalledWith("service-1", "letters");
            expect(wrapper.find(".done-message").text()).toBe(
                "“Letters” moved up a level, into “Vol. 2”.",
            );

            await open(wrapper, "Index");
            await toolbarButton(wrapper, "Outdent").trigger("click");
            await flushPromises();

            expect(wrapper.find(".done-message").text()).toBe(
                "“Index” moved up a level, to the top.",
            );
        });

        it("adds a section after it and a smaller one inside it", async () => {
            const { wrapper } = await mountTab(makeImages(80), [
                VOL_1,
                VOL_2,
                INDEX,
            ]);
            const added = makeSection("new", 61, 63, {
                parent: "vol-2",
                label: { en: ["New section"] },
            });
            vi.mocked(createSection).mockResolvedValue(added);
            fetchSectionsMock.mockResolvedValue([VOL_1, VOL_2, INDEX, added]);

            await open(wrapper, "Vol. 1");
            await toolbarButton(wrapper, "Section after").trigger("click");
            await flushPromises();

            expect(createSection).toHaveBeenLastCalledWith("service-1", {
                first_image: "image-41",
                last_image: "image-41",
                parent: null,
                label: { en: ["New section"] },
            });
            expect(wrapper.find(".done-message").text()).toBe(
                "Added a section after “Vol. 1”.",
            );

            // Hidden sections inside show again to show the new one.
            await wrapper.find(".section-row .twisty").trigger("click");
            await open(wrapper, "Vol. 2");
            await toolbarButton(wrapper, "Smaller section inside").trigger(
                "click",
            );
            await flushPromises();

            expect(createSection).toHaveBeenLastCalledWith("service-1", {
                first_image: "image-41",
                last_image: "image-43",
                parent: "vol-2",
                label: { en: ["New section"] },
            });
            expect(wrapper.find(".done-message").text()).toBe(
                "Added a smaller section inside “Vol. 2”.",
            );
            expect(wrapper.find(".section-row.is-open .name").text()).toBe(
                "New section",
            );
        });

        it("says when a change wasn't saved", async () => {
            const { wrapper } = await mountTab(makeImages(80), [VOL_1, VOL_2]);
            vi.mocked(indentSection).mockRejectedValue(
                new Error("There is no section just above this one."),
            );
            vi.mocked(createSection).mockRejectedValue("Offline");

            await open(wrapper, "Vol. 2");
            await toolbarButton(wrapper, "Indent").trigger("click");
            await flushPromises();

            expect(document.body.textContent).toContain(
                "The sections weren't changed",
            );
            expect(document.body.textContent).toContain(
                "There is no section just above this one.",
            );
            expect(wrapper.find(".done-message").exists()).toBe(false);

            await wrapper.find(".title-line button:enabled").trigger("click");
            await flushPromises();

            expect(document.body.textContent).toContain("Offline");
            expect(wrapper.find(".section-row.is-open .name").text()).toBe(
                "Vol. 2",
            );
        });
    });

    describe("deleting", () => {
        it("keeps the sections inside by default", async () => {
            const { wrapper } = await mountTab(makeImages(80), [
                VOL_1,
                VOL_2,
                INDEX,
            ]);
            vi.mocked(deleteSection).mockResolvedValue();
            fetchSectionsMock.mockResolvedValue([
                VOL_1,
                { ...INDEX, parent: null },
            ]);

            await open(wrapper, "Vol. 2");
            await toolbarButton(wrapper, "Delete").trigger("click");
            await flushPromises();

            const dialog = document.body.querySelector(".p-dialog")!;
            expect(dialog.textContent).toContain("Delete “Vol. 2”?");
            expect(dialog.textContent).toContain(
                "Keep them: 1 smaller section moves up a level, to the top",
            );
            dialogButton("Delete section").click();
            await flushPromises();

            expect(deleteSection).toHaveBeenCalledWith(
                "service-1",
                "vol-2",
                "keep",
            );
            expect(wrapper.find(".done-message").text()).toBe(
                "Deleted “Vol. 2”. 1 smaller section moved up a level. Its images are still in the service.",
            );
            expect(wrapper.find(".section-row.is-open").exists()).toBe(false);
        });

        it("can delete the sections inside too", async () => {
            const letters = makeSection("letters", 71, 75, {
                parent: "index",
                label: { en: ["Letters"] },
            });
            const { wrapper } = await mountTab(makeImages(80), [
                VOL_2,
                INDEX,
                letters,
            ]);
            vi.mocked(deleteSection).mockResolvedValue();
            fetchSectionsMock.mockResolvedValue([]);

            await open(wrapper, "Index");
            await toolbarButton(wrapper, "Delete").trigger("click");
            await flushPromises();
            expect(
                document.body.querySelector(".p-dialog")!.textContent,
            ).toContain(
                "Keep them: 1 smaller section moves up a level, into “Vol. 2”",
            );
            document.body
                .querySelector<HTMLInputElement>("#delete-section-all")!
                .click();
            await flushPromises();
            dialogButton("Delete 2 sections").click();
            await flushPromises();

            expect(deleteSection).toHaveBeenCalledWith(
                "service-1",
                "index",
                "delete",
            );
            expect(wrapper.find(".done-message").text()).toBe(
                "Deleted “Index”. 1 smaller section deleted with it. Its images are still in the service.",
            );
        });

        it("goes back to keeping them, and can be closed", async () => {
            const { wrapper } = await mountTab(makeImages(80), [
                VOL_1,
                VOL_2,
                INDEX,
            ]);
            await open(wrapper, "Vol. 2");
            await toolbarButton(wrapper, "Delete").trigger("click");
            await flushPromises();

            document.body
                .querySelector<HTMLInputElement>("#delete-section-all")!
                .click();
            await flushPromises();
            expect(dialogButton("Delete 2 sections")).toBeDefined();
            document.body
                .querySelector<HTMLInputElement>("#delete-section-keep")!
                .click();
            await flushPromises();
            expect(dialogButton("Delete section")).toBeDefined();
            document.body
                .querySelector<HTMLButtonElement>(".p-dialog-close-button")!
                .click();
            await flushPromises();

            expect(
                wrapper.findComponent(DeleteSectionDialog).props("visible"),
            ).toBe(false);
            expect(deleteSection).not.toHaveBeenCalled();
        });

        it("names an untitled section", async () => {
            const { wrapper } = await mountTab(makeImages(5), [
                makeSection("blank", 1, 2, { label: {} }),
            ]);
            vi.mocked(deleteSection).mockResolvedValue();
            fetchSectionsMock.mockResolvedValue([]);

            await toolbarButton(wrapper, "Delete").trigger("click");
            await flushPromises();
            dialogButton("Delete section").click();
            await flushPromises();

            expect(wrapper.find(".done-message").text()).toBe(
                "Deleted “Untitled section”. Its images are still in the service.",
            );
        });

        it("asks nothing more for a section with none inside", async () => {
            const { wrapper } = await mountTab(makeImages(80), [VOL_1]);
            vi.mocked(deleteSection).mockResolvedValue();
            fetchSectionsMock.mockResolvedValue([]);

            await toolbarButton(wrapper, "Delete").trigger("click");
            await flushPromises();
            expect(
                document.body.querySelector(".p-dialog fieldset"),
            ).toBeNull();
            dialogButton("Cancel").click();
            await flushPromises();

            expect(deleteSection).not.toHaveBeenCalled();

            await toolbarButton(wrapper, "Delete").trigger("click");
            await flushPromises();
            dialogButton("Delete section").click();
            await flushPromises();

            expect(wrapper.find(".done-message").text()).toBe(
                "Deleted “Vol. 1”. Its images are still in the service.",
            );
            expect(wrapper.find(".empty").exists()).toBe(true);
        });
    });

    describe("an open section", () => {
        it("saves a new label in the language shown", async () => {
            const { wrapper } = await mountTab(makeImages(80), [VOL_1]);
            vi.mocked(updateSection).mockResolvedValue(VOL_1);
            await open(wrapper, "Vol. 1");

            expect(wrapper.find(".section-editor .language-code").text()).toBe(
                "EN",
            );
            const label = wrapper.find(".section-editor input");
            await label.setValue("Volume 1");
            await label.trigger("change");
            await flushPromises();

            expect(updateSection).toHaveBeenCalledWith("service-1", "vol-1", {
                label: { en: ["Volume 1"] },
            });
            expect(reloadService).toHaveBeenCalled();
        });

        it("shows a label with no language as such", async () => {
            const { wrapper } = await mountTab(makeImages(5), [
                makeSection("one", 1, 2, { label: { none: ["1"] } }),
            ]);
            await open(wrapper, "1");

            expect(wrapper.find(".section-editor .language-code").text()).toBe(
                "—",
            );
        });

        it("moves its edges, and says why a move wasn't saved", async () => {
            const { wrapper } = await mountTab(makeImages(80), [VOL_2, INDEX]);
            await open(wrapper, "Index");
            const edges = wrapper.findAllComponents(InputNumber);
            vi.mocked(updateSection).mockRejectedValue(
                new Error("A section has to sit inside its parent's images."),
            );

            edges[0].vm.$emit("update:modelValue", 30);
            await edges[0].vm.$nextTick();
            edges[0].vm.$emit("blur", new FocusEvent("blur"));
            await flushPromises();

            expect(updateSection).toHaveBeenCalledWith("service-1", "index", {
                first_image: "image-30",
                last_image: "image-80",
            });
            expect(wrapper.find(".section-editor .save-error").text()).toBe(
                "A section has to sit inside its parent's images.",
            );
            expect(
                wrapper.findAllComponents(InputNumber)[0].props("modelValue"),
            ).toBe(71);
        });

        it("leaves unchanged fields and blank edges alone", async () => {
            const { wrapper } = await mountTab(makeImages(80), [VOL_1]);
            await open(wrapper, "Vol. 1");
            const edges = wrapper.findAllComponents(InputNumber);

            await wrapper.find(".section-editor input").trigger("change");
            edges[0].vm.$emit("update:modelValue", null);
            edges[1].vm.$emit("update:modelValue", null);
            await edges[1].vm.$nextTick();
            await edges[1].find("input").trigger("keydown", { key: "Enter" });
            await flushPromises();

            expect(updateSection).not.toHaveBeenCalled();
            expect(
                wrapper.findAllComponents(InputNumber)[0].props("modelValue"),
            ).toBe(1);
            expect(
                wrapper.findAllComponents(InputNumber)[1].props("modelValue"),
            ).toBe(40);
        });

        it("opens its images on the Images tab and in the Viewer", async () => {
            const { wrapper, router } = await mountTab(makeImages(80), [
                VOL_1,
                VOL_2,
            ]);
            hostFilters.search = "page";
            await open(wrapper, "Vol. 2");
            const action = (name: string) =>
                wrapper
                    .findAll(".section-editor .actions button")
                    .find((button) => button.text() === name)!;

            await action("Open in the Viewer").trigger("click");
            await flushPromises();

            expect(router.currentRoute.value.name).toBe("service-viewer");
            expect(router.currentRoute.value.query).toEqual({ image: "41" });

            await action("Show its images").trigger("click");
            await flushPromises();

            expect(router.currentRoute.value.name).toBe("service-images");
            expect(hostFilters.sectionId).toBe("vol-2");
            expect(hostFilters.search).toBe("");
        });
    });
});

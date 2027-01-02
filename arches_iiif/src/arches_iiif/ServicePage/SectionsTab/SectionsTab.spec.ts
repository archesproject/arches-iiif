import { enableAutoUnmount, flushPromises } from "@vue/test-utils";
import { defineComponent, h, reactive, ref, shallowRef } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import InputNumber from "openvue/inputnumber";
import Toast from "openvue/toast";

import SectionsTab from "@/arches_iiif/ServicePage/SectionsTab/SectionsTab.vue";
import DeleteSectionDialog from "@/arches_iiif/ServicePage/SectionsTab/components/DeleteSectionDialog.vue";
import { noFilters } from "@/arches_iiif/ServicePage/image-filters.ts";
import { provideService } from "@/arches_iiif/ServicePage/service-context.ts";
import {
    createField,
    createSection,
    deleteSection,
    fetchFieldValues,
    fetchFields,
    fetchSections,
    fetchServiceImages,
    indentSection,
    outdentSection,
    replaceSections,
    setFieldValue,
    updateSection,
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

import type { MovedSection } from "@/arches_iiif/ServicePage/section-moves.ts";

import type {
    FieldDefinition,
    FieldValue,
    Section,
    Service,
    ServiceImage,
} from "@/arches_iiif/types.ts";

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
    replaceSections: vi.fn(),
    createField: vi.fn(),
    setFieldValue: vi.fn(),
}));

const SECTIONS_PATH = "/plugins/arches-iiif/services/service-1/sections";
const fetchSectionsMock = vi.mocked(fetchSections);
const hostService = ref<Service | null>(null);
const hostFilters = reactive(noFilters());
const hostMovedSections = ref<MovedSection[]>([]);
// True for a service linked to a partner's manifest.
const hostReadOnly = ref(false);
const hostLanguage = ref("en");
const reloadService = vi.fn();

// Vol. 1 (1–40) and Vol. 2 (41–80), with the Index (71–80) inside Vol. 2.
const VOL_1 = makeSection("vol-1", 1, 40, { label: { en: ["Vol. 1"] } });
const VOL_2 = makeSection("vol-2", 41, 80, { label: { en: ["Vol. 2"] } });
const INDEX = makeSection("index", 71, 80, {
    parent: "vol-2",
    label: { en: ["Index"] },
});

function makeSectionField(id: string, label: string): FieldDefinition {
    return {
        id,
        level: "section",
        label: { en: [label] },
        position: 1,
        filled_count: 1,
        created_at: "",
        updated_at: "",
    };
}

// Images labelled "Vol. 1, p. 1" to "Vol. 1, p. 20", then "Vol. 2, p. 1"
// to "Vol. 2, p. 10".
function makeLabelledImages(): ServiceImage[] {
    return makeImages(30).map((image) => ({
        ...image,
        label: {
            en: [
                image.position <= 20
                    ? `Vol. 1, p. ${image.position}`
                    : `Vol. 2, p. ${image.position - 20}`,
            ],
        },
    }));
}

function makeSectionValue(
    definition: string,
    section: string,
    text: string,
): FieldValue {
    return {
        id: `${definition}-${section}`,
        definition,
        image: null,
        section,
        value: { en: [text] },
    };
}

const Host = defineComponent({
    setup() {
        provideService({
            service: hostService,
            applyService: () => {},
            reload: reloadService,
            filters: hostFilters,
            movedSections: hostMovedSections,
            isReadOnly: hostReadOnly,
            edits: shallowRef(null),
            editingLanguage: hostLanguage,
            unsavedEditors: reactive(new Set<symbol>()),
        });
        return () => [h(SectionsTab, { serviceId: "service-1" }), h(Toast)];
    },
});

enableAutoUnmount(afterEach);

beforeEach(() => {
    vi.clearAllMocks();
    hostService.value = makeService();
    Object.assign(hostFilters, noFilters());
    hostMovedSections.value = [];
    hostReadOnly.value = false;
    hostLanguage.value = "en";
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
        .findAll<HTMLButtonElement>(
            ".section-row.is-selected .row-actions button",
        )
        .find((button) => button.text().includes(name))!;
}

async function open(wrapper: VueWrapper, label: string): Promise<void> {
    await wrapper
        .findAll(".section-row .summary")
        .find((summary) => summary.find(".name").text() === label)!
        .trigger("click");
}

// Types into an input without leaving it (setValue also fires change).
async function typeInto(
    input: DOMWrapper<Element>,
    text: string,
): Promise<void> {
    (input.element as HTMLInputElement).value = text;
    await input.trigger("input");
}

// The open section's own Delete, on its summary line.
function deleteButton(wrapper: VueWrapper): DOMWrapper<HTMLButtonElement> {
    return wrapper.find<HTMLButtonElement>(".section-panel .delete button");
}

function titleButton(
    wrapper: VueWrapper,
    name: string,
): DOMWrapper<HTMLButtonElement> {
    return wrapper
        .findAll<HTMLButtonElement>(".title-line button")
        .find((button) => button.text() === name)!;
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

        it("adds a first section over every image, and opens it", async () => {
            const { wrapper } = await mountTab(makeImages(3));
            const added = makeSection("new", 1, 3, {
                label: { en: ["New section"] },
            });
            vi.mocked(createSection).mockResolvedValue(added);
            fetchSectionsMock.mockResolvedValue([added]);

            expect(wrapper.find(".empty").text()).toContain(
                "front, back and detail",
            );
            expect(wrapper.find(".empty button").text()).toBe(
                "Add first section",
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
            expect(wrapper.find(".done-message span").text()).toBe(
                "Added a section at the end.",
            );
            expect(wrapper.find(".section-row.is-selected .name").text()).toBe(
                "New section",
            );
            expect(wrapper.find(".empty").exists()).toBe(false);
        });

        it("offers to create sections from labels only when they fall into runs", async () => {
            const { wrapper } = await mountTab(makeImages(20));

            expect(
                wrapper
                    .findAll(".title-line button")
                    .map((button) => button.text()),
            ).toEqual(["+ Add section"]);
            expect(wrapper.find(".empty").text()).toContain(
                "front, back and detail",
            );
        });
    });

    describe("creating sections", () => {
        const VOL_1_RUN = makeSection("run-1", 1, 20, {
            label: { en: ["Vol. 1"] },
        });
        const VOL_2_RUN = makeSection("run-2", 21, 30, {
            label: { en: ["Vol. 2"] },
        });

        it("creates one section per run of labels, and can undo it", async () => {
            const { wrapper } = await mountTab(makeLabelledImages());
            vi.mocked(replaceSections).mockResolvedValue([]);

            expect(wrapper.find(".empty").text()).toContain(
                "Your labels start with “Vol. 1”, “Vol. 2”… Create from labels would make 2 sections from them",
            );
            expect(
                titleButton(wrapper, "Create from labels").attributes("title"),
            ).toBe(
                "Makes one section per run of images whose labels start the same way (2 sections)",
            );
            fetchSectionsMock.mockResolvedValue([VOL_1_RUN, VOL_2_RUN]);
            await wrapper.find(".empty button").trigger("click");
            await flushPromises();

            expect(replaceSections).toHaveBeenCalledWith("service-1", [
                {
                    key: "0",
                    parent: null,
                    label: { en: ["Vol. 1"] },
                    first_image: "image-1",
                    last_image: "image-20",
                },
                {
                    key: "1",
                    parent: null,
                    label: { en: ["Vol. 2"] },
                    first_image: "image-21",
                    last_image: "image-30",
                },
            ]);
            expect(wrapper.find(".done-message span").text()).toBe(
                "Created 2 sections from labels.",
            );
            expect(rowTexts(wrapper)).toEqual([
                "Vol. 1 Images 1–20 · 20 images",
                "Vol. 2 Images 21–30 · 10 images",
            ]);

            fetchSectionsMock.mockResolvedValue([]);
            await wrapper.find(".done-message .undo").trigger("click");
            await flushPromises();

            expect(replaceSections).toHaveBeenLastCalledWith("service-1", []);
            expect(wrapper.find(".done-message span").text()).toBe("Undone.");
            expect(wrapper.find(".done-message .undo").exists()).toBe(false);
        });

        it("dismisses the message, and its Undo with it", async () => {
            const { wrapper } = await mountTab(makeLabelledImages());
            vi.mocked(replaceSections).mockResolvedValue([]);
            fetchSectionsMock.mockResolvedValue([VOL_1_RUN, VOL_2_RUN]);
            await wrapper.find(".empty button").trigger("click");
            await flushPromises();
            expect(wrapper.find(".done-message .undo").exists()).toBe(true);

            const dismiss = wrapper.find(".done-message .dismiss");
            expect(dismiss.attributes("aria-label")).toBe("Dismiss");
            await dismiss.trigger("click");

            expect(wrapper.find(".done-message").exists()).toBe(false);
        });

        it("replaces the sections there are from the title line", async () => {
            const { wrapper } = await mountTab(makeLabelledImages(), [
                VOL_1_RUN,
            ]);
            vi.mocked(replaceSections).mockResolvedValue([]);
            fetchSectionsMock.mockResolvedValue([VOL_1_RUN, VOL_2_RUN]);
            await open(wrapper, "Vol. 1");

            await titleButton(wrapper, "Create from labels").trigger("click");
            await flushPromises();

            expect(replaceSections).toHaveBeenCalledTimes(1);
            expect(wrapper.findAll(".section-row")[0].classes()).toContain(
                "is-selected",
            );
        });

        it("says when the sections weren't created", async () => {
            const { wrapper } = await mountTab(makeLabelledImages(), [
                VOL_1_RUN,
            ]);
            vi.mocked(replaceSections).mockRejectedValue(new Error("Offline"));
            await open(wrapper, "Vol. 1");

            await titleButton(wrapper, "Create from labels").trigger("click");
            await flushPromises();

            expect(document.body.textContent).toContain(
                "The sections weren't changed",
            );
            expect(wrapper.find(".section-row.is-selected").exists()).toBe(
                true,
            );
            expect(wrapper.find(".done-message").exists()).toBe(false);
        });
    });

    describe("undo", () => {
        const DATES = makeSectionField("dates", "Dates");

        async function deleteVolume2(wrapper: VueWrapper): Promise<void> {
            vi.mocked(deleteSection).mockResolvedValue();
            fetchSectionsMock.mockResolvedValue([VOL_1]);
            await open(wrapper, "Vol. 2");
            await deleteButton(wrapper).trigger("click");
            await flushPromises();
            dialogButton("Delete").click();
            await flushPromises();
        }

        it("brings back a deleted section with its ids and Other fields", async () => {
            vi.mocked(fetchFields).mockResolvedValue([DATES]);
            vi.mocked(fetchFieldValues).mockResolvedValue(
                pageOf([makeSectionValue("dates", "vol-2", "1925")]),
            );
            const { wrapper } = await mountTab(makeImages(80), [VOL_1, VOL_2]);
            await deleteVolume2(wrapper);
            vi.mocked(replaceSections).mockResolvedValue([]);
            fetchSectionsMock.mockResolvedValue([VOL_1, VOL_2]);

            await wrapper.find(".done-message .undo").trigger("click");
            await flushPromises();

            const tree = vi.mocked(replaceSections).mock.calls[0][1];
            expect(tree.map((entry) => [entry.key, entry.id])).toEqual([
                ["vol-1", "vol-1"],
                ["vol-2", "vol-2"],
            ]);
            expect(tree[1]).toMatchObject({
                parent: null,
                first_image: "image-41",
                last_image: "image-80",
                label: { en: ["Vol. 2"] },
                range_id: "range-vol-2",
                extra_properties: {},
                field_values: [
                    { definition: "dates", value: { en: ["1925"] } },
                ],
            });
            expect(tree[0].field_values).toEqual([]);
            expect(rowTexts(wrapper)).toHaveLength(2);
            await open(wrapper, "Vol. 2");
            expect(
                (
                    wrapper.find(".section-fields .field-row input")
                        .element as HTMLInputElement
                ).value,
            ).toBe("1925");
        });

        it("keeps Undo when undoing fails", async () => {
            const { wrapper } = await mountTab(makeImages(80), [VOL_1, VOL_2]);
            await deleteVolume2(wrapper);
            vi.mocked(replaceSections).mockRejectedValue(new Error("Offline"));

            await wrapper.find(".done-message .undo").trigger("click");
            await flushPromises();

            expect(document.body.textContent).toContain("Offline");
            expect(wrapper.find(".done-message .undo").exists()).toBe(true);
        });

        it("is forgotten after a section's own fields change", async () => {
            vi.mocked(fetchFields).mockResolvedValue([DATES]);
            vi.mocked(fetchFieldValues).mockResolvedValue(
                pageOf([makeSectionValue("dates", "vol-1", "1921")]),
            );
            const { wrapper } = await mountTab(makeImages(80), [VOL_1, VOL_2]);
            await deleteVolume2(wrapper);
            vi.mocked(updateSection).mockResolvedValue(VOL_1);
            vi.mocked(setFieldValue).mockResolvedValue(undefined);
            await open(wrapper, "Vol. 1");

            const input = wrapper.find(".section-fields .field-row input");
            await input.setValue("1922");
            await input.trigger("change");
            await flushPromises();

            expect(wrapper.find(".done-message .undo").exists()).toBe(false);
        });

        it("is forgotten after a label changes", async () => {
            const { wrapper } = await mountTab(makeImages(80), [VOL_1, VOL_2]);
            await deleteVolume2(wrapper);
            vi.mocked(updateSection).mockResolvedValue(VOL_1);
            await open(wrapper, "Vol. 1");

            const label = wrapper.find(".section-editor input");
            await label.setValue("Volume 1");
            await label.trigger("change");
            await flushPromises();

            expect(wrapper.find(".done-message .undo").exists()).toBe(false);
        });

        it("is forgotten after a field is added", async () => {
            vi.mocked(fetchFields).mockResolvedValue([DATES]);
            const { wrapper } = await mountTab(makeImages(80), [VOL_1, VOL_2]);
            await deleteVolume2(wrapper);
            vi.mocked(setFieldValue).mockResolvedValue(undefined);
            await open(wrapper, "Vol. 1");

            await wrapper.find(".section-fields .add-field").trigger("click");
            const [name, value] = wrapper.findAll(".new-field input");
            await name.setValue("Dates");
            await value.setValue("1921");
            await wrapper.find(".new-field").trigger("submit");
            await flushPromises();

            expect(wrapper.find(".done-message .undo").exists()).toBe(false);
        });
    });

    describe("the outline", () => {
        it("lists the sections as a tree with counts", async () => {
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
                "Vol. 2 Images 41–80 · 40 images",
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
            expect(wrapper.find(".section-row img").exists()).toBe(false);
            // The first section is selected until one is picked.
            expect(wrapper.findAll(".section-row")[0].classes()).toContain(
                "is-selected",
            );
            expect(wrapper.find(".section-panel h3 .name").text()).toBe(
                "Vol. 1",
            );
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
                "Sections 1 section · 4 images not in a section",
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
                "Vol. 2 Images 41–80 · 40 images 1 hidden",
            ]);
            expect(twisty().attributes("aria-expanded")).toBe("false");
            await twisty().trigger("click");

            expect(rowTexts(wrapper)).toHaveLength(3);
        });

        it("counts the images outside every section in the heading", async () => {
            const { wrapper } = await mountTab(makeImages(80), [VOL_1]);

            expect(spaced(wrapper.find(".title-line h2"))).toBe(
                "Sections 1 section · 40 images not in a section",
            );
        });

        it("points out the sections moving images changed, until reviewed", async () => {
            hostMovedSections.value = [
                {
                    sectionId: "most",
                    before: { first: 2, last: 70 },
                    beforeIds: [],
                },
                {
                    sectionId: "inner",
                    before: { first: 3, last: 3 },
                    beforeIds: [],
                },
                {
                    sectionId: "deleted",
                    before: { first: 1, last: 1 },
                    beforeIds: [],
                },
            ];
            const { wrapper } = await mountTab(makeImages(80), [
                makeSection("most", 1, 79),
                makeSection("inner", 1, 10, { parent: "most" }),
            ]);

            expect(wrapper.find(".moved-summary span").text()).toBe(
                "Moving images changed 2 sections. Check that they hold the right images.",
            );
            const moved = wrapper.findAll(".section-row.is-moved");
            expect(moved).toHaveLength(2);
            expect(moved[0].find(".reviewed").text()).toBe("Reviewed");
            expect(moved[0].find(".moved-note").text()).toBe(
                "Moving images changed this section. It was images 2–70.",
            );
            expect(moved[1].find(".moved-note").text()).toBe(
                "Moving images changed this section. It was image 3 only.",
            );

            const approveAll = wrapper.find(".moved-summary .reviewed");
            expect(approveAll.text()).toBe("Mark all sections as approved");
            await approveAll.trigger("click");

            expect(hostMovedSections.value).toEqual([]);
            expect(wrapper.find(".moved-summary").exists()).toBe(false);
            expect(wrapper.find(".section-row.is-moved").exists()).toBe(false);
        });

        it("leaves out the note when moving images changed one section", async () => {
            hostMovedSections.value = [
                {
                    sectionId: "vol-1",
                    before: { first: 1, last: 30 },
                    beforeIds: [],
                },
            ];
            const { wrapper } = await mountTab(makeImages(80), [VOL_1]);

            expect(wrapper.find(".moved-summary").exists()).toBe(false);
            expect(
                wrapper.find(".section-row.is-moved .reviewed").exists(),
            ).toBe(true);
        });

        it("counts a single image outside the sections", async () => {
            const { wrapper } = await mountTab(makeImages(80), [
                makeSection("most", 1, 79),
                makeSection("inner", 1, 10, { parent: "most" }),
            ]);

            expect(spaced(wrapper.find(".title-line h2"))).toBe(
                "Sections 1 section, 1 inside it · 1 image not in a section",
            );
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

            // The links show on the selected row only.
            expect(wrapper.findAll(".row-actions")).toHaveLength(1);
            expect(
                wrapper
                    .findAll(".section-row")[0]
                    .find(".row-actions")
                    .exists(),
            ).toBe(true);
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

            expect(toolbarButton(wrapper, "Outdent").element.disabled).toBe(
                false,
            );
            expect(toolbarButton(wrapper, "Outdent").attributes("title")).toBe(
                "Move “Index” out of “Vol. 2”",
            );

            await open(wrapper, "Index");

            // Picking it again keeps it selected.
            expect(wrapper.find(".section-row.is-selected .name").text()).toBe(
                "Index",
            );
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
            expect(wrapper.find(".done-message span").text()).toBe(
                "“Vol. 2” is now inside “Vol. 1”, which now runs to image 80 to hold it.",
            );
            expect(rowTexts(wrapper)[0]).toBe("Vol. 1 Images 1–80 · 80 images");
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

            expect(wrapper.find(".done-message span").text()).toBe(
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
            expect(wrapper.find(".done-message span").text()).toBe(
                "“Letters” moved up a level, into “Vol. 2”.",
            );

            await open(wrapper, "Index");
            await toolbarButton(wrapper, "Outdent").trigger("click");
            await flushPromises();

            expect(wrapper.find(".done-message span").text()).toBe(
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
            expect(wrapper.find(".done-message span").text()).toBe(
                "Added a section after “Vol. 1”.",
            );

            // Hidden sections inside show again to show the new one.
            await wrapper.find(".section-row .twisty").trigger("click");
            await open(wrapper, "Vol. 2");
            await toolbarButton(wrapper, "Inner section").trigger("click");
            await flushPromises();

            expect(createSection).toHaveBeenLastCalledWith("service-1", {
                first_image: "image-41",
                last_image: "image-43",
                parent: "vol-2",
                label: { en: ["New section"] },
            });
            expect(wrapper.find(".done-message span").text()).toBe(
                "Added a smaller section inside “Vol. 2”.",
            );
            expect(wrapper.find(".section-row.is-selected .name").text()).toBe(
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

            await titleButton(wrapper, "+ Add section").trigger("click");
            await flushPromises();

            expect(document.body.textContent).toContain("Offline");
            expect(wrapper.find(".section-row.is-selected .name").text()).toBe(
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
            await deleteButton(wrapper).trigger("click");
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
            expect(wrapper.find(".done-message span").text()).toBe(
                "Deleted “Vol. 2”. 1 smaller section moved up a level. Its images are still in the service.",
            );
            expect(wrapper.findAll(".section-row")[0].classes()).toContain(
                "is-selected",
            );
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
            await deleteButton(wrapper).trigger("click");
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
            expect(wrapper.find(".done-message span").text()).toBe(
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
            await deleteButton(wrapper).trigger("click");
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

            await open(wrapper, "Untitled section");
            await deleteButton(wrapper).trigger("click");
            await flushPromises();
            dialogButton("Delete section").click();
            await flushPromises();

            expect(wrapper.find(".done-message span").text()).toBe(
                "Deleted “Untitled section”. Its images are still in the service.",
            );
        });

        it("asks nothing more for a section with none inside", async () => {
            const { wrapper } = await mountTab(makeImages(80), [VOL_1]);
            vi.mocked(deleteSection).mockResolvedValue();
            fetchSectionsMock.mockResolvedValue([]);

            await open(wrapper, "Vol. 1");
            await deleteButton(wrapper).trigger("click");
            await flushPromises();
            expect(
                document.body.querySelector(".p-dialog fieldset"),
            ).toBeNull();
            dialogButton("Cancel").click();
            await flushPromises();

            expect(deleteSection).not.toHaveBeenCalled();

            await deleteButton(wrapper).trigger("click");
            await flushPromises();
            dialogButton("Delete section").click();
            await flushPromises();

            expect(wrapper.find(".done-message span").text()).toBe(
                "Deleted “Vol. 1”. Its images are still in the service.",
            );
            expect(wrapper.find(".empty").exists()).toBe(true);
        });
    });

    describe("the selected section's panel", () => {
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

        it("shows the selected section beside the outline, with Save and Delete", async () => {
            const { wrapper } = await mountTab(makeImages(80), [
                VOL_1,
                VOL_2,
                INDEX,
            ]);
            const panel = (): DOMWrapper<Element> =>
                wrapper.find(".section-panel");

            expect(panel().find("h3 .name").text()).toBe("Vol. 1");
            expect(panel().find(".path").exists()).toBe(false);
            expect(panel().find(".section-editor").exists()).toBe(true);
            await open(wrapper, "Index");

            expect(panel().find(".path").text()).toBe("Vol. 2");
            expect(panel().find("h3").text()).toBe(
                "Index" + "Images 71–80 · 10 images",
            );
            expect(panel().find(".save").text()).toBe("Save");
            expect(deleteButton(wrapper).attributes("aria-label")).toBe(
                "Delete Index",
            );
            expect(
                wrapper.find<HTMLInputElement>("#section-label-index").element
                    .value,
            ).toBe("Index");
        });

        it("folds and unfolds the whole outline", async () => {
            const { wrapper } = await mountTab(makeImages(80), [
                VOL_1,
                VOL_2,
                INDEX,
            ]);

            await wrapper.find(".tree-tools .collapse-all").trigger("click");
            expect(rowTexts(wrapper)).toHaveLength(2);
            await wrapper.find(".tree-tools .expand-all").trigger("click");
            expect(rowTexts(wrapper)).toHaveLength(3);
        });

        it("explains the order, and offers no folding when no section is inside another", async () => {
            const { wrapper } = await mountTab(makeImages(80), [VOL_1, VOL_2]);

            expect(wrapper.find(".tree-tools .expand-all").exists()).toBe(
                false,
            );
            expect(wrapper.find(".tree-tools .order-note").text()).toBe(
                "Listed in image order: by first image, and of two that start together, the longer first. To move a section, change its From and To images.",
            );
        });

        it("saves the label and edges still being typed in one change with Save, then says so", async () => {
            hostMovedSections.value = [
                {
                    sectionId: "vol-2",
                    before: { first: 1, last: 2 },
                    beforeIds: [],
                },
                {
                    sectionId: "index",
                    before: { first: 1, last: 2 },
                    beforeIds: [],
                },
            ];
            const { wrapper } = await mountTab(makeImages(80), [VOL_2, INDEX]);
            vi.mocked(updateSection).mockResolvedValue(INDEX);
            await open(wrapper, "Index");

            await typeInto(wrapper.find(".section-editor input"), "Indexes");
            const edges = wrapper.findAllComponents(InputNumber);
            edges[0].vm.$emit("update:modelValue", 70);
            await edges[0].vm.$nextTick();
            const save = wrapper.find(".section-panel .save");
            const press = new MouseEvent("mousedown", { cancelable: true });
            save.element.dispatchEvent(press);
            expect(press.defaultPrevented).toBe(true);
            vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
            try {
                await save.trigger("click");
                await flushPromises();

                expect(updateSection).toHaveBeenCalledTimes(1);
                expect(updateSection).toHaveBeenCalledWith(
                    "service-1",
                    "index",
                    {
                        label: { en: ["Indexes"] },
                        first_image: "image-70",
                        last_image: "image-80",
                    },
                );
                expect(wrapper.find(".section-panel .saved").text()).toBe(
                    "Saved",
                );
                expect(hostMovedSections.value.map((m) => m.sectionId)).toEqual(
                    ["vol-2"],
                );

                vi.advanceTimersByTime(3000);
                await flushPromises();
                expect(wrapper.find(".section-panel .saved").exists()).toBe(
                    false,
                );
            } finally {
                vi.useRealTimers();
            }
        });

        it("doesn't save again when Save disables the field being typed in", async () => {
            const { wrapper } = await mountTab(makeImages(80), [VOL_1]);
            let finishSaving = (): void => {};
            vi.mocked(updateSection).mockReturnValue(
                new Promise((resolve) => {
                    finishSaving = () => resolve(VOL_1);
                }),
            );
            await open(wrapper, "Vol. 1");
            const label = wrapper.find(".section-editor input");

            await typeInto(label, "Volume 1");
            await wrapper.find(".section-panel .save").trigger("click");
            // Disabling it fires change; trigger() skips a disabled field.
            label.element.dispatchEvent(new Event("change"));
            wrapper
                .findAllComponents(InputNumber)[0]
                .vm.$emit("blur", new FocusEvent("blur"));
            await flushPromises();
            finishSaving();
            await flushPromises();

            expect(updateSection).toHaveBeenCalledTimes(1);
        });

        it("says Saved with nothing to save, until another section opens", async () => {
            const { wrapper } = await mountTab(makeImages(80), [VOL_1, VOL_2]);
            await open(wrapper, "Vol. 1");

            await wrapper.find(".section-panel .save").trigger("click");
            await flushPromises();

            expect(updateSection).not.toHaveBeenCalled();
            expect(wrapper.find(".section-panel .saved").exists()).toBe(true);

            await open(wrapper, "Vol. 2");
            await open(wrapper, "Vol. 1");
            expect(wrapper.find(".section-panel .saved").exists()).toBe(false);
        });

        it("doesn't say Saved when Save fails", async () => {
            const { wrapper } = await mountTab(makeImages(80), [VOL_1]);
            vi.mocked(updateSection).mockRejectedValue(new Error("Offline"));
            await open(wrapper, "Vol. 1");

            await typeInto(wrapper.find(".section-editor input"), "Volume 1");
            await wrapper.find(".section-panel .save").trigger("click");
            await flushPromises();

            expect(wrapper.find(".section-editor .save-error").text()).toBe(
                "Offline",
            );
            expect(wrapper.find(".section-panel .saved").exists()).toBe(false);
        });

        it("puts back what's typed and not saved with Cancel", async () => {
            const { wrapper } = await mountTab(makeImages(80), [VOL_1]);
            vi.mocked(updateSection).mockRejectedValue(new Error("Offline"));
            await open(wrapper, "Vol. 1");
            const cancel = wrapper.find<HTMLButtonElement>(
                ".section-panel .cancel",
            );
            expect(cancel.text()).toBe("Cancel");
            expect(cancel.element.disabled).toBe(true);

            const label = wrapper.find<HTMLInputElement>(
                ".section-editor input",
            );
            await typeInto(label, "Volume 1");
            const edges = wrapper.findAllComponents(InputNumber);
            edges[1].vm.$emit("update:modelValue", 30);
            await flushPromises();
            await wrapper.find(".section-panel .save").trigger("click");
            await flushPromises();
            expect(wrapper.find(".section-editor .save-error").exists()).toBe(
                true,
            );
            // A failed save puts the fields back; type again.
            await typeInto(label, "Volume 1");
            expect(cancel.element.disabled).toBe(false);
            // Like Save, it keeps the focus in the field, which would save.
            const press = new MouseEvent("mousedown", { cancelable: true });
            cancel.element.dispatchEvent(press);
            expect(press.defaultPrevented).toBe(true);

            await cancel.trigger("click");
            await flushPromises();

            expect(label.element.value).toBe("Vol. 1");
            expect(edges[1].props("modelValue")).toBe(40);
            expect(wrapper.find(".section-editor .save-error").exists()).toBe(
                false,
            );
            expect(cancel.element.disabled).toBe(true);
            expect(updateSection).toHaveBeenCalledTimes(1);
        });

        it("edits the label in the page's editing language", async () => {
            hostLanguage.value = "fr";
            const { wrapper } = await mountTab(makeImages(80), [VOL_1]);
            vi.mocked(updateSection).mockResolvedValue(VOL_1);
            await open(wrapper, "Vol. 1");

            expect(wrapper.find(".section-editor .language-code").text()).toBe(
                "FR",
            );
            expect(
                wrapper
                    .find(".section-editor .language-code")
                    .attributes("title"),
            ).toBe(
                "Editing the French value. Switch languages with the language tags on the Details tab or an image panel.",
            );
            const label = wrapper.find<HTMLInputElement>(
                ".section-editor input",
            );
            expect(label.element.value).toBe("");
            expect(label.attributes("placeholder")).toBe("Vol. 1 (English)");

            await label.setValue("Volume 1");
            await label.trigger("change");
            await flushPromises();

            expect(updateSection).toHaveBeenCalledWith("service-1", "vol-1", {
                label: { en: ["Vol. 1"], fr: ["Volume 1"] },
            });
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

        it("stops pointing out a moved section once reviewed or its images are set", async () => {
            hostMovedSections.value = [
                {
                    sectionId: "vol-2",
                    before: { first: 1, last: 2 },
                    beforeIds: [],
                },
                {
                    sectionId: "index",
                    before: { first: 1, last: 2 },
                    beforeIds: [],
                },
            ];
            const { wrapper } = await mountTab(makeImages(80), [VOL_2, INDEX]);
            const reviewed = wrapper.find(".section-row.is-moved .reviewed");
            expect(reviewed.text()).toBe("Reviewed");
            expect(reviewed.attributes("aria-label")).toBe(
                "Mark Vol. 2 as reviewed",
            );

            await reviewed.trigger("click");
            expect(hostMovedSections.value.map((m) => m.sectionId)).toEqual([
                "index",
            ]);

            // A label alone, or an edge that isn't saved, leaves it marked.
            await open(wrapper, "Index");
            vi.mocked(updateSection).mockResolvedValue(INDEX);
            await typeInto(wrapper.find(".section-editor input"), "Indexes");
            await wrapper.find(".section-panel .save").trigger("click");
            await flushPromises();
            vi.mocked(updateSection).mockRejectedValueOnce(new Error("No"));
            const edges = wrapper.findAllComponents(InputNumber);
            edges[0].vm.$emit("update:modelValue", 72);
            await edges[0].vm.$nextTick();
            edges[0].vm.$emit("blur", new FocusEvent("blur"));
            await flushPromises();
            expect(hostMovedSections.value).toHaveLength(1);

            edges[0].vm.$emit("update:modelValue", 73);
            await edges[0].vm.$nextTick();
            edges[0].vm.$emit("blur", new FocusEvent("blur"));
            await flushPromises();
            expect(hostMovedSections.value).toEqual([]);
            expect(wrapper.find(".section-row.is-moved").exists()).toBe(false);
        });

        it("moves its edges, and says why a move wasn't saved", async () => {
            const { wrapper } = await mountTab(makeImages(80), [VOL_2, INDEX]);
            await open(wrapper, "Index");
            const edges = wrapper.findAllComponents(InputNumber);
            vi.mocked(updateSection).mockRejectedValue(
                new Error("A section has to sit inside its parent's images."),
            );

            edges[0].vm.$emit("update:modelValue", 72);
            await edges[0].vm.$nextTick();
            edges[0].vm.$emit("blur", new FocusEvent("blur"));
            await flushPromises();

            expect(updateSection).toHaveBeenCalledWith("service-1", "index", {
                first_image: "image-72",
                last_image: "image-80",
            });
            expect(wrapper.find(".section-editor .save-error").text()).toBe(
                "A section has to sit inside its parent's images.",
            );
            expect(
                wrapper.findAllComponents(InputNumber)[0].props("modelValue"),
            ).toBe(71);
        });

        describe("an inner section's edges", () => {
            const CHAPTER = makeSection("chapter", 11, 20, {
                parent: "vol-1",
                label: { en: ["Chapter"] },
            });

            async function openChapter() {
                const mounted = await mountTab(makeImages(80), [
                    VOL_1,
                    CHAPTER,
                ]);
                await open(mounted.wrapper, "Chapter");
                return mounted;
            }

            async function typeEdge(
                wrapper: VueWrapper,
                index: number,
                value: number | null,
            ): Promise<void> {
                wrapper
                    .findAllComponents(InputNumber)
                    [index].vm.$emit("input", { value });
                await flushPromises();
            }

            it("says which of its parent's images it can use", async () => {
                const { wrapper } = await openChapter();

                expect(wrapper.find(".range-hint").text()).toBe(
                    "Inside “Vol. 1”, so it can only use images 1–40.",
                );
                await open(wrapper, "Vol. 1");
                expect(wrapper.find(".range-hint").exists()).toBe(false);
            });

            it("warns of an end after its parent's, and doesn't save it", async () => {
                const { wrapper } = await openChapter();

                await typeEdge(wrapper, 1, 45);

                expect(wrapper.find(".range-warning").text()).toBe(
                    "An inner section can't end after its parent section: “Vol. 1” ends at image 40.",
                );
                expect(wrapper.find(".range-hint").exists()).toBe(false);
                wrapper
                    .findAllComponents(InputNumber)[1]
                    .vm.$emit("blur", new FocusEvent("blur"));
                await wrapper.find(".section-panel .save").trigger("click");
                await flushPromises();

                expect(updateSection).not.toHaveBeenCalled();
                expect(wrapper.find(".section-panel .saved").exists()).toBe(
                    false,
                );

                await typeEdge(wrapper, 1, 40);
                expect(wrapper.find(".range-warning").exists()).toBe(false);
            });

            async function pickTile(
                wrapper: VueWrapper,
                position: number,
            ): Promise<void> {
                await wrapper
                    .findAll(".section-images .image-tile")
                    .find(
                        (tile) => tile.find(".number").text() === `${position}`,
                    )!
                    .trigger("click");
            }

            function edgeButtons(wrapper: VueWrapper): [string, boolean][] {
                return wrapper
                    .findAll<HTMLButtonElement>(".edge-moves button")
                    .map((button) => [button.text(), button.element.disabled]);
            }

            it("can't move its start to an image before its parent's", async () => {
                const { wrapper } = await mountTab(makeImages(80), [
                    VOL_2,
                    makeSection("early", 41, 45, {
                        parent: "vol-2",
                        label: { en: ["Early"] },
                    }),
                ]);
                await open(wrapper, "Early");

                await pickTile(wrapper, 38);

                expect(edgeButtons(wrapper)).toEqual([
                    ["Start “Early” here", true],
                    ["End it here", true],
                    ["Start a smaller section here", true],
                ]);
                expect(wrapper.find(".parent-warning").text()).toBe(
                    "An inner section can't start before its parent section: “Vol. 2” starts at image 41.",
                );

                await pickTile(wrapper, 43);
                expect(wrapper.find(".parent-warning").exists()).toBe(false);
                expect(edgeButtons(wrapper)[0]).toEqual([
                    "Start “Early” here",
                    false,
                ]);
            });

            it("can't move its end to an image after its parent's", async () => {
                const { wrapper } = await mountTab(makeImages(80), [
                    VOL_1,
                    makeSection("late", 36, 40, {
                        parent: "vol-1",
                        label: { en: ["Late"] },
                    }),
                ]);
                await open(wrapper, "Late");

                await pickTile(wrapper, 42);

                expect(edgeButtons(wrapper)[1]).toEqual(["End it here", true]);
                expect(wrapper.find(".parent-warning").text()).toBe(
                    "An inner section can't end after its parent section: “Vol. 1” ends at image 40.",
                );
            });

            it("warns of a start before its parent's, but not of a cleared one", async () => {
                const { wrapper } = await mountTab(makeImages(80), [
                    VOL_2,
                    INDEX,
                ]);
                await open(wrapper, "Index");

                await typeEdge(wrapper, 0, 30);

                expect(wrapper.find(".range-warning").text()).toBe(
                    "An inner section can't start before its parent section: “Vol. 2” starts at image 41.",
                );

                await typeEdge(wrapper, 0, null);
                expect(wrapper.find(".range-warning").exists()).toBe(false);
            });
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

    describe("an open section's images", () => {
        function tileTexts(wrapper: VueWrapper): string[] {
            return wrapper.findAll(".image-tile").map((tile) => {
                const stripe = tile.find(".stripe").classes();
                return [
                    tile.find(".number").text(),
                    tile.classes("outside") ? "o" : "",
                    stripe.includes("in-child") ? "c" : "",
                    tile.find(".edge").exists()
                        ? `[${tile.find(".edge").text()}]`
                        : "",
                ].join("");
            });
        }

        function tile(wrapper: VueWrapper, position: number) {
            return wrapper
                .findAll(".image-tile")
                .find(
                    (each) => each.find(".number").text() === String(position),
                )!;
        }

        function moveButton(wrapper: VueWrapper, name: string) {
            return wrapper
                .findAll<HTMLButtonElement>(".edge-moves button")
                .find((button) => button.text().startsWith(name))!;
        }

        it("shows the section with four images either side", async () => {
            const { wrapper } = await mountTab(makeImages(20), [
                makeSection("part", 6, 12, { label: { en: ["Part"] } }),
                makeSection("inner", 8, 9, {
                    parent: "part",
                    label: { en: ["Inner"] },
                }),
            ]);
            await open(wrapper, "Part");

            expect(tileTexts(wrapper)).toEqual([
                "2o",
                "3o",
                "4o",
                "5o",
                "6[Starts]",
                "7",
                "8c",
                "9c",
                "10",
                "11",
                "12[Ends]",
                "13o",
                "14o",
                "15o",
                "16o",
            ]);
            expect(wrapper.find(".section-images .note").text()).toBe(
                "Images 2–16: the section, plus 4 on each side so you can move its edges.",
            );
            expect(wrapper.find(".children-legend").text()).toBe(
                "Inner (inside)",
            );
            expect(tile(wrapper, 2).attributes("title")).toBe("#2 Page 2");
        });

        it("stops at the first and last image", async () => {
            const images = makeImages(5);
            images[1] = makeImage(2, { label: {} });
            images[2] = makeImage(3, { label: {}, file_name: "" });
            const { wrapper } = await mountTab(images, [
                makeSection("all", 1, 5, { label: { en: ["All"] } }),
            ]);
            await open(wrapper, "All");

            expect(tile(wrapper, 2).attributes("title")).toBe("#2 page-2.jpg");
            expect(tile(wrapper, 3).attributes("title")).toBe(
                "#3 Untitled image",
            );

            expect(tileTexts(wrapper)).toEqual([
                "1[Starts]",
                "2",
                "3",
                "4",
                "5[Ends]",
            ]);
            expect(wrapper.find(".children-legend").exists()).toBe(false);
        });

        it("moves the start or end to a picked image", async () => {
            const part = makeSection("part", 6, 12, {
                label: { en: ["Part"] },
            });
            const { wrapper } = await mountTab(makeImages(20), [part]);
            vi.mocked(updateSection).mockResolvedValue(part);
            await open(wrapper, "Part");

            await tile(wrapper, 4).trigger("click");
            expect(wrapper.find(".edge-moves .picked-name").text()).toBe(
                "#4 Page 4",
            );
            expect(tile(wrapper, 4).attributes("aria-pressed")).toBe("true");
            expect(moveButton(wrapper, "End it here").element.disabled).toBe(
                true,
            );
            expect(
                moveButton(wrapper, "Start a smaller").element.disabled,
            ).toBe(true);
            await moveButton(wrapper, "Start “Part” here").trigger("click");
            await flushPromises();

            expect(updateSection).toHaveBeenLastCalledWith(
                "service-1",
                "part",
                {
                    first_image: "image-4",
                    last_image: "image-12",
                },
            );
            expect(wrapper.find(".edge-moves").exists()).toBe(false);

            await tile(wrapper, 14).trigger("click");
            expect(
                moveButton(wrapper, "Start “Part” here").element.disabled,
            ).toBe(true);
            await moveButton(wrapper, "End it here").trigger("click");
            await flushPromises();

            expect(updateSection).toHaveBeenLastCalledWith(
                "service-1",
                "part",
                {
                    first_image: "image-6",
                    last_image: "image-14",
                },
            );
        });

        it("doesn't move an edge onto itself, and unpicks on a second click", async () => {
            const { wrapper } = await mountTab(makeImages(20), [
                makeSection("part", 6, 12, { label: { en: ["Part"] } }),
            ]);
            await open(wrapper, "Part");

            await tile(wrapper, 6).trigger("click");
            expect(
                moveButton(wrapper, "Start “Part” here").element.disabled,
            ).toBe(true);
            await tile(wrapper, 12).trigger("click");
            expect(moveButton(wrapper, "End it here").element.disabled).toBe(
                true,
            );
            await tile(wrapper, 12).trigger("click");

            expect(wrapper.find(".edge-moves").exists()).toBe(false);
        });

        it("starts a smaller section at a picked image", async () => {
            const part = makeSection("part", 6, 12, {
                label: { en: ["Part"] },
            });
            const { wrapper } = await mountTab(makeImages(20), [part]);
            const added = makeSection("new", 11, 12, {
                parent: "part",
                label: { en: ["New section"] },
            });
            vi.mocked(createSection).mockResolvedValue(added);
            fetchSectionsMock.mockResolvedValue([part, added]);
            await open(wrapper, "Part");

            await tile(wrapper, 11).trigger("click");
            await moveButton(wrapper, "Start a smaller").trigger("click");
            await flushPromises();

            expect(createSection).toHaveBeenCalledWith("service-1", {
                first_image: "image-11",
                last_image: "image-12",
                parent: "part",
                label: { en: ["New section"] },
            });
            expect(wrapper.find(".done-message span").text()).toBe(
                "Added a smaller section inside “Part”, from image 11.",
            );
            expect(wrapper.find(".section-row.is-selected .name").text()).toBe(
                "New section",
            );
        });
    });

    describe("an open section's Other fields", () => {
        const DATES = makeSectionField("dates", "Dates");
        const CLERK = makeSectionField("clerk", "Clerk");

        async function mountWithFields(values: FieldValue[]) {
            vi.mocked(fetchFields).mockResolvedValue([DATES, CLERK]);
            vi.mocked(fetchFieldValues).mockResolvedValue(pageOf(values));
            const mounted = await mountTab(makeImages(80), [VOL_1, VOL_2]);
            await open(mounted.wrapper, "Vol. 1");
            return mounted;
        }

        function fieldRows(wrapper: VueWrapper): string[] {
            return wrapper
                .findAll(".section-fields .field-row:not(.new-field)")
                .map(
                    (row) =>
                        `${row.find("label").text()}: ${(row.find("input").element as HTMLInputElement).value}`,
                );
        }

        it("lists the fields this section has a value for", async () => {
            const { wrapper } = await mountWithFields([
                makeSectionValue("dates", "vol-1", "1921–1930"),
                makeSectionValue("clerk", "vol-2", "A. Smith"),
            ]);

            expect(fieldRows(wrapper)).toEqual(["Dates: 1921–1930"]);
            expect(wrapper.find(".section-fields .none").exists()).toBe(false);
        });

        it("says when there are none", async () => {
            const { wrapper } = await mountWithFields([]);

            expect(wrapper.find(".section-fields .none").text()).toContain(
                "None.",
            );
        });

        it("changes and removes a value", async () => {
            const { wrapper } = await mountWithFields([
                makeSectionValue("dates", "vol-1", "1921–1930"),
            ]);
            vi.mocked(setFieldValue).mockResolvedValue(undefined);
            const input = wrapper.find(".section-fields .field-row input");
            expect(input.classes()).not.toContain("read-only");
            expect(
                wrapper.find(".section-editor .own-fields").classes(),
            ).not.toContain("read-only");

            await input.setValue("1921–1931");
            await input.trigger("change");
            await flushPromises();

            expect(setFieldValue).toHaveBeenLastCalledWith(
                "service-1",
                "dates",
                { en: ["1921–1931"] },
                { section: "vol-1" },
            );
            expect(fieldRows(wrapper)).toEqual(["Dates: 1921–1931"]);

            await wrapper
                .find(".section-fields .remove-field")
                .trigger("click");
            await flushPromises();

            expect(setFieldValue).toHaveBeenLastCalledWith(
                "service-1",
                "dates",
                {},
                { section: "vol-1" },
            );
            expect(fieldRows(wrapper)).toEqual([]);
        });

        it("adds a value to a field the service has, by name", async () => {
            const { wrapper } = await mountWithFields([]);
            vi.mocked(setFieldValue).mockResolvedValue(undefined);

            await wrapper.find(".section-fields .add-field").trigger("click");
            const options = wrapper
                .findAll(".section-fields datalist option")
                .map((option) => option.attributes("value"));
            expect(options).toEqual(["Dates", "Clerk"]);
            const [name, value] = wrapper.findAll(".new-field input");
            const addButton = () =>
                wrapper
                    .findAll<HTMLButtonElement>(".new-field button")
                    .find((button) => button.text() === "Add")!;
            await name.setValue("dates");
            expect(addButton().element.disabled).toBe(true);
            await value.setValue("1921–1930");
            await wrapper.find(".new-field").trigger("submit");
            await flushPromises();

            expect(createField).not.toHaveBeenCalled();
            expect(setFieldValue).toHaveBeenCalledWith(
                "service-1",
                "dates",
                { en: ["1921–1930"] },
                { section: "vol-1" },
            );
            expect(fieldRows(wrapper)).toEqual(["Dates: 1921–1930"]);
            expect(wrapper.find(".new-field").exists()).toBe(false);
        });

        it("sets up a new field for sections when the name is new", async () => {
            const { wrapper } = await mountWithFields([]);
            vi.mocked(createField).mockResolvedValue(
                makeSectionField("locality", "Locality"),
            );
            vi.mocked(setFieldValue).mockResolvedValue(undefined);

            await wrapper.find(".section-fields .add-field").trigger("click");
            const [name, value] = wrapper.findAll(".new-field input");
            await name.setValue(" Locality ");
            await value.setValue("North ridge");
            await wrapper.find(".new-field").trigger("submit");
            await flushPromises();

            expect(createField).toHaveBeenCalledWith("service-1", "section", {
                en: ["Locality"],
            });
            expect(fieldRows(wrapper)).toEqual(["Locality: North ridge"]);
        });

        it("can stop adding, and says when a value wasn't saved", async () => {
            const { wrapper } = await mountWithFields([
                makeSectionValue("dates", "vol-1", "1921–1930"),
            ]);
            vi.mocked(setFieldValue).mockRejectedValue(new Error("Offline"));

            await wrapper.find(".section-fields .add-field").trigger("click");
            await wrapper
                .findAll(".new-field button")
                .find((button) => button.text() === "Cancel")!
                .trigger("click");
            expect(wrapper.find(".new-field").exists()).toBe(false);

            await wrapper
                .find(".section-fields .remove-field")
                .trigger("click");
            await flushPromises();

            expect(document.body.textContent).toContain(
                "The field wasn't saved",
            );
            expect(fieldRows(wrapper)).toEqual(["Dates: 1921–1930"]);
        });

        it("names an untitled field, and says when a new one wasn't set up", async () => {
            vi.mocked(fetchFields).mockResolvedValue([{ ...DATES, label: {} }]);
            vi.mocked(fetchFieldValues).mockResolvedValue(
                pageOf([makeSectionValue("dates", "vol-1", "1921")]),
            );
            vi.mocked(createField).mockRejectedValue("Refused");
            const { wrapper } = await mountTab(makeImages(80), [VOL_1]);
            await open(wrapper, "Vol. 1");

            expect(fieldRows(wrapper)).toEqual(["Untitled field: 1921"]);
            await wrapper.find(".section-fields .add-field").trigger("click");
            const [name, value] = wrapper.findAll(".new-field input");
            await name.setValue("Locality");
            await value.setValue("North ridge");
            await wrapper.find(".new-field").trigger("submit");
            await flushPromises();

            expect(document.body.textContent).toContain("Refused");
        });
    });

    describe("images not in a section", () => {
        // Images 11–20, 41–60 and 80 are in no section.
        const FRONT = makeSection("front", 1, 10, {
            label: { en: ["Front"] },
        });
        const MIDDLE = makeSection("middle", 21, 40, {
            label: { en: ["Middle"] },
        });
        const PART = makeSection("part", 21, 30, {
            parent: "middle",
            label: { en: ["Part"] },
        });
        const BACK = makeSection("back", 61, 79, { label: { en: ["Back"] } });
        const SECTIONS = [BACK, PART, MIDDLE, FRONT];

        function entryTexts(wrapper: VueWrapper): string[] {
            return wrapper
                .findAll(".section-list li")
                .map((item) =>
                    item.find(".gap-row").exists()
                        ? spaced(item.find(".gap-row"))
                        : spaced(item.find(".summary")),
                );
        }

        async function pickGap(wrapper: VueWrapper, index: number) {
            await wrapper.findAll(".gap-row")[index].trigger("click");
        }

        it("lists each run in its place between the sections", async () => {
            const { wrapper } = await mountTab(makeImages(80), SECTIONS);

            expect(entryTexts(wrapper)).toEqual([
                "Front Images 1–10 · 10 images",
                "Not in a section Images 11–20 · 10 images",
                "Middle Images 21–40 · 20 images",
                "Part Images 21–30 · 10 images",
                "Not in a section Images 41–60 · 20 images",
                "Back Images 61–79 · 19 images",
                "Not in a section Image 80 only",
            ]);
            const indents = wrapper
                .findAll(".section-list li")
                .map((item) => item.attributes("style"));
            expect(indents[1]).toBe("padding-inline-start: 0rem;");
            expect(spaced(wrapper.find(".title-line h2"))).toBe(
                "Sections 3 sections, 1 inside them · 31 images not in a section",
            );
            expect(wrapper.find(".gap-row.is-selected").exists()).toBe(false);
        });

        it("shows a picked run beside the outline, instead of a section", async () => {
            const { wrapper, router } = await mountTab(
                makeImages(80),
                SECTIONS,
            );

            await pickGap(wrapper, 0);
            await flushPromises();

            expect(router.currentRoute.value.name).toBe("service-sections");
            const gapRow = wrapper.findAll(".gap-row")[0];
            expect(gapRow.classes()).toContain("is-selected");
            expect(gapRow.attributes("aria-current")).toBe("true");
            expect(wrapper.find(".section-row.is-selected").exists()).toBe(
                false,
            );
            expect(wrapper.find(".section-panel").exists()).toBe(false);
            const panel = wrapper.find(".gap-panel");
            expect(panel.find("h3").text()).toBe("Images 11–20 · 10 images");
            expect(panel.find(".note").text()).toBe(
                "Viewers still show these images, in order; they just aren't in the table of contents. To list them there, add them to a section beside them or make a section of their own.",
            );
            const tiles = panel.findAll(".image-tile");
            expect(tiles.map((tile) => tile.find(".number").text())).toEqual([
                "11",
                "12",
                "13",
                "14",
                "15",
                "16",
                "17",
                "18",
                "19",
                "20",
            ]);
            expect(tiles[0].attributes("title")).toBe(
                "Open image 11 in the Viewer",
            );
            expect(
                panel.findAll(".gap-actions button").map((b) => b.text()),
            ).toEqual([
                "Add to “Front”",
                "Add to “Middle”",
                "Make a section of these",
            ]);

            await wrapper.findAll(".section-row .summary")[0].trigger("click");

            expect(wrapper.find(".gap-panel").exists()).toBe(false);
            expect(wrapper.find(".gap-row.is-selected").exists()).toBe(false);
            expect(wrapper.find(".section-panel h3 .name").text()).toBe(
                "Front",
            );
        });

        it("offers only the sections a run touches", async () => {
            const { wrapper } = await mountTab(makeImages(80), [MIDDLE]);

            await pickGap(wrapper, 0);
            expect(
                wrapper.findAll(".gap-actions button").map((b) => b.text()),
            ).toEqual(["Add to “Middle”", "Make a section of these"]);
            expect(wrapper.find(".gap-actions .add-to-after").exists()).toBe(
                true,
            );

            await pickGap(wrapper, 1);
            expect(
                wrapper.findAll(".gap-actions button").map((b) => b.text()),
            ).toEqual(["Add to “Middle”", "Make a section of these"]);
            expect(wrapper.find(".gap-actions .add-to-before").exists()).toBe(
                true,
            );
        });

        it("adds a run to the section before it, which can be undone", async () => {
            hostMovedSections.value = [
                {
                    sectionId: "front",
                    before: { first: 1, last: 2 },
                    beforeIds: [],
                },
                {
                    sectionId: "middle",
                    before: { first: 1, last: 2 },
                    beforeIds: [],
                },
            ];
            const { wrapper } = await mountTab(makeImages(80), SECTIONS);
            vi.mocked(updateSection).mockResolvedValue(FRONT);
            const grown = {
                ...FRONT,
                last_image: "image-20",
                last_position: 20,
            };
            fetchSectionsMock.mockResolvedValue([BACK, PART, MIDDLE, grown]);

            await pickGap(wrapper, 0);
            await wrapper.find(".gap-actions .add-to-before").trigger("click");
            await flushPromises();

            expect(updateSection).toHaveBeenCalledWith("service-1", "front", {
                first_image: "image-1",
                last_image: "image-20",
            });
            expect(wrapper.find(".done-message span").text()).toBe(
                "Added images 11–20 to “Front”.",
            );
            expect(wrapper.find(".done-message .undo").exists()).toBe(true);
            expect(wrapper.find(".gap-panel").exists()).toBe(false);
            expect(wrapper.find(".section-panel h3 .name").text()).toBe(
                "Front",
            );
            expect(wrapper.findAll(".gap-row")).toHaveLength(2);
            // Its images were just set, so moving images no longer marks it.
            expect(hostMovedSections.value.map((m) => m.sectionId)).toEqual([
                "middle",
            ]);
        });

        it("adds a single image to the section after it", async () => {
            const lone = makeSection("lone", 2, 5, { label: { en: ["Lone"] } });
            const { wrapper } = await mountTab(makeImages(5), [lone]);
            vi.mocked(updateSection).mockResolvedValue(lone);

            await pickGap(wrapper, 0);
            expect(wrapper.find(".gap-panel h3").text()).toBe("Image 1 only");
            await wrapper.find(".gap-actions .add-to-after").trigger("click");
            await flushPromises();

            expect(updateSection).toHaveBeenCalledWith("service-1", "lone", {
                first_image: "image-1",
                last_image: "image-5",
            });
            expect(wrapper.find(".done-message span").text()).toBe(
                "Added image 1 to “Lone”.",
            );
        });

        it("makes a section of a run, and selects it", async () => {
            const { wrapper } = await mountTab(makeImages(80), SECTIONS);
            const made = makeSection("made", 41, 60);
            vi.mocked(createSection).mockResolvedValue(made);
            fetchSectionsMock.mockResolvedValue([...SECTIONS, made]);

            await pickGap(wrapper, 1);
            await wrapper.find(".gap-actions .make-section").trigger("click");
            await flushPromises();

            expect(createSection).toHaveBeenCalledWith("service-1", {
                first_image: "image-41",
                last_image: "image-60",
                parent: null,
                label: { en: ["New section"] },
            });
            expect(wrapper.find(".done-message span").text()).toBe(
                "Made a section of images 41–60.",
            );
            expect(wrapper.find(".gap-panel").exists()).toBe(false);
            expect(wrapper.find(".section-row.is-selected .name").text()).toBe(
                "made",
            );
        });

        it("says a single image made a section", async () => {
            const { wrapper } = await mountTab(makeImages(80), SECTIONS);
            vi.mocked(createSection).mockResolvedValue(
                makeSection("made", 80, 80),
            );

            await pickGap(wrapper, 2);
            await wrapper.find(".gap-actions .make-section").trigger("click");
            await flushPromises();

            expect(wrapper.find(".done-message span").text()).toBe(
                "Made a section of image 80.",
            );
        });

        it("keeps the run picked when adding it fails", async () => {
            const { wrapper } = await mountTab(makeImages(80), SECTIONS);
            vi.mocked(updateSection).mockRejectedValue(new Error("Offline"));

            await pickGap(wrapper, 0);
            await wrapper.find(".gap-actions .add-to-after").trigger("click");
            await flushPromises();

            expect(document.body.textContent).toContain(
                "The sections weren't changed",
            );
            expect(wrapper.find(".gap-panel h3").text()).toBe(
                "Images 11–20 · 10 images",
            );
        });

        it("opens a run's image in the Viewer", async () => {
            const { wrapper, router } = await mountTab(
                makeImages(80),
                SECTIONS,
            );

            await pickGap(wrapper, 1);
            await wrapper.findAll(".gap-panel .image-tile")[2].trigger("click");
            await flushPromises();

            expect(router.currentRoute.value.name).toBe("service-viewer");
            expect(router.currentRoute.value.query).toEqual({ image: "43" });
        });
    });
});

describe("SectionsTab for a partner's service", () => {
    const DATES = makeSectionField("dates", "Dates");

    beforeEach(() => {
        hostReadOnly.value = true;
    });

    async function mountOpen() {
        vi.mocked(fetchFields).mockResolvedValue([DATES]);
        vi.mocked(fetchFieldValues).mockResolvedValue(
            pageOf([makeSectionValue("dates", "vol-1", "1921–1930")]),
        );
        const mounted = await mountTab(makeImages(80), [VOL_1, VOL_2]);
        await open(mounted.wrapper, "Vol. 1");
        return mounted;
    }

    it("says the sections are the partner's, and offers an editable copy", async () => {
        const { wrapper, router } = await mountOpen();

        expect(wrapper.find(".title-line button").exists()).toBe(false);
        expect(wrapper.find(".row-actions").exists()).toBe(false);
        expect(wrapper.find(".tree-tools .order-note").text()).toBe(
            "Listed in image order: by first image, and of two that start together, the longer first.",
        );
        const note = wrapper.find(".read-only-note");
        expect(note.attributes("role")).toBe("note");
        expect(note.find("span").text()).toBe(
            "These sections come from the partner’s manifest, so they are read only here. They change when the partner changes them.",
        );

        await note.find("a").trigger("click");
        await flushPromises();

        expect(router.currentRoute.value.name).toBe("service-source");
    });

    it("shows an open section read only", async () => {
        const { wrapper } = await mountOpen();

        expect(
            wrapper.find("#section-label-vol-1").attributes("readonly"),
        ).toBeDefined();
        expect(
            wrapper.find("#section-first-vol-1").attributes("readonly"),
        ).toBeDefined();
        const fields = wrapper.find(".section-fields");
        expect(fields.find(".field-row input").attributes("readonly")).toBe("");
        expect(fields.find(".field-row input").classes()).toContain(
            "read-only",
        );
        expect(wrapper.find(".section-editor .own-fields").classes()).toContain(
            "read-only",
        );
        expect(fields.find(".remove-field").exists()).toBe(false);
        expect(fields.find(".add-field").exists()).toBe(false);
        expect(wrapper.find(".section-panel .panel-actions").exists()).toBe(
            false,
        );
    });

    it("doesn't say which images an inner section can use", async () => {
        const { wrapper } = await mountTab(makeImages(80), [VOL_2, INDEX]);
        await open(wrapper, "Index");

        expect(wrapper.find(".section-editor").exists()).toBe(true);
        expect(wrapper.find(".range-hint").exists()).toBe(false);
    });

    it("opens a picked image in the Viewer, instead of moving an edge", async () => {
        const { wrapper, router } = await mountOpen();

        await wrapper.findAll(".image-tile")[2].trigger("click");

        expect(wrapper.find(".edge-moves").exists()).toBe(false);
        const picked = wrapper.find(".picked-view");
        expect(picked.find("span").text()).toBe("#3 Page 3.");

        await picked.find("button").trigger("click");
        await flushPromises();

        expect(router.currentRoute.value.name).toBe("service-viewer");
        expect(router.currentRoute.value.query).toEqual({ image: "3" });
    });

    it("shows a run outside the sections, without ways to change it", async () => {
        const { wrapper } = await mountTab(makeImages(80), [VOL_1]);

        await wrapper.find(".gap-row").trigger("click");

        expect(wrapper.find(".gap-panel .note").text()).toBe(
            "Viewers still show these images, in order; they just aren't in the table of contents.",
        );
        expect(wrapper.find(".gap-actions").exists()).toBe(false);
    });

    it("says when the partner's manifest has no sections", async () => {
        const { wrapper } = await mountTab(makeImages(20));

        expect(wrapper.find(".empty .muted").text()).toBe(
            "The partner’s manifest has no sections. They show here if the partner adds them.",
        );
        expect(wrapper.find(".empty button").exists()).toBe(false);
        expect(wrapper.find(".read-only-note").exists()).toBe(false);
    });
});

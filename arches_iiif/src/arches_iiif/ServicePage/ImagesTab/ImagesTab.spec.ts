import { enableAutoUnmount, flushPromises } from "@vue/test-utils";
import { defineComponent, h, reactive, ref, shallowRef } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ConfirmDialog from "openvue/confirmdialog";
import Dialog from "openvue/dialog";
import InputNumber from "openvue/inputnumber";
import InputText from "openvue/inputtext";
import Select from "openvue/select";
import Toast from "openvue/toast";

import ImagesTab from "@/arches_iiif/ServicePage/ImagesTab/ImagesTab.vue";
import AddImagesDialog from "@/arches_iiif/ServicePage/ImagesTab/components/AddImagesDialog.vue";
import LinkDialog from "@/arches_iiif/ServicePage/components/LinkDialog.vue";
import { noFilters } from "@/arches_iiif/ServicePage/image-filters.ts";
import { provideService } from "@/arches_iiif/ServicePage/service-context.ts";
import {
    ApiError,
    deleteServiceImage,
    fetchFieldValues,
    fetchFields,
    fetchSections,
    fetchServiceImages,
    reorderServiceImages,
    setFieldValue,
    updateServiceImage,
} from "@/arches_iiif/api.ts";
import { providePendingUploads } from "@/arches_iiif/composables/use-pending-uploads.ts";
import {
    makeImage,
    makeImages,
    makeSection,
    makeService,
    mountPage,
    pageOf,
} from "@/arches_iiif/test-utils.ts";

import type { VueWrapper } from "@vue/test-utils";

import type { MovedSection } from "@/arches_iiif/ServicePage/section-moves.ts";

import type { Service, ServiceImage } from "@/arches_iiif/types.ts";

vi.mock("@/arches_iiif/api.ts", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/arches_iiif/api.ts")>()),
    fetchServiceImages: vi.fn(),
    fetchFields: vi.fn(),
    fetchFieldValues: vi.fn(),
    fetchSections: vi.fn(),
    reorderServiceImages: vi.fn(),
    deleteServiceImage: vi.fn(),
    updateServiceImage: vi.fn(),
    setFieldValue: vi.fn(),
    uploadServiceImage: vi.fn(),
    fetchImageServers: vi.fn().mockResolvedValue([]),
}));

const fetchImagesMock = vi.mocked(fetchServiceImages);
const fetchFieldsMock = vi.mocked(fetchFields);
const fetchValuesMock = vi.mocked(fetchFieldValues);
const fetchSectionsMock = vi.mocked(fetchSections);
const reorderMock = vi.mocked(reorderServiceImages);
const deleteMock = vi.mocked(deleteServiceImage);
const updateMock = vi.mocked(updateServiceImage);
const setValueMock = vi.mocked(setFieldValue);
const reloadService = vi.fn();
const hostService = ref<Service | null>(null);
const hostFilters = reactive(noFilters());
const hostMovedSections = ref<MovedSection[]>([]);
// True for a service linked to a partner's manifest.
const hostReadOnly = ref(false);
const hostLanguage = ref("en");

// The tab as the service page shows it: with the service context, and the
// confirm dialog and toasts the app provides.
// Files the New image service page left for Add images.
let hostPendingFiles: File[] = [];

const Host = defineComponent({
    setup() {
        providePendingUploads().hold(hostPendingFiles);
        provideService({
            service: hostService,
            applyService: (changed) => {
                hostService.value = changed;
            },
            reload: reloadService,
            filters: hostFilters,
            movedSections: hostMovedSections,
            isReadOnly: hostReadOnly,
            edits: shallowRef(null),
            editingLanguage: hostLanguage,
            unsavedEditors: reactive(new Set<symbol>()),
        });
        return () => [
            h(ImagesTab, { serviceId: "service-1" }),
            h(ConfirmDialog),
            h(Toast),
        ];
    },
});

async function mountTab(images: ServiceImage[], path?: string) {
    fetchImagesMock.mockResolvedValue(pageOf(images));
    const mounted = await mountPage(Host, { path });
    await flushPromises();
    return mounted;
}

function cardNames(wrapper: VueWrapper): string[] {
    return wrapper.findAll(".image-card .name").map((name) => name.text());
}

function barText(wrapper: VueWrapper): string {
    return wrapper.find(".results-bar strong").text();
}

function toastText(): string {
    return [...document.body.querySelectorAll(".p-toast-message")]
        .map((toast) => toast.textContent ?? "")
        .join(" | ");
}

function confirmText(): string {
    return document.body.querySelector(".p-confirmdialog")?.textContent ?? "";
}

function acceptConfirm(): void {
    document.body
        .querySelector<HTMLButtonElement>(".p-confirmdialog-accept-button")!
        .click();
}

function button(wrapper: VueWrapper, label: string) {
    return wrapper
        .findAll(".results-bar button")
        .find((candidate) => candidate.text() === label)!;
}

enableAutoUnmount(afterEach);

beforeEach(() => {
    hostPendingFiles = [];
    vi.resetAllMocks();
    hostService.value = null;
    Object.assign(hostFilters, noFilters());
    hostMovedSections.value = [];
    hostReadOnly.value = false;
    hostLanguage.value = "en";
    fetchFieldsMock.mockResolvedValue([]);
    fetchValuesMock.mockResolvedValue(pageOf([]));
    fetchSectionsMock.mockResolvedValue([]);
    reorderMock.mockResolvedValue(undefined);
    deleteMock.mockResolvedValue(undefined);
});

describe("ImagesTab", () => {
    describe("one image or none", () => {
        it("offers to add images to an empty service", async () => {
            const { wrapper } = await mountTab([]);

            expect(wrapper.find(".single-image .card").exists()).toBe(false);
            expect(wrapper.find(".add-area strong").text()).toBe("Add images");
            expect(wrapper.find(".results-bar").exists()).toBe(false);
        });

        it("shows the image with its file and size", async () => {
            const { wrapper } = await mountTab([makeImage(1, { label: {} })]);

            expect(wrapper.find(".single-image .caption").text()).toContain(
                "page-1.jpg",
            );
            expect(wrapper.find(".single-image .details").text()).toBe(
                "page-1.jpg · 2000 × 1500",
            );
            expect(wrapper.find(".single-image img").attributes("src")).toBe(
                "http://localhost:8182/iiif/3/page-1.jpg/full/!600,600/0/default.jpg",
            );
            expect(wrapper.find(".add-area strong").text()).toBe(
                "Add more images",
            );
        });
    });

    describe("opening the Viewer", () => {
        it("opens the only image from its card", async () => {
            const { wrapper, router } = await mountTab(makeImages(1));

            await wrapper.find(".single-image .card").trigger("click");
            await flushPromises();

            expect(router.currentRoute.value.name).toBe("service-viewer");
            expect(router.currentRoute.value.query).toEqual({ image: "1" });
        });

        it("opens a card's image on a double-click", async () => {
            const { wrapper, router } = await mountTab(makeImages(3));

            await wrapper
                .findAll(".image-card .open-image")[1]
                .trigger("dblclick");
            await flushPromises();

            expect(router.currentRoute.value.fullPath).toBe(
                "/plugins/arches-iiif/services/service-1/viewer?image=2",
            );
        });
    });

    describe("2 to 12 images", () => {
        it("shows large draggable cards, without search", async () => {
            const { wrapper } = await mountTab(
                makeImages(3).map((image, index) =>
                    index === 1 ? { ...image, label: {}, rights: "" } : image,
                ),
            );

            expect(barText(wrapper)).toBe("3 of 3 images");
            expect(wrapper.find(".images-toolbar").exists()).toBe(false);
            expect(wrapper.find(".results-bar .hint").text()).toBe(
                "Drag cards to reorder",
            );
            expect(cardNames(wrapper)).toEqual([
                "Page 1",
                "page-2.jpg",
                "Page 3",
            ]);
            expect(wrapper.findAll(".image-card .name")[1].classes()).toContain(
                "fallback",
            );
            expect(
                wrapper
                    .findAll(".image-card")[1]
                    .findAll(".missing-badge")
                    .map((badge) => badge.text()),
            ).toEqual(["No label", "No rights"]);
            expect(
                wrapper.find(".image-grid > li").attributes("draggable"),
            ).toBe("true");
            expect(wrapper.find(".add-tile").exists()).toBe(true);
        });

        it("saves the order when a card is dropped on another", async () => {
            const { wrapper } = await mountTab(makeImages(3));
            const items = wrapper.findAll(".image-grid > li");

            const dataTransfer = { effectAllowed: "", setData: vi.fn() };
            await items[2].trigger("dragstart", { dataTransfer });
            expect(dataTransfer.setData).toHaveBeenCalledWith(
                "text/plain",
                "image-3",
            );
            expect(dataTransfer.effectAllowed).toBe("move");
            await items[2].trigger("dragover");
            await items[0].trigger("dragover");
            expect(items[0].classes()).toContain("drop-target");
            await items[0].trigger("drop");
            await flushPromises();

            expect(reorderMock).toHaveBeenCalledWith("service-1", [
                "image-3",
                "image-1",
                "image-2",
            ]);
            // It reloads afterwards, because sections follow their images.
            expect(fetchImagesMock).toHaveBeenCalledTimes(2);
        });

        it("ignores a drop that didn't start on a card, or lands where it began", async () => {
            const { wrapper } = await mountTab(makeImages(3));
            const items = wrapper.findAll(".image-grid > li");

            await items[0].trigger("dragover");
            await items[0].trigger("drop");
            await items[1].trigger("dragstart");
            await items[1].trigger("drop");
            await items[1].trigger("dragend");
            await flushPromises();

            expect(reorderMock).not.toHaveBeenCalled();
        });

        it("puts the order back if it can't be saved", async () => {
            reorderMock.mockRejectedValueOnce(new Error("Conflict"));
            const { wrapper } = await mountTab(makeImages(3));
            const items = wrapper.findAll(".image-grid > li");

            await items[2].trigger("dragstart");
            await items[0].trigger("drop");
            await flushPromises();

            expect(cardNames(wrapper)).toEqual(["Page 1", "Page 2", "Page 3"]);
            expect(toastText()).toContain("The new order wasn't saved");
            expect(toastText()).toContain("Conflict");
        });

        it("explains an order that fails without a message", async () => {
            reorderMock.mockRejectedValueOnce("offline");
            const { wrapper } = await mountTab(makeImages(3));
            const items = wrapper.findAll(".image-grid > li");

            await items[2].trigger("dragstart");
            await items[0].trigger("drop");
            await flushPromises();

            expect(toastText()).toContain("offline");
        });

        it("asks before a move that changes a section, then points it out", async () => {
            fetchSectionsMock.mockResolvedValue([makeSection("part", 2, 3)]);
            const { wrapper } = await mountTab(makeImages(4));
            const items = wrapper.findAll(".image-grid > li");

            await items[3].trigger("dragstart");
            await items[2].trigger("drop");
            await flushPromises();

            expect(reorderMock).not.toHaveBeenCalled();
            expect(confirmText()).toContain("This move changes a section");
            expect(confirmText()).toContain(
                "A section runs from its first image to its last, so moving images changes the images between them. “part” gains 1 image.",
            );
            acceptConfirm();
            await flushPromises();

            expect(reorderMock).toHaveBeenCalledWith("service-1", [
                "image-1",
                "image-2",
                "image-4",
                "image-3",
            ]);
            expect(hostMovedSections.value).toEqual([
                {
                    sectionId: "part",
                    before: { first: 2, last: 3 },
                    beforeIds: ["image-2", "image-3"],
                },
            ]);
            expect(toastText()).toContain(
                "Images moved" +
                    "The changed section is highlighted on the Sections tab.",
            );
        });

        it("leaves the order alone when the change is cancelled", async () => {
            fetchSectionsMock.mockResolvedValue([makeSection("part", 2, 4)]);
            const { wrapper } = await mountTab(makeImages(6));
            const items = wrapper.findAll(".image-grid > li");

            // Image 3 leaves the section.
            await items[2].trigger("dragstart");
            await items[5].trigger("drop");
            await flushPromises();
            expect(confirmText()).toContain("“part” loses 1 image.");
            document.body
                .querySelector<HTMLButtonElement>(
                    ".p-confirmdialog-reject-button",
                )!
                .click();
            await flushPromises();

            expect(reorderMock).not.toHaveBeenCalled();
            expect(cardNames(wrapper).slice(0, 3)).toEqual([
                "Page 1",
                "Page 2",
                "Page 3",
            ]);
            expect(hostMovedSections.value).toEqual([]);
        });

        it("names three changed sections and counts the rest", async () => {
            fetchSectionsMock.mockResolvedValue([
                makeSection("a", 1, 2),
                makeSection("b", 1, 3),
                makeSection("c", 1, 4),
                makeSection("d", 1, 5),
            ]);
            const { wrapper } = await mountTab(makeImages(6));
            const items = wrapper.findAll(".image-grid > li");

            await items[5].trigger("dragstart");
            await items[1].trigger("drop");
            await flushPromises();

            expect(confirmText()).toContain("This move changes 4 sections");
            expect(confirmText()).toContain(
                "“a” gains 1 image. “b” gains 1 image. “c” gains 1 image. And 1 more section.",
            );
            acceptConfirm();
            await flushPromises();
            expect(toastText()).toContain(
                "The changed sections are highlighted on the Sections tab.",
            );
        });

        it("says when a section gains some images and loses others", async () => {
            fetchSectionsMock.mockResolvedValue([makeSection("part", 5, 8)]);
            const { wrapper } = await mountTab(makeImages(12));
            const cards = wrapper.findAll(".image-card");

            // The section's first image and image 10 go after image 7.
            await cards[4].find(".select").setValue(true);
            await cards[9].find(".select").setValue(true);
            await button(wrapper, "Move to…").trigger("click");
            await flushPromises();
            wrapper.findComponent(InputNumber).vm.$emit("update:modelValue", 7);
            document.body
                .querySelector<HTMLFormElement>(".move-form")!
                .requestSubmit();
            await flushPromises();

            expect(confirmText()).toContain(
                "“part” holds different images (1 in, 2 out).",
            );
        });

        it("refuses a move that would break a section", async () => {
            fetchSectionsMock.mockResolvedValue([
                makeSection("part", 2, 3, { label: {} }),
            ]);
            const { wrapper } = await mountTab(makeImages(4));
            const items = wrapper.findAll(".image-grid > li");

            await items[1].trigger("dragstart");
            await items[3].trigger("drop");
            await flushPromises();

            expect(reorderMock).not.toHaveBeenCalled();
            expect(toastText()).toContain("Images can’t move there");
            expect(toastText()).toContain(
                "That would put the last image of “Untitled section” before its first.",
            );
        });

        it("refuses a move that takes an inner section outside its parent", async () => {
            fetchSectionsMock.mockResolvedValue([
                makeSection("outer", 1, 4),
                makeSection("inner", 2, 3, { parent: "outer" }),
            ]);
            const { wrapper } = await mountTab(makeImages(4));
            const items = wrapper.findAll(".image-grid > li");

            await items[2].trigger("dragstart");
            await items[3].trigger("drop");
            await flushPromises();

            expect(reorderMock).not.toHaveBeenCalled();
            expect(toastText()).toContain(
                "That would take part of “inner” outside “outer”, the section it is inside.",
            );
        });

        it("names an image with neither a label nor a file", async () => {
            const { wrapper } = await mountTab([
                makeImage(1, { label: {}, file_name: "" }),
                makeImage(2),
            ]);

            expect(cardNames(wrapper)[0]).toBe("Untitled image");
        });

        it("shows an error the server gives instead of the images", async () => {
            fetchSectionsMock.mockRejectedValueOnce(
                new ApiError(500, "Broken"),
            );

            const { wrapper } = await mountTab(makeImages(3));

            expect(wrapper.find(".p-message").text()).toContain("Broken");
            expect(wrapper.find(".image-grid").exists()).toBe(false);
        });
    });

    describe("13 to 60 images", () => {
        const IMAGES = makeImages(20).map((image) =>
            image.position % 5 === 0 ? { ...image, nav_date: null } : image,
        );

        it("counts missing fields and filters by them", async () => {
            const { wrapper } = await mountTab(IMAGES);

            const chips = wrapper.findAll(".images-toolbar .chip");
            expect(chips.map((chip) => chip.text())).toEqual(["Date4"]);
            expect(wrapper.find(".images-toolbar .coverage").text()).toBe(
                "16 of 20 images have complete metadata",
            );

            await chips[0].trigger("click");

            expect(chips[0].attributes("aria-pressed")).toBe("true");
            expect(barText(wrapper)).toBe("4 of 20 images");
            expect(wrapper.find(".results-bar .filter").text()).toBe(
                "Missing: Date",
            );
            expect(wrapper.find(".results-bar .hint").text()).toBe(
                "Clear the search and filters to drag cards",
            );
            expect(
                wrapper.find(".image-grid > li").attributes("draggable"),
            ).toBe("false");
            expect(wrapper.find(".add-tile").exists()).toBe(false);

            await chips[0].trigger("click");
            expect(barText(wrapper)).toBe("20 of 20 images");
        });

        it("clears the filter from the results bar", async () => {
            const { wrapper } = await mountTab(IMAGES);
            await wrapper.find(".images-toolbar .chip").trigger("click");

            await wrapper.find(".results-bar .filter").trigger("click");

            expect(barText(wrapper)).toBe("20 of 20 images");
            expect(wrapper.find(".results-bar .filter").exists()).toBe(false);
        });

        it("searches, and says when nothing matches", async () => {
            const { wrapper } = await mountTab(IMAGES);
            const search = wrapper.find(".images-toolbar input");

            await search.setValue("page 1");
            expect(barText(wrapper)).toBe("11 of 20 images");

            await search.setValue("nothing like this");
            expect(wrapper.find(".no-match").text()).toBe("No images match.");
        });

        it("clears the search from its clear button", async () => {
            const { wrapper } = await mountTab(IMAGES);
            const search = wrapper.find(".images-toolbar input");
            expect(wrapper.find(".images-toolbar .clear-search").exists()).toBe(
                false,
            );

            await search.setValue("page 1");
            await wrapper
                .find(".images-toolbar .clear-search button")
                .trigger("click");

            expect((search.element as HTMLInputElement).value).toBe("");
            expect(barText(wrapper)).toBe("20 of 20 images");
            expect(document.activeElement).toBe(search.element);
            expect(wrapper.find(".images-toolbar .clear-search").exists()).toBe(
                false,
            );
        });

        it("selects with the checkbox, or one image by clicking it", async () => {
            const { wrapper } = await mountTab(IMAGES);
            const cards = wrapper.findAll(".image-card");

            await cards[0].find(".select").setValue(true);
            await cards[1].find(".select").setValue(true);
            expect(wrapper.find(".results-bar .selection").text()).toBe(
                "· 2 selected",
            );
            await cards[0].find(".select").setValue(false);
            expect(wrapper.find(".results-bar .selection").text()).toBe(
                "· 1 selected",
            );

            await cards[2].find(".open-image").trigger("click");
            expect(wrapper.findAll(".image-card.selected")).toHaveLength(1);
            expect(cards[2].classes()).toContain("selected");

            await wrapper.find(".images-toolbar .chip").trigger("click");
            expect(wrapper.find(".results-bar .selection").exists()).toBe(
                false,
            );
        });

        it("names the Other fields an image lacks", async () => {
            fetchFieldsMock.mockResolvedValue([
                {
                    id: "specimen",
                    level: "image",
                    label: { en: ["Specimen"] },
                    position: 1,
                    filled_count: 19,
                    created_at: "",
                    updated_at: "",
                },
                {
                    id: "unnamed",
                    level: "image",
                    label: {},
                    position: 2,
                    filled_count: 20,
                    created_at: "",
                    updated_at: "",
                },
            ]);
            fetchValuesMock.mockResolvedValue(
                pageOf(
                    IMAGES.flatMap((image) => [
                        ...(image.position === 1
                            ? []
                            : [
                                  {
                                      id: `s-${image.id}`,
                                      definition: "specimen",
                                      image: image.id,
                                      section: null,
                                      value: { en: ["Quartz"] },
                                  },
                              ]),
                        {
                            id: `u-${image.id}`,
                            definition: "unnamed",
                            image: image.id,
                            section: null,
                            value: { en: ["x"] },
                        },
                    ]),
                ),
            );

            const { wrapper } = await mountTab(IMAGES);

            expect(
                wrapper
                    .findAll(".images-toolbar .chip")
                    .map((chip) => chip.text()),
            ).toEqual(["Date4", "Specimen1"]);
            expect(wrapper.find(".image-card .missing-badge").text()).toBe(
                "No Specimen",
            );
        });
    });

    describe("more than 60 images", () => {
        const IMAGES = makeImages(61);

        describe("drawing cards as the grid scrolls", () => {
            // Stands in for the browser's IntersectionObserver: the spec
            // says when the end of the grid comes into view.
            class FakeObserver {
                static last: FakeObserver;
                target: Element | null = null;
                constructor(
                    readonly report: (
                        entries: { isIntersecting: boolean }[],
                    ) => void,
                    readonly options: IntersectionObserverInit,
                ) {
                    FakeObserver.last = this;
                }
                observe(target: Element): void {
                    this.target = target;
                }
                disconnect(): void {
                    this.target = null;
                }
            }

            async function scrollToEnd(inView = true) {
                FakeObserver.last.report([{ isIntersecting: inView }]);
                await flushPromises();
            }

            beforeEach(() => {
                vi.stubGlobal("IntersectionObserver", FakeObserver);
            });

            afterEach(() => {
                vi.unstubAllGlobals();
            });

            it("draws 48 cards, then more at the end, without dragging", async () => {
                const { wrapper } = await mountTab(makeImages(120));

                expect(wrapper.findAll(".image-card")).toHaveLength(48);
                expect(FakeObserver.last.options.root).toBe(
                    wrapper.find(".image-grid").element,
                );
                expect(FakeObserver.last.target).toBe(
                    wrapper.find(".image-grid .load-more").element,
                );
                expect(wrapper.find(".load-more button").text()).toBe(
                    "Show 72 more images",
                );
                expect(barText(wrapper)).toBe("120 of 120 images");
                expect(wrapper.find(".results-bar .hint").text()).toBe("");
                expect(wrapper.find(".add-tile").exists()).toBe(false);

                await scrollToEnd(false);
                expect(wrapper.findAll(".image-card")).toHaveLength(48);

                await scrollToEnd();
                expect(wrapper.findAll(".image-card")).toHaveLength(96);

                await wrapper.find(".load-more button").trigger("click");
                expect(wrapper.findAll(".image-card")).toHaveLength(120);
                expect(wrapper.find(".load-more").exists()).toBe(false);
                expect(FakeObserver.last.target).toBeNull();
            });

            it("starts again from one batch when the filter changes", async () => {
                const { wrapper } = await mountTab(makeImages(120));
                await scrollToEnd();
                expect(wrapper.findAll(".image-card")).toHaveLength(96);

                await wrapper.find(".images-toolbar input").setValue("page");
                await flushPromises();

                expect(wrapper.findAll(".image-card")).toHaveLength(48);
                expect(wrapper.find(".image-grid").element.scrollTop).toBe(0);

                await wrapper.find(".images-toolbar input").setValue("page 6");
                await flushPromises();
                expect(wrapper.find(".load-more").exists()).toBe(false);
            });

            it("says when one image is left", async () => {
                const { wrapper } = await mountTab(makeImages(97));
                await scrollToEnd();

                expect(wrapper.find(".load-more button").text()).toBe(
                    "Show 1 more image",
                );
            });
        });

        it("filters by section, indenting sections inside others", async () => {
            fetchSectionsMock.mockResolvedValue([
                makeSection("Vol. 1", 1, 30),
                makeSection("Index", 21, 30, { parent: "Vol. 1" }),
                makeSection("Orphan", 31, 31, { parent: "missing", label: {} }),
            ]);
            const { wrapper } = await mountTab(IMAGES);
            const select = wrapper.findComponent(Select);

            expect(
                (select.props("options") as { label: string }[]).map(
                    (option) => option.label,
                ),
            ).toEqual([
                "Vol. 1 (1–30)",
                " Index (21–30)",
                " Untitled section (31–31)",
            ]);

            select.vm.$emit("update:modelValue", "Index");
            await flushPromises();

            expect(barText(wrapper)).toBe("10 of 61 images");
            expect(wrapper.find(".results-bar .filter").text()).toBe(
                "Section: Index",
            );
            expect(wrapper.find(".load-more").exists()).toBe(false);

            select.vm.$emit("update:modelValue", "Orphan");
            await flushPromises();
            expect(wrapper.find(".results-bar .filter").text()).toBe(
                "Section: Untitled section",
            );
        });

        it("shows the images outside every section, until cleared", async () => {
            fetchSectionsMock.mockResolvedValue([
                makeSection("Vol. 1", 1, 30),
                makeSection("Index", 21, 30, { parent: "Vol. 1" }),
            ]);
            hostFilters.outsideSections = true;
            const { wrapper } = await mountTab(IMAGES);

            expect(barText(wrapper)).toBe("31 of 61 images");
            expect(wrapper.find(".results-bar .filter").text()).toBe(
                "Not in a section",
            );
            await wrapper.find(".results-bar .filter").trigger("click");

            expect(hostFilters.outsideSections).toBe(false);
            expect(barText(wrapper)).toBe("61 of 61 images");
        });

        it("drops “not in a section” when a section is picked", async () => {
            fetchSectionsMock.mockResolvedValue([makeSection("Vol. 1", 1, 30)]);
            hostFilters.outsideSections = true;
            const { wrapper } = await mountTab(IMAGES);

            wrapper
                .findComponent(Select)
                .vm.$emit("update:modelValue", "Vol. 1");
            await flushPromises();

            expect(hostFilters.outsideSections).toBe(false);
            expect(wrapper.find(".results-bar .filter").text()).toBe(
                "Section: Vol. 1",
            );
            await wrapper.find(".results-bar .filter").trigger("click");

            expect(hostFilters.sectionId).toBeNull();
            expect(hostFilters.outsideSections).toBe(false);
        });

        it("hides the section filter when there are no sections", async () => {
            const { wrapper } = await mountTab(IMAGES);

            expect(wrapper.find(".images-toolbar .section").exists()).toBe(
                false,
            );
        });

        it("moves the selected images to a position", async () => {
            const { wrapper } = await mountTab(IMAGES);
            const moveButton = button(wrapper, "Move to…");
            expect(moveButton.attributes("disabled")).toBeDefined();

            const cards = wrapper.findAll(".image-card");
            await cards[2].find(".select").setValue(true);
            await cards[4].find(".select").setValue(true);
            await moveButton.trigger("click");
            await flushPromises();
            expect(document.body.textContent).toContain("Move 2 images");
            expect(document.body.textContent).toContain("From 1 to 60.");

            wrapper.findComponent(InputNumber).vm.$emit("update:modelValue", 1);
            document.body
                .querySelector<HTMLFormElement>(".move-form")!
                .requestSubmit();
            await flushPromises();

            const order = reorderMock.mock.calls[0][1];
            expect(order.slice(0, 3)).toEqual([
                "image-3",
                "image-5",
                "image-1",
            ]);
            expect(order).toHaveLength(61);
        });

        it("keeps a typed position in range, and can be cancelled", async () => {
            const { wrapper } = await mountTab(IMAGES);
            await wrapper.find(".image-card .select").setValue(true);

            await button(wrapper, "Move to…").trigger("click");
            await flushPromises();
            wrapper.findComponent(InputNumber).vm.$emit("update:modelValue", 0);
            document.body
                .querySelector<HTMLFormElement>(".move-form")!
                .requestSubmit();
            await flushPromises();
            expect(reorderMock.mock.calls[0][1][0]).toBe("image-1");

            await button(wrapper, "Move to…").trigger("click");
            await flushPromises();
            const cancel = [
                ...document.body.querySelectorAll<HTMLButtonElement>(
                    ".move-form button",
                ),
            ].find((candidate) => candidate.textContent?.trim() === "Cancel")!;
            cancel.click();
            await flushPromises();
            expect(reorderMock).toHaveBeenCalledTimes(1);

            await button(wrapper, "Move to…").trigger("click");
            await flushPromises();
            wrapper.findComponent(Dialog).vm.$emit("update:visible", false);
            await flushPromises();
            expect(wrapper.findComponent(Dialog).props("visible")).toBe(false);
        });
    });

    describe("selecting", () => {
        it("selects every image the filter shows, then none", async () => {
            const { wrapper } = await mountTab(makeImages(3));
            const selectAll = button(wrapper, "Select all");
            const clear = button(wrapper, "Clear selection");
            expect(clear.attributes("disabled")).toBeDefined();

            await selectAll.trigger("click");
            await flushPromises();
            expect(wrapper.find(".results-bar .selection").text()).toBe(
                "· 3 selected",
            );
            expect(
                wrapper
                    .findAll<HTMLInputElement>(".image-card .select")
                    .every((box) => box.element.checked),
            ).toBe(true);
            expect(selectAll.attributes("disabled")).toBeDefined();

            await clear.trigger("click");
            await flushPromises();
            expect(wrapper.find(".results-bar .selection").exists()).toBe(
                false,
            );
            expect(clear.attributes("disabled")).toBeDefined();
        });
    });

    describe("removing images", () => {
        it("removes the selected images after asking", async () => {
            const { wrapper } = await mountTab(makeImages(3));
            const removeButton = button(wrapper, "Remove image");
            expect(removeButton.attributes("disabled")).toBeDefined();
            await wrapper.findAll(".image-card .select")[1].setValue(true);

            await removeButton.trigger("click");
            await flushPromises();
            expect(document.body.textContent).toContain(
                "1 image will be removed from this service",
            );
            acceptConfirm();
            await flushPromises();

            expect(deleteMock).toHaveBeenCalledWith("service-1", "image-2");
            expect(toastText()).toContain("Removed 1 image");
            expect(reloadService).toHaveBeenCalled();
            expect(fetchImagesMock).toHaveBeenCalledTimes(2);
            expect(wrapper.find(".results-bar .selection").exists()).toBe(
                false,
            );
        });

        it("says which images it kept, and why", async () => {
            deleteMock
                .mockRejectedValueOnce(
                    new ApiError(409, "This image starts or ends a section."),
                )
                .mockRejectedValueOnce(
                    new ApiError(409, "This image starts or ends a section."),
                );
            const { wrapper } = await mountTab(makeImages(3));
            await wrapper.findAll(".image-card .select")[0].setValue(true);
            await wrapper.findAll(".image-card .select")[2].setValue(true);

            await button(wrapper, "Remove images").trigger("click");
            await flushPromises();
            expect(document.body.textContent).toContain(
                "2 images will be removed",
            );
            acceptConfirm();
            await flushPromises();

            expect(toastText()).toContain("2 images weren't removed");
            expect(toastText()).toContain(
                "This image starts or ends a section.",
            );
            expect(toastText()).not.toContain("Removed");
        });
    });

    describe("side panel", () => {
        const SPECIMEN = {
            id: "specimen",
            level: "image" as const,
            label: { en: ["Specimen"] },
            position: 1,
            filled_count: 1,
            created_at: "",
            updated_at: "",
        };

        function panelText(wrapper: VueWrapper): string {
            return wrapper.find(".side-panel").text();
        }

        function input(wrapper: VueWrapper, id: string) {
            return wrapper.find<HTMLInputElement>(`#${id}`);
        }

        function panelButton(wrapper: VueWrapper, label: string) {
            return wrapper
                .findAll(".side-panel button")
                .find((candidate) => candidate.text() === label)!;
        }

        it("has no panel while there are no images", async () => {
            const { wrapper } = await mountTab([]);

            expect(wrapper.find(".side-panel").exists()).toBe(false);
        });

        it("hides to a rail and comes back", async () => {
            const { wrapper } = await mountTab(makeImages(3));

            await wrapper.find(".side-panel .hide-panel").trigger("click");
            expect(wrapper.find(".side-panel").exists()).toBe(false);
            expect(wrapper.find(".panel-rail").text()).toBe("Selection");

            await wrapper.find(".panel-rail").trigger("click");
            expect(wrapper.find(".field-coverage").exists()).toBe(true);
        });

        it("puts the hide button in an image's title row", async () => {
            const { wrapper } = await mountTab(makeImages(3));
            const hideButtons = () =>
                wrapper.findAll(".side-panel .hide-panel");
            // Field coverage has no heading: the button sits in the corner.
            expect(hideButtons()).toHaveLength(1);
            expect(hideButtons()[0].classes()).toContain("corner");

            await wrapper.findAll(".image-card .select")[1].setValue(true);
            await flushPromises();
            expect(hideButtons()).toHaveLength(1);
            expect(
                wrapper
                    .find(".image-edit-panel .title-row .hide-panel")
                    .exists(),
            ).toBe(true);

            await wrapper.findAll(".image-card .select")[1].setValue(false);
            await flushPromises();
            expect(hideButtons()[0].classes()).toContain("corner");

            await wrapper.findAll(".image-card .select")[1].setValue(true);
            await flushPromises();
            await wrapper.find(".title-row .hide-panel").trigger("click");
            expect(wrapper.find(".panel-rail").exists()).toBe(true);
        });

        it("marks the language each text field edits", async () => {
            fetchFieldsMock.mockResolvedValue([SPECIMEN]);
            fetchValuesMock.mockResolvedValue(
                pageOf([
                    {
                        id: "value-1",
                        definition: "specimen",
                        image: "image-1",
                        section: null,
                        value: { none: ["QZ-0118"] },
                    },
                ]),
            );
            const { wrapper } = await mountTab([makeImage(1)]);
            const codes = wrapper.findAll(".panel-field .language-code");

            expect(codes.map((code) => code.text())).toEqual(["EN", "EN", "—"]);
            expect(codes[0].attributes("title")).toBe(
                "Editing the English value. Switch languages with the language tags above.",
            );
            expect(codes[2].attributes("title")).toContain("has no language");
            expect(panelText(wrapper)).not.toContain(
                "set by the Arches language menu",
            );
        });

        it("switches the panel to another language from its tags", async () => {
            updateMock.mockImplementation(async (_service, _image, changes) =>
                makeImage(1, changes),
            );
            const { wrapper } = await mountTab([
                makeImage(1, { label: { en: ["Page 1"], fr: ["Page un"] } }),
            ]);
            const tags = (): string[] =>
                wrapper
                    .findAll(".image-edit-panel .language-tags > *")
                    .map((tag) => tag.text());
            expect(tags()).toEqual([
                "English",
                "French · 1 of 2 fields",
                "+ Language",
            ]);

            await wrapper
                .find(".image-edit-panel .language-tag.other")
                .trigger("click");
            await flushPromises();

            expect(tags()[0]).toBe("French");
            expect(input(wrapper, "image-edit-label").element.value).toBe(
                "Page un",
            );
            const summary = input(wrapper, "image-edit-summary");
            expect(summary.element.value).toBe("");
            expect(summary.attributes("placeholder")).toBe("A page (English)");

            await summary.setValue("Une page");
            expect(
                wrapper.find<HTMLButtonElement>(
                    ".image-edit-panel .language-tag.other",
                ).element.disabled,
            ).toBe(true);
            await panelButton(wrapper, "Save").trigger("click");
            await flushPromises();

            expect(updateMock).toHaveBeenCalledWith("service-1", "image-1", {
                summary: { en: ["A page"], fr: ["Une page"] },
            });
        });

        it("edits the only image straight away", async () => {
            const { wrapper } = await mountTab([makeImage(1)]);

            expect(input(wrapper, "image-edit-label").element.value).toBe(
                "Page 1",
            );
            expect(panelText(wrapper)).toContain("#1 of 1");
            expect(panelText(wrapper)).toContain("English");
        });

        it("shows field coverage until an image is selected", async () => {
            const images = makeImages(3).map((image, index) =>
                index === 0 ? { ...image, rights: "" } : image,
            );
            const { wrapper } = await mountTab(images);

            expect(panelText(wrapper)).toContain("Metadata coverage");
            expect(panelText(wrapper)).toContain(
                "Select an image to edit it; select several to edit them together.",
            );
            const fills = wrapper.findAll(".field-coverage .fill");
            expect(fills[0].classes()).toContain("complete");
            expect(fills[3].classes()).toContain("low");
            expect(fills[3].attributes("style")).toContain("66.6");

            await panelButton(wrapper, "Show 1 missing").trigger("click");
            expect(cardNames(wrapper)).toEqual(["Page 1"]);
        });

        it("says each number links to the gaps in a larger service", async () => {
            const images = makeImages(13).map((image, index) =>
                index === 0 ? { ...image, label: {} } : image,
            );
            const { wrapper } = await mountTab(images);

            expect(panelText(wrapper)).toContain(
                "Every number is a link to the images missing that field.",
            );
            expect(
                wrapper.findAll(".field-coverage .fill")[0].classes(),
            ).toContain("mostly");
        });

        it("saves an edited image and shows the change", async () => {
            fetchFieldsMock.mockResolvedValue([SPECIMEN]);
            updateMock.mockImplementation(async (_service, _image, changes) =>
                makeImage(2, changes),
            );
            setValueMock.mockResolvedValue(undefined);
            const { wrapper } = await mountTab(makeImages(3));
            await wrapper
                .findAll(".image-card .open-image")[1]
                .trigger("click");

            expect(panelText(wrapper)).toContain("#2 of 3");
            expect(panelText(wrapper)).toContain("missing");
            const save = panelButton(wrapper, "Save");
            expect(save.attributes("disabled")).toBeDefined();

            await input(wrapper, "image-edit-label").setValue("Back");
            await input(wrapper, "image-edit-specimen").setValue("QZ-0118");
            await save.trigger("click");
            await flushPromises();

            expect(updateMock).toHaveBeenCalledWith("service-1", "image-2", {
                label: { en: ["Back"] },
            });
            expect(setValueMock).toHaveBeenCalledWith(
                "service-1",
                "specimen",
                { en: ["QZ-0118"] },
                { image: "image-2" },
            );
            expect(cardNames(wrapper)[1]).toBe("Back");
            expect(wrapper.find(".image-edit-panel .saved").text()).toBe(
                "Saved.",
            );
            expect(
                panelButton(wrapper, "Save").attributes("disabled"),
            ).toBeDefined();
            expect(wrapper.findAll(".missing-badge")).toHaveLength(2);
        });

        it("adds a link to the image summary", async () => {
            updateMock.mockImplementation(async (_service, _image, changes) =>
                makeImage(1, changes),
            );
            const { wrapper } = await mountTab([
                makeImage(1, { summary: { en: ["A page"] } }),
            ]);
            const summary = input(wrapper, "image-edit-summary")
                .element as HTMLInputElement;
            expect(
                wrapper
                    .findAll(".image-edit-panel .summary-tools button")
                    .map((button) => button.attributes("aria-label")),
            ).toEqual(["Link"]);

            summary.setSelectionRange(2, 6);
            await wrapper
                .find(".image-edit-panel .summary-tools .link-format")
                .trigger("click");
            wrapper
                .find(".image-edit-panel")
                .findComponent(LinkDialog)
                .vm.$emit("applied", {
                    address: "https://e.org",
                    text: "page",
                });
            await flushPromises();
            expect(summary.value).toBe('A <a href="https://e.org">page</a>');

            await panelButton(wrapper, "Save").trigger("click");
            await flushPromises();

            expect(updateMock).toHaveBeenCalledWith("service-1", "image-1", {
                summary: { en: ['<p>A <a href="https://e.org">page</a></p>'] },
            });
            expect(summary.value).toBe('A <a href="https://e.org">page</a>');
        });

        it("names an Other field without a label, and clears a typed value", async () => {
            fetchFieldsMock.mockResolvedValue([{ ...SPECIMEN, label: {} }]);
            const { wrapper } = await mountTab([makeImage(1)]);

            expect(panelText(wrapper)).toContain("Untitled field");
            const fields = wrapper.findAllComponents(InputText);
            fields[0].vm.$emit("update:modelValue", undefined);
            await flushPromises();
            fields[fields.length - 1].vm.$emit("update:modelValue", undefined);
            await flushPromises();

            expect(input(wrapper, "image-edit-label").element.value).toBe("");
            expect(
                panelButton(wrapper, "Save").attributes("disabled"),
            ).toBeUndefined();
        });

        it("explains a save that fails without a message", async () => {
            updateMock.mockRejectedValue("offline");
            const { wrapper } = await mountTab([makeImage(1)]);

            await input(wrapper, "image-edit-label").setValue("Front");
            await panelButton(wrapper, "Save").trigger("click");
            await flushPromises();

            expect(toastText()).toContain("offline");
        });

        it("keeps the draft and says so when saving fails", async () => {
            updateMock.mockRejectedValue(new ApiError(400, "Enter a URL."));
            const { wrapper } = await mountTab(makeImages(3));
            await wrapper
                .findAll(".image-card .open-image")[0]
                .trigger("click");

            await input(wrapper, "image-edit-label").setValue("Front");
            await panelButton(wrapper, "Save").trigger("click");
            await flushPromises();

            expect(toastText()).toContain("The changes weren't all saved");
            expect(toastText()).toContain("Enter a URL.");
            expect(input(wrapper, "image-edit-label").element.value).toBe(
                "Front",
            );

            await panelButton(wrapper, "Cancel").trigger("click");
            expect(input(wrapper, "image-edit-label").element.value).toBe(
                "Page 1",
            );
        });

        it("won't save a date it can't read", async () => {
            const { wrapper } = await mountTab(makeImages(3));
            await wrapper
                .findAll(".image-card .open-image")[0]
                .trigger("click");
            expect(panelText(wrapper)).toContain(
                "navDate 1921-01-01T00:00:00Z",
            );

            await input(wrapper, "image-edit-date").setValue("March 1921");

            expect(panelText(wrapper)).toContain("Use a year");
            expect(
                input(wrapper, "image-edit-date").attributes(
                    "aria-describedby",
                ),
            ).toBe("image-edit-date-error");
            expect(
                panelButton(wrapper, "Save").attributes("disabled"),
            ).toBeDefined();
        });

        it("offers an imported rights URI alongside the usual ones", async () => {
            const { wrapper } = await mountTab([
                makeImage(1, { rights: "http://example.org/rights" }),
            ]);
            const rights = wrapper
                .findAllComponents(Select)
                .find((select) => select.props("ariaLabelledby"))!;

            expect(
                rights
                    .props("options")
                    .map((option: { label: string }) => option.label),
            ).toContain("http://example.org/rights");

            rights.vm.$emit("update:modelValue", null);
            await flushPromises();
            expect(panelText(wrapper)).toContain("missing");
        });

        it("edits several images together", async () => {
            fetchFieldsMock.mockResolvedValue([SPECIMEN]);
            updateMock.mockImplementation(async (_service, imageId, changes) =>
                makeImage(Number(imageId.split("-")[1]), changes),
            );
            const images = makeImages(3).map((image, index) =>
                index === 0 ? { ...image, label: { en: ["Plate"] } } : image,
            );
            const { wrapper } = await mountTab(images);
            await wrapper.findAll(".image-card .select")[0].setValue(true);
            await wrapper.findAll(".image-card .select")[1].setValue(true);

            expect(panelText(wrapper)).toContain("Edit 2 images together");
            expect(
                input(wrapper, "bulk-edit-label").attributes("placeholder"),
            ).toBe("Mixed (2 values)");
            expect(
                input(wrapper, "bulk-edit-summary").attributes("placeholder"),
            ).toBe("A page");
            expect(
                input(wrapper, "bulk-edit-specimen").attributes("placeholder"),
            ).toBe("Not set on any");
            const apply = panelButton(wrapper, "Apply to 2");
            expect(apply.attributes("disabled")).toBeDefined();

            await input(wrapper, "bulk-edit-summary").setValue("A plate");
            await input(wrapper, "bulk-edit-specimen").setValue("QZ-0118");
            await apply.trigger("click");
            await flushPromises();
            expect(document.body.textContent).toContain("Change 2 images?");
            acceptConfirm();
            await flushPromises();

            expect(updateMock.mock.calls.map((call) => call[1])).toEqual([
                "image-1",
                "image-2",
            ]);
            expect(setValueMock).toHaveBeenCalledTimes(2);
            expect(wrapper.findAll(".missing-badge")).toHaveLength(1);
            expect(toastText()).toContain("Changed 2 images");
            expect(input(wrapper, "bulk-edit-summary").element.value).toBe("");
            expect(
                input(wrapper, "bulk-edit-summary").attributes("placeholder"),
            ).toBe("A plate");
        });

        it("says when the images already had the values", async () => {
            const { wrapper } = await mountTab(makeImages(3));
            await wrapper.findAll(".image-card .select")[0].setValue(true);
            await wrapper.findAll(".image-card .select")[1].setValue(true);

            await input(wrapper, "bulk-edit-summary").setValue("A page");
            await panelButton(wrapper, "Apply to 2").trigger("click");
            await flushPromises();
            acceptConfirm();
            await flushPromises();

            expect(updateMock).not.toHaveBeenCalled();
            expect(toastText()).toContain(
                "These images already had those values",
            );
        });

        it("keeps the bulk values when some images fail", async () => {
            updateMock.mockRejectedValue(new ApiError(403, "Not allowed."));
            const { wrapper } = await mountTab(makeImages(3));
            await wrapper.findAll(".image-card .select")[0].setValue(true);
            await wrapper.findAll(".image-card .select")[2].setValue(true);

            await input(wrapper, "bulk-edit-date").setValue("1930");
            await panelButton(wrapper, "Apply to 2").trigger("click");
            await flushPromises();
            acceptConfirm();
            await flushPromises();

            expect(toastText()).toContain("2 images weren't changed");
            expect(toastText()).toContain("Not allowed.");
            expect(input(wrapper, "bulk-edit-date").element.value).toBe("1930");
        });
    });

    describe("stepping through images in the edit panel", () => {
        // Images 1–4 without summaries, except image 2.
        function unsummarized(): ServiceImage[] {
            return [1, 2, 3, 4].map((position) =>
                makeImage(position, {
                    summary: position === 2 ? { en: ["Has one"] } : {},
                }),
            );
        }

        function panel(wrapper: VueWrapper) {
            return wrapper.find(".image-edit-panel");
        }

        function place(wrapper: VueWrapper): string {
            return panel(wrapper).find(".image-heading .position").text();
        }

        function arrow(wrapper: VueWrapper, label: string) {
            return panel(wrapper).find(`.step[aria-label="${label}"]`);
        }

        function progress(wrapper: VueWrapper): string[] {
            return panel(wrapper)
                .findAll(".step-text span")
                .map((part) => part.text());
        }

        function summaryBox(wrapper: VueWrapper) {
            return wrapper.find<HTMLTextAreaElement>("#image-edit-summary");
        }

        function saveAndNext(wrapper: VueWrapper) {
            return panel(wrapper).find(".save-next");
        }

        async function open(wrapper: VueWrapper, index: number) {
            await wrapper
                .findAll(".image-card .open-image")
                [index].trigger("click");
            await flushPromises();
        }

        beforeEach(() => {
            updateMock.mockImplementation(async (_service, imageId, changes) =>
                makeImage(Number(imageId.replace("image-", "")), changes),
            );
        });

        it("steps with the arrows through every image when nothing is filtered", async () => {
            const { wrapper } = await mountTab(makeImages(3));
            await open(wrapper, 1);

            expect(place(wrapper)).toBe("#2 of 3");
            expect(
                arrow(wrapper, "Previous image").attributes("disabled"),
            ).toBeUndefined();
            expect(panel(wrapper).find(".step-progress").exists()).toBe(false);
            expect(panel(wrapper).find(".preview img").attributes("src")).toBe(
                "http://localhost:8182/iiif/3/page-2.jpg/full/!600,600/0/default.jpg",
            );
            expect(saveAndNext(wrapper).text()).toBe("Save and next");
            expect(panel(wrapper).find(".shortcut").text()).toBe(
                "Ctrl or ⌘ + Enter saves and goes to the next image.",
            );

            await arrow(wrapper, "Next image").trigger("click");
            await flushPromises();

            expect(place(wrapper)).toBe("#3 of 3");
            expect(wrapper.find(".image-card.selected .name").text()).toBe(
                "Page 3",
            );
            expect(
                arrow(wrapper, "Next image").attributes("disabled"),
            ).toBeDefined();
            // The last image has nothing to go on to.
            expect(saveAndNext(wrapper).exists()).toBe(false);
            expect(panel(wrapper).find(".shortcut").exists()).toBe(false);

            await arrow(wrapper, "Previous image").trigger("click");
            await flushPromises();
            expect(place(wrapper)).toBe("#2 of 3");
        });

        it("ignores a step past the last image", async () => {
            const { wrapper } = await mountTab(makeImages(3));
            await open(wrapper, 2);

            wrapper
                .findComponent({ name: "ImageEditPanel" })
                .vm.$emit("step-requested", { direction: "next" });
            await flushPromises();

            expect(place(wrapper)).toBe("#3 of 3");
        });

        it("opens the Viewer at the image from its preview", async () => {
            const { wrapper, router } = await mountTab(makeImages(3));
            await open(wrapper, 2);

            await panel(wrapper).find(".open-viewer").trigger("click");
            await flushPromises();

            expect(router.currentRoute.value.name).toBe("service-viewer");
            expect(router.currentRoute.value.query).toEqual({ image: "3" });
        });

        it("saves and goes on with Ctrl + Enter, keeping saved images in the Missing filter", async () => {
            hostFilters.missingKey = "summary";
            const { wrapper } = await mountTab(unsummarized());
            expect(cardNames(wrapper)).toEqual(["Page 1", "Page 3", "Page 4"]);
            await open(wrapper, 0);

            expect(progress(wrapper)).toEqual([
                "Missing: Summary · image 1 of 3",
                "0 filled in, 3 to go",
            ]);
            expect(
                panel(wrapper).find(".step-track").attributes("aria-valuenow"),
            ).toBe("0");
            expect(
                arrow(wrapper, "Previous image").attributes("disabled"),
            ).toBeDefined();

            await summaryBox(wrapper).setValue("The first page.");
            await summaryBox(wrapper).trigger("keydown", {
                key: "Enter",
                ctrlKey: true,
            });
            await flushPromises();

            expect(updateMock).toHaveBeenCalledWith("service-1", "image-1", {
                summary: { en: ["The first page."] },
            });
            expect(place(wrapper)).toBe("#3 of 4");
            // Page 1 has a summary now, but stays where it was.
            expect(cardNames(wrapper)).toEqual(["Page 1", "Page 3", "Page 4"]);
            expect(progress(wrapper)).toEqual([
                "Missing: Summary · image 2 of 3",
                "1 filled in, 2 to go",
            ]);
            expect(
                panel(wrapper).find<HTMLElement>(".step-done").element.style
                    .inlineSize,
            ).toBe("33%");

            // A new filter lets the kept images go.
            hostFilters.missingKey = null;
            await flushPromises();
            hostFilters.missingKey = "summary";
            await flushPromises();
            expect(cardNames(wrapper)).toEqual(["Page 3", "Page 4"]);
        });

        it("saves and goes on with ⌘ + Enter, and ignores other keys", async () => {
            const { wrapper } = await mountTab(makeImages(3));
            await open(wrapper, 0);
            await summaryBox(wrapper).setValue("Cover");

            await summaryBox(wrapper).trigger("keydown", { key: "Enter" });
            await summaryBox(wrapper).trigger("keydown", {
                key: "s",
                metaKey: true,
            });
            await flushPromises();
            expect(updateMock).not.toHaveBeenCalled();

            await summaryBox(wrapper).trigger("keydown", {
                key: "Enter",
                metaKey: true,
            });
            await flushPromises();
            expect(updateMock).toHaveBeenCalledTimes(1);
            expect(place(wrapper)).toBe("#2 of 3");
        });

        it("copies the summary of the image before", async () => {
            const { wrapper } = await mountTab(unsummarized());
            await open(wrapper, 2);

            const copy = panel(wrapper).find(".copy-previous");
            expect(copy.find("button").text()).toBe("Copy #2’s summary");
            expect(copy.find(".copy-text").text()).toBe("Has one");

            await copy.find("button").trigger("click");

            expect(summaryBox(wrapper).element.value).toBe("Has one");
            // Once copied there's nothing more to copy.
            expect(panel(wrapper).find(".copy-previous").exists()).toBe(false);
        });

        it("offers no copy when the image before has no summary", async () => {
            const { wrapper } = await mountTab(unsummarized());
            await open(wrapper, 1);

            expect(panel(wrapper).find(".copy-previous").exists()).toBe(false);
        });

        it("goes on without saving when nothing changed", async () => {
            const { wrapper } = await mountTab(makeImages(3));
            await open(wrapper, 0);

            await saveAndNext(wrapper).trigger("click");
            await flushPromises();

            expect(updateMock).not.toHaveBeenCalled();
            expect(place(wrapper)).toBe("#2 of 3");
        });

        it("stays on the image when its save fails", async () => {
            updateMock.mockRejectedValue(new Error("Server down"));
            const { wrapper } = await mountTab(makeImages(3));
            await open(wrapper, 0);
            await summaryBox(wrapper).setValue("Cover");

            await saveAndNext(wrapper).trigger("click");
            await flushPromises();

            expect(place(wrapper)).toBe("#1 of 3");
            expect(toastText()).toContain("Server down");
        });

        it("can't save and go on with a date it can't read", async () => {
            const { wrapper } = await mountTab(makeImages(3));
            await open(wrapper, 0);
            await wrapper.find("#image-edit-date").setValue("sometime");

            expect(saveAndNext(wrapper).attributes("disabled")).toBeDefined();
            await summaryBox(wrapper).trigger("keydown", {
                key: "Enter",
                ctrlKey: true,
            });
            await flushPromises();
            expect(place(wrapper)).toBe("#1 of 3");
        });

        describe("with changes not saved", () => {
            async function stepWithChanges(wrapper: VueWrapper) {
                await open(wrapper, 0);
                await summaryBox(wrapper).setValue("Cover");
                await arrow(wrapper, "Next image").trigger("click");
                await flushPromises();
            }

            function confirmButton(label: string): HTMLButtonElement {
                return [
                    ...document.body.querySelectorAll<HTMLButtonElement>(
                        ".p-confirmdialog button",
                    ),
                ].find((candidate) => candidate.textContent?.trim() === label)!;
            }

            it("asks first, and saves and goes", async () => {
                const { wrapper } = await mountTab(makeImages(3));
                await stepWithChanges(wrapper);

                expect(confirmText()).toContain("Save your changes?");
                expect(confirmText()).toContain(
                    "“Page 1” has changes that aren’t saved. Save them before leaving this image?",
                );
                expect(place(wrapper)).toBe("#1 of 3");

                acceptConfirm();
                await flushPromises();

                expect(updateMock).toHaveBeenCalledTimes(1);
                expect(place(wrapper)).toBe("#2 of 3");
            });

            it("stays when saving before going fails", async () => {
                updateMock.mockRejectedValue(new Error("Server down"));
                const { wrapper } = await mountTab(makeImages(3));
                await stepWithChanges(wrapper);

                acceptConfirm();
                await flushPromises();

                expect(place(wrapper)).toBe("#1 of 3");
            });

            it("drops the changes and goes", async () => {
                const { wrapper } = await mountTab(makeImages(3));
                await stepWithChanges(wrapper);

                confirmButton("Discard and go").click();
                await flushPromises();

                expect(updateMock).not.toHaveBeenCalled();
                expect(place(wrapper)).toBe("#2 of 3");
                await arrow(wrapper, "Previous image").trigger("click");
                await flushPromises();
                expect(summaryBox(wrapper).element.value).toBe("A page");
            });
        });

        describe("closing the panel", () => {
            function closeButton(wrapper: VueWrapper) {
                return panel(wrapper).find(".footer .close-panel");
            }

            it("is wider only while it edits an image", async () => {
                const { wrapper } = await mountTab(makeImages(3));
                expect(wrapper.find(".side-panel").classes()).not.toContain(
                    "editing",
                );

                await open(wrapper, 0);

                expect(wrapper.find(".side-panel").classes()).toContain(
                    "editing",
                );
            });

            it("puts the image down and shows the metadata coverage", async () => {
                const { wrapper } = await mountTab(makeImages(3));
                await open(wrapper, 0);

                expect(closeButton(wrapper).text()).toBe("Close");
                await closeButton(wrapper).trigger("click");
                await flushPromises();

                expect(panel(wrapper).exists()).toBe(false);
                expect(wrapper.find(".image-card.selected").exists()).toBe(
                    false,
                );
                expect(wrapper.find(".field-coverage").exists()).toBe(true);
                expect(wrapper.find(".side-panel").classes()).not.toContain(
                    "editing",
                );
            });

            it("asks first when there are changes not saved", async () => {
                const { wrapper } = await mountTab(makeImages(3));
                await open(wrapper, 0);
                await summaryBox(wrapper).setValue("Cover");

                await closeButton(wrapper).trigger("click");
                await flushPromises();
                expect(confirmText()).toContain("Save your changes?");
                expect(panel(wrapper).exists()).toBe(true);

                acceptConfirm();
                await flushPromises();

                expect(updateMock).toHaveBeenCalledTimes(1);
                expect(panel(wrapper).exists()).toBe(false);
            });

            it("is the only button in a partner's read-only footer", async () => {
                hostReadOnly.value = true;
                const { wrapper } = await mountTab(makeImages(3));
                await open(wrapper, 0);

                expect(
                    panel(wrapper)
                        .findAll(".footer button")
                        .map((button) => button.text()),
                ).toEqual(["Close"]);
                expect(panel(wrapper).find(".saved").exists()).toBe(false);
            });

            it("isn't offered for a service's only image", async () => {
                const { wrapper } = await mountTab([makeImage(1)]);

                expect(closeButton(wrapper).exists()).toBe(false);
            });

            it("leaves a partner's only image with no footer", async () => {
                hostReadOnly.value = true;
                const { wrapper } = await mountTab([makeImage(1)]);

                expect(panel(wrapper).find(".footer").exists()).toBe(false);
            });
        });

        it("names a search when stepping through its results", async () => {
            hostFilters.search = "page 1";
            const { wrapper } = await mountTab(makeImages(12));
            await open(wrapper, 0);

            expect(cardNames(wrapper)).toEqual([
                "Page 1",
                "Page 10",
                "Page 11",
                "Page 12",
            ]);
            expect(progress(wrapper)).toEqual([
                "Search results · image 1 of 4",
            ]);
            expect(panel(wrapper).find(".step-track").exists()).toBe(false);
        });

        it("has no arrows when the filter shows only that image", async () => {
            hostFilters.search = "page 3";
            const { wrapper } = await mountTab(makeImages(3));
            await open(wrapper, 0);

            expect(panel(wrapper).find(".step").exists()).toBe(false);
            expect(saveAndNext(wrapper).exists()).toBe(false);
            expect(panel(wrapper).find(".step-progress").exists()).toBe(false);
        });

        it("has no arrows or preview for a service's only image", async () => {
            const { wrapper } = await mountTab([makeImage(1)]);

            expect(panel(wrapper).find(".step").exists()).toBe(false);
            expect(panel(wrapper).find(".preview").exists()).toBe(false);
        });

        it("steps past the cards drawn so far in a large service", async () => {
            vi.stubGlobal(
                "IntersectionObserver",
                class {
                    observe(): void {}
                    disconnect(): void {}
                },
            );
            const scrolled = vi.spyOn(Element.prototype, "scrollIntoView");
            const { wrapper } = await mountTab(makeImages(61));
            expect(wrapper.findAll(".image-card")).toHaveLength(48);
            await open(wrapper, 47);

            await arrow(wrapper, "Next image").trigger("click");
            await flushPromises();

            expect(place(wrapper)).toBe("#49 of 61");
            expect(wrapper.findAll(".image-card")).toHaveLength(49);
            expect(scrolled).toHaveBeenCalledWith({ block: "nearest" });
            expect(scrolled.mock.contexts.at(-1)).toBe(
                wrapper.find('[data-image-id="image-49"]').element,
            );

            // Going back needs no more cards.
            await arrow(wrapper, "Previous image").trigger("click");
            await flushPromises();
            expect(wrapper.findAll(".image-card")).toHaveLength(49);
            vi.unstubAllGlobals();
        });

        it("steps through a partner's images, read only", async () => {
            hostReadOnly.value = true;
            const { wrapper } = await mountTab(makeImages(3));
            await open(wrapper, 0);

            expect(saveAndNext(wrapper).exists()).toBe(false);
            await summaryBox(wrapper).trigger("keydown", {
                key: "Enter",
                ctrlKey: true,
            });
            await arrow(wrapper, "Next image").trigger("click");
            await flushPromises();

            expect(place(wrapper)).toBe("#2 of 3");
        });
    });

    describe("selecting more images while one is open", () => {
        function sidePanel(wrapper: VueWrapper) {
            return wrapper.find(".side-panel");
        }

        function editPanel(wrapper: VueWrapper) {
            return wrapper.find(".image-edit-panel");
        }

        function bulkPanel(wrapper: VueWrapper) {
            return wrapper.find(".bulk-edit-panel");
        }

        function heading(wrapper: VueWrapper): string {
            return editPanel(wrapper).find(".image-heading h2").text();
        }

        async function openCard(wrapper: VueWrapper, index: number) {
            await wrapper
                .findAll(".image-card .open-image")
                [index].trigger("click");
            await flushPromises();
        }

        async function tick(wrapper: VueWrapper, index: number, on = true) {
            await wrapper.findAll(".image-card .select")[index].setValue(on);
            await flushPromises();
        }

        function summaryBox(wrapper: VueWrapper) {
            return wrapper.find<HTMLTextAreaElement>("#image-edit-summary");
        }

        function confirmButton(label: string): HTMLButtonElement {
            return [
                ...document.body.querySelectorAll<HTMLButtonElement>(
                    ".p-confirmdialog button",
                ),
            ].find((candidate) => candidate.textContent?.trim() === label)!;
        }

        beforeEach(() => {
            updateMock.mockImplementation(async (_service, imageId, changes) =>
                makeImage(Number(imageId.replace("image-", "")), changes),
            );
        });

        it("keeps the open image in the panel and offers to edit them together", async () => {
            const { wrapper } = await mountTab(makeImages(4));
            await openCard(wrapper, 0);

            await tick(wrapper, 2);
            await tick(wrapper, 3);

            expect(heading(wrapper)).toBe("Page 1");
            expect(bulkPanel(wrapper).exists()).toBe(false);
            expect(editPanel(wrapper).find(".selection-note").text()).toContain(
                "3 images selected. This panel still edits #1 only.",
            );
            expect(
                button(wrapper, "Edit 3 together").attributes("disabled"),
            ).toBeUndefined();
            expect(sidePanel(wrapper).classes()).toContain("editing");
        });

        it("has no note while only the open image is selected", async () => {
            const { wrapper } = await mountTab(makeImages(3));
            await openCard(wrapper, 0);

            expect(editPanel(wrapper).find(".selection-note").exists()).toBe(
                false,
            );
            expect(button(wrapper, "Edit 1 together")).toBeUndefined();
        });

        it("opens bulk edit from the bar, and goes back to the open image", async () => {
            const { wrapper } = await mountTab(makeImages(4));
            await openCard(wrapper, 1);
            await tick(wrapper, 3);

            await button(wrapper, "Edit 2 together").trigger("click");
            await flushPromises();

            expect(editPanel(wrapper).exists()).toBe(false);
            expect(bulkPanel(wrapper).find("h2").text()).toBe(
                "Edit 2 images together",
            );
            expect(bulkPanel(wrapper).find(".back").text()).toBe(
                "Back to #2 Page 2",
            );
            expect(
                bulkPanel(wrapper)
                    .findAll(".thumbnail .position")
                    .map((position) => position.text()),
            ).toEqual(["2", "4"]);
            expect(
                button(wrapper, "Edit 2 together").attributes("disabled"),
            ).toBeDefined();
            // Bulk edit takes the same width: the grid doesn't reflow.
            expect(sidePanel(wrapper).classes()).toContain("editing");

            await bulkPanel(wrapper).find(".back").trigger("click");
            await flushPromises();

            expect(heading(wrapper)).toBe("Page 2");
            expect(wrapper.findAll(".image-card.selected")).toHaveLength(2);
        });

        it("names an image without a label by its file", async () => {
            const { wrapper } = await mountTab([
                makeImage(1, { label: {} }),
                makeImage(2, { label: {} }),
            ]);
            await openCard(wrapper, 0);
            await tick(wrapper, 1);
            await button(wrapper, "Edit 2 together").trigger("click");
            await flushPromises();

            expect(bulkPanel(wrapper).find(".back").text()).toBe(
                "Back to #1 page-1.jpg",
            );
            expect(
                bulkPanel(wrapper).find(".leave-out").attributes("aria-label"),
            ).toBe("Leave out #1 page-1.jpg");
        });

        it("empties what was filled in with Cancel, changing nothing", async () => {
            const { wrapper } = await mountTab(makeImages(3));
            await openCard(wrapper, 0);
            await tick(wrapper, 1);
            await button(wrapper, "Edit 2 together").trigger("click");
            await flushPromises();
            const cancel =
                bulkPanel(wrapper).find<HTMLButtonElement>(".actions .cancel");
            expect(cancel.text()).toBe("Cancel");
            expect(cancel.element.disabled).toBe(true);

            const label =
                bulkPanel(wrapper).find<HTMLInputElement>("#bulk-edit-label");
            await label.setValue("Plate");
            expect(cancel.element.disabled).toBe(false);
            await cancel.trigger("click");
            await flushPromises();

            expect(label.element.value).toBe("");
            expect(cancel.element.disabled).toBe(true);
            expect(updateMock).not.toHaveBeenCalled();
        });

        it("opens bulk edit from the panel's note", async () => {
            const { wrapper } = await mountTab(makeImages(3));
            await openCard(wrapper, 0);
            await tick(wrapper, 1);

            await editPanel(wrapper)
                .find(".selection-note .edit-together")
                .trigger("click");
            await flushPromises();

            expect(bulkPanel(wrapper).exists()).toBe(true);
        });

        it("asks about unsaved changes before editing together", async () => {
            const { wrapper } = await mountTab(makeImages(3));
            await openCard(wrapper, 0);
            await summaryBox(wrapper).setValue("Cover");
            await tick(wrapper, 1);
            // Ticking kept the draft.
            expect(summaryBox(wrapper).element.value).toBe("Cover");

            await button(wrapper, "Edit 2 together").trigger("click");
            await flushPromises();
            expect(confirmText()).toContain("Save your changes?");
            expect(bulkPanel(wrapper).exists()).toBe(false);

            acceptConfirm();
            await flushPromises();

            expect(updateMock).toHaveBeenCalledWith("service-1", "image-1", {
                summary: { en: ["Cover"] },
            });
            expect(bulkPanel(wrapper).exists()).toBe(true);
        });

        it("takes an image out from the bulk panel's strip", async () => {
            const { wrapper } = await mountTab(makeImages(4));
            await openCard(wrapper, 0);
            await tick(wrapper, 1);
            await tick(wrapper, 2);
            await button(wrapper, "Edit 3 together").trigger("click");
            await flushPromises();

            const leaveOut = bulkPanel(wrapper).findAll(".leave-out");
            expect(leaveOut[1].attributes("aria-label")).toBe(
                "Leave out #2 Page 2",
            );
            await leaveOut[1].trigger("click");
            await flushPromises();
            expect(bulkPanel(wrapper).find("h2").text()).toBe(
                "Edit 2 images together",
            );

            // Down to one: the open image comes back.
            await bulkPanel(wrapper).findAll(".leave-out")[1].trigger("click");
            await flushPromises();
            expect(heading(wrapper)).toBe("Page 1");
        });

        it("opens the one left when the open image is taken out", async () => {
            const { wrapper } = await mountTab(makeImages(3));
            await openCard(wrapper, 0);
            await tick(wrapper, 2);
            await button(wrapper, "Edit 2 together").trigger("click");
            await flushPromises();

            await bulkPanel(wrapper).findAll(".leave-out")[0].trigger("click");
            await flushPromises();

            expect(heading(wrapper)).toBe("Page 3");
        });

        it("shows a count for images past the strip", async () => {
            const { wrapper } = await mountTab(makeImages(12));
            await button(wrapper, "Select all").trigger("click");
            await flushPromises();

            // Nothing was open, so bulk edit shows at once, with no way back.
            expect(bulkPanel(wrapper).find(".back").exists()).toBe(false);
            expect(bulkPanel(wrapper).findAll(".thumbnail")).toHaveLength(8);
            expect(bulkPanel(wrapper).find(".more").text()).toBe("+4 more");
        });

        it("keeps the open image through Select all", async () => {
            const { wrapper } = await mountTab(makeImages(5));
            await openCard(wrapper, 2);

            await button(wrapper, "Select all").trigger("click");
            await flushPromises();

            expect(heading(wrapper)).toBe("Page 3");
            expect(button(wrapper, "Edit 5 together").exists()).toBe(true);
        });

        it("goes to bulk edit when the open image is unticked", async () => {
            const { wrapper } = await mountTab(makeImages(4));
            await openCard(wrapper, 0);
            await tick(wrapper, 1);
            await tick(wrapper, 2);

            await tick(wrapper, 0, false);

            expect(bulkPanel(wrapper).find("h2").text()).toBe(
                "Edit 2 images together",
            );
        });

        it("asks before unticking the open image with changes", async () => {
            const { wrapper } = await mountTab(makeImages(3));
            await openCard(wrapper, 0);
            await summaryBox(wrapper).setValue("Cover");

            await tick(wrapper, 0, false);
            expect(confirmText()).toContain("Save your changes?");
            expect(heading(wrapper)).toBe("Page 1");

            confirmButton("Discard and go").click();
            await flushPromises();

            expect(editPanel(wrapper).exists()).toBe(false);
            expect(wrapper.find(".field-coverage").exists()).toBe(true);
        });

        it("asks before opening another picture with changes", async () => {
            const { wrapper } = await mountTab(makeImages(3));
            await openCard(wrapper, 0);
            await summaryBox(wrapper).setValue("Cover");

            await openCard(wrapper, 0);
            // The open image again: no question, the draft stays.
            expect(summaryBox(wrapper).element.value).toBe("Cover");

            await openCard(wrapper, 2);
            expect(confirmText()).toContain("Save your changes?");
            confirmButton("Discard and go").click();
            await flushPromises();

            expect(heading(wrapper)).toBe("Page 3");
        });

        it("asks before clearing the selection with changes", async () => {
            const { wrapper } = await mountTab(makeImages(3));
            await openCard(wrapper, 0);
            await summaryBox(wrapper).setValue("Cover");

            await button(wrapper, "Clear selection").trigger("click");
            await flushPromises();
            expect(confirmText()).toContain("Save your changes?");

            acceptConfirm();
            await flushPromises();

            expect(updateMock).toHaveBeenCalledTimes(1);
            expect(wrapper.find(".field-coverage").exists()).toBe(true);
        });

        it("clears the selection at once with nothing open", async () => {
            const { wrapper } = await mountTab(makeImages(3));
            await button(wrapper, "Select all").trigger("click");
            await flushPromises();

            await button(wrapper, "Clear selection").trigger("click");
            await flushPromises();

            expect(wrapper.find(".field-coverage").exists()).toBe(true);
        });

        it("offers no bulk edit for a partner's images", async () => {
            hostReadOnly.value = true;
            const { wrapper } = await mountTab(makeImages(3));
            await openCard(wrapper, 0);
            await tick(wrapper, 1);

            expect(heading(wrapper)).toBe("Page 1");
            expect(editPanel(wrapper).find(".selection-note").exists()).toBe(
                false,
            );
            expect(button(wrapper, "Edit 2 together")).toBeUndefined();

            await tick(wrapper, 0, false);
            await tick(wrapper, 2);
            expect(wrapper.find(".selection-panel").exists()).toBe(true);
            expect(sidePanel(wrapper).classes()).not.toContain("editing");
        });
    });

    describe("adding images", () => {
        function imageFile(name: string): File {
            return new File(["x"], name, { type: "image/jpeg" });
        }

        function filesDrop(files: File[]) {
            return { dataTransfer: { files, types: ["Files"] } };
        }

        function dialogOf(wrapper: VueWrapper) {
            return wrapper.findComponent(AddImagesDialog);
        }

        function listedFiles(): string[] {
            return [
                ...document.body.querySelectorAll(
                    ".add-images .file-row .name",
                ),
            ].map((name) => name.textContent);
        }

        it("opens the dialog from the results bar", async () => {
            const { wrapper } = await mountTab(makeImages(3));
            expect(dialogOf(wrapper).props("visible")).toBe(false);

            await button(wrapper, "Add images").trigger("click");
            await flushPromises();

            expect(dialogOf(wrapper).props()).toMatchObject({
                visible: true,
                serviceTitle: "Untitled service",
                serviceRights: "",
                imageCount: 3,
                selectedPosition: null,
                hasSections: false,
                initialFiles: [],
            });
        });

        it("opens from a link, such as the Sections tab's + Add images", async () => {
            const { wrapper, router } = await mountTab(
                makeImages(1),
                "/plugins/arches-iiif/services/service-1/images?add=1&keep=yes",
            );

            expect(dialogOf(wrapper).props("visible")).toBe(true);
            expect(router.currentRoute.value.query).toEqual({ keep: "yes" });
        });

        it("opens with files dropped on the New image service page", async () => {
            const file = new File(["x"], "a.jpg", { type: "image/jpeg" });
            hostPendingFiles = [file];
            const { wrapper } = await mountTab(
                [],
                "/plugins/arches-iiif/services/service-1/images?add=1",
            );

            expect(dialogOf(wrapper).props("initialFiles")).toEqual([file]);
        });

        it("goes after the last selected image", async () => {
            const { wrapper } = await mountTab(makeImages(4));
            await wrapper.findAll(".image-card .select")[2].setValue(true);
            await wrapper.findAll(".image-card .select")[0].setValue(true);

            expect(dialogOf(wrapper).props("selectedPosition")).toBe(3);
        });

        it("takes files dropped on the add tile, or opens empty from it", async () => {
            const { wrapper } = await mountTab(makeImages(3));
            const tile = wrapper.find(".add-tile");

            await tile.trigger("dragover", {
                dataTransfer: { types: ["text/plain"] },
            });
            expect(tile.classes()).not.toContain("drop-target");
            await tile.trigger("dragover", filesDrop([]));
            expect(tile.classes()).toContain("drop-target");
            await tile.trigger("dragleave");
            expect(tile.classes()).not.toContain("drop-target");
            await tile.trigger("drop", filesDrop([]));
            expect(dialogOf(wrapper).props("visible")).toBe(false);

            await tile.trigger("drop", filesDrop([imageFile("new.jpg")]));
            await flushPromises();

            expect(dialogOf(wrapper).props("visible")).toBe(true);
            expect(listedFiles()).toEqual(["new.jpg"]);

            dialogOf(wrapper).vm.$emit("update:visible", false);
            await tile.find("button").trigger("click");
            await flushPromises();
            expect(dialogOf(wrapper).props("initialFiles")).toEqual([]);
        });

        it("adds to a service with one image or none", async () => {
            const { wrapper } = await mountTab([]);
            const area = wrapper.find(".add-area");

            await area.trigger("dragover", { dataTransfer: { types: [] } });
            expect(area.classes()).not.toContain("drop-target");
            await area.trigger("dragover", filesDrop([]));
            expect(area.classes()).toContain("drop-target");
            await area.trigger("dragleave");
            await area.trigger("drop", filesDrop([]));
            expect(dialogOf(wrapper).props("visible")).toBe(false);

            await area.trigger("drop", filesDrop([imageFile("first.jpg")]));
            await flushPromises();
            expect(listedFiles()).toEqual(["first.jpg"]);
            expect(dialogOf(wrapper).props("imageCount")).toBe(0);

            dialogOf(wrapper).vm.$emit("update:visible", false);
            await area.find("button").trigger("click");
            expect(dialogOf(wrapper).props("visible")).toBe(true);

            fetchImagesMock.mockResolvedValue(pageOf([makeImage(1)]));
            dialogOf(wrapper).vm.$emit("added", {
                imageIds: ["image-1"],
                afterPosition: null,
            });
            await flushPromises();

            expect(wrapper.find(".added-banner strong").text()).toBe(
                "1 image added. Fill in its metadata in the panel.",
            );
            expect(wrapper.find(".single-image .card").exists()).toBe(true);
        });

        it("shows just the new images, with a banner", async () => {
            const { wrapper } = await mountTab(makeImages(3));
            await wrapper.findAll(".image-card .select")[0].setValue(true);
            fetchImagesMock.mockResolvedValue(pageOf(makeImages(5)));

            dialogOf(wrapper).vm.$emit("added", {
                imageIds: ["image-4", "image-5"],
                afterPosition: null,
            });
            await flushPromises();

            expect(fetchImagesMock).toHaveBeenCalledTimes(2);
            expect(reloadService).toHaveBeenCalled();
            expect(cardNames(wrapper)).toEqual(["Page 4", "Page 5"]);
            expect(barText(wrapper)).toBe("2 of 5 images");
            expect(wrapper.find(".results-bar .filter").text()).toBe(
                "Just added",
            );
            expect(wrapper.find(".results-bar .selection").exists()).toBe(
                false,
            );
            expect(wrapper.find(".add-tile").exists()).toBe(false);
            const banner = wrapper.find(".added-banner");
            expect(banner.attributes("role")).toBe("status");
            expect(banner.find("strong").text()).toBe(
                "2 images added at the end. Fill in their metadata here, then clear the filter to see all images.",
            );

            await banner.find(".dismiss").trigger("click");

            expect(wrapper.find(".added-banner").exists()).toBe(false);
            expect(cardNames(wrapper)).toEqual(["Page 4", "Page 5"]);

            await wrapper.find(".results-bar .filter").trigger("click");

            expect(cardNames(wrapper)).toHaveLength(5);
        });

        it("says where they went, and hides the banner with the filter", async () => {
            const { wrapper } = await mountTab(makeImages(3));
            fetchImagesMock.mockResolvedValue(pageOf(makeImages(4)));

            dialogOf(wrapper).vm.$emit("added", {
                imageIds: ["image-2"],
                afterPosition: 1,
            });
            await flushPromises();

            expect(wrapper.find(".added-banner strong").text()).toBe(
                "1 image added after image #1. Fill in its metadata here, then clear the filter to see all images.",
            );

            await wrapper.find(".results-bar .filter").trigger("click");

            expect(wrapper.find(".added-banner").exists()).toBe(false);
        });

        it("names the service and offers its rights", async () => {
            hostService.value = makeService({
                rights: "http://creativecommons.org/licenses/by/4.0/",
            });
            fetchSectionsMock.mockResolvedValue([makeSection("part", 1, 2)]);
            const { wrapper } = await mountTab(makeImages(3));

            expect(dialogOf(wrapper).props()).toMatchObject({
                serviceTitle: "Ledger",
                serviceRights: "http://creativecommons.org/licenses/by/4.0/",
                hasSections: true,
            });
        });
    });

    describe("a partner's service", () => {
        beforeEach(() => {
            hostReadOnly.value = true;
        });

        function barLabels(wrapper: VueWrapper): string[] {
            return wrapper
                .findAll(".results-bar button")
                .map((candidate) => candidate.text())
                .filter((label) => label !== "");
        }

        it("shows its one image, with nowhere to add more", async () => {
            const { wrapper } = await mountTab([makeImage(1)]);

            expect(wrapper.find(".single-image .card").exists()).toBe(true);
            expect(wrapper.find(".add-area").exists()).toBe(false);
        });

        it("shows the fields of an image read only, without Save", async () => {
            const { wrapper } = await mountTab([makeImage(1)]);
            const panel = wrapper.find(".image-edit-panel");

            expect(
                panel
                    .find<HTMLInputElement>("#image-edit-label")
                    .attributes("readonly"),
            ).toBeDefined();
            expect(panel.find(".read-only-note").text()).toBe(
                "From the partner’s manifest, so these fields are read only. Ask the partner to change them, or make an editable copy.",
            );
            expect(panel.find(".actions").exists()).toBe(false);
            expect(panel.find(".saved").exists()).toBe(false);
        });

        it("can't add, reorder, move or remove images", async () => {
            const { wrapper } = await mountTab(makeImages(3));

            expect(wrapper.find(".results-bar .hint").text()).toBe(
                "Read only: order comes from the partner",
            );
            // Selecting is still there: a partner's images can be selected.
            expect(barLabels(wrapper)).toEqual([
                "Select all",
                "Clear selection",
            ]);
            expect(
                wrapper.find(".image-grid > li").attributes("draggable"),
            ).not.toBe("true");
            expect(wrapper.find(".add-tile").exists()).toBe(false);
            expect(wrapper.find(".read-only-hint").text()).toBe(
                "Partner’s service: browse, filter and select. Order, labels and metadata come from the partner.",
            );
            expect(wrapper.find(".field-coverage .intro").text()).toBe(
                "Select an image to see its fields.",
            );
        });

        it("offers no bulk edit for several selected images", async () => {
            const { wrapper } = await mountTab(makeImages(3));
            await wrapper.findAll(".image-card .select")[0].setValue(true);
            await wrapper.findAll(".image-card .select")[2].setValue(true);

            expect(wrapper.find(".bulk-edit-panel").exists()).toBe(false);
            const panel = wrapper.find(".selection-panel");
            expect(panel.find("h2").text()).toBe("2 images selected");
            expect(panel.text()).toContain(
                "This service is read only, so there is nothing to edit together.",
            );
            expect(panel.find("button").exists()).toBe(false);
        });

        it("ignores a link that asks to add images", async () => {
            const { wrapper, router } = await mountTab(
                makeImages(1),
                "/plugins/arches-iiif/services/service-1/images?add=1",
            );

            expect(
                wrapper.findComponent(AddImagesDialog).props("visible"),
            ).toBe(false);
            expect(router.currentRoute.value.query).toEqual({});
        });
    });
});

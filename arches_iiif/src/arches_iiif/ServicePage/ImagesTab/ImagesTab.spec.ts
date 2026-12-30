import { enableAutoUnmount, flushPromises } from "@vue/test-utils";
import { defineComponent, h, ref } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ConfirmDialog from "openvue/confirmdialog";
import Dialog from "openvue/dialog";
import InputNumber from "openvue/inputnumber";
import Select from "openvue/select";
import Toast from "openvue/toast";

import ImagesTab from "@/arches_iiif/ServicePage/ImagesTab/ImagesTab.vue";
import { provideService } from "@/arches_iiif/ServicePage/service-context.ts";
import {
    ApiError,
    deleteServiceImage,
    fetchFieldValues,
    fetchFields,
    fetchSections,
    fetchServiceImages,
    reorderServiceImages,
} from "@/arches_iiif/api.ts";
import {
    makeImage,
    makeImages,
    makeSection,
    mountPage,
    pageOf,
} from "@/arches_iiif/test-utils.ts";

import type { VueWrapper } from "@vue/test-utils";

import type { ServiceImage } from "@/arches_iiif/types.ts";

vi.mock("@/arches_iiif/api.ts", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/arches_iiif/api.ts")>()),
    fetchServiceImages: vi.fn(),
    fetchFields: vi.fn(),
    fetchFieldValues: vi.fn(),
    fetchSections: vi.fn(),
    reorderServiceImages: vi.fn(),
    deleteServiceImage: vi.fn(),
}));

const fetchImagesMock = vi.mocked(fetchServiceImages);
const fetchFieldsMock = vi.mocked(fetchFields);
const fetchValuesMock = vi.mocked(fetchFieldValues);
const fetchSectionsMock = vi.mocked(fetchSections);
const reorderMock = vi.mocked(reorderServiceImages);
const deleteMock = vi.mocked(deleteServiceImage);
const reloadService = vi.fn();

// The tab as the service page shows it: with the service context, and the
// confirm dialog and toasts the app provides.
const Host = defineComponent({
    setup() {
        provideService({ service: ref(null), reload: reloadService });
        return () => [
            h(ImagesTab, { serviceId: "service-1" }),
            h(ConfirmDialog),
            h(Toast),
        ];
    },
});

async function mountTab(images: ServiceImage[]) {
    fetchImagesMock.mockResolvedValue(pageOf(images));
    const mounted = await mountPage(Host);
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
    vi.resetAllMocks();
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

            expect(wrapper.find(".single-image figcaption").text()).toContain(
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

        it("pages 24 at a time, without dragging", async () => {
            const { wrapper } = await mountTab(IMAGES);

            expect(wrapper.findAll(".image-card")).toHaveLength(24);
            expect(wrapper.find(".image-pager").text()).toContain(
                "Page 1 of 3 · 61 images",
            );
            expect(wrapper.find(".results-bar .hint").text()).toBe("");
            expect(wrapper.find(".add-tile").exists()).toBe(false);

            const [previous, next] = wrapper.findAll(".image-pager button");
            expect(previous.attributes("disabled")).toBeDefined();
            await next.trigger("click");
            await next.trigger("click");
            expect(next.attributes("disabled")).toBeDefined();
            expect(wrapper.findAll(".image-card")).toHaveLength(13);
            await previous.trigger("click");
            expect(wrapper.find(".image-card .position").text()).toBe("25");

            await wrapper.find(".images-toolbar input").setValue("page 6");
            expect(wrapper.find(".image-pager").exists()).toBe(false);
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
            expect(wrapper.find(".image-pager").exists()).toBe(false);

            select.vm.$emit("update:modelValue", "Orphan");
            await flushPromises();
            expect(wrapper.find(".results-bar .filter").text()).toBe(
                "Section: Untitled section",
            );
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

    describe("removing images", () => {
        it("removes the selected images after asking", async () => {
            const { wrapper } = await mountTab(makeImages(3));
            const removeButton = button(wrapper, "Remove");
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

            await button(wrapper, "Remove").trigger("click");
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
});

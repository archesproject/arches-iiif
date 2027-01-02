import { enableAutoUnmount, flushPromises } from "@vue/test-utils";
import { defineComponent, h, reactive, ref, shallowRef } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import OpenSeadragon from "openseadragon";
import Select from "openvue/select";
import Toast from "openvue/toast";

import ViewerTab from "@/arches_iiif/ServicePage/ViewerTab/ViewerTab.vue";
import { noFilters } from "@/arches_iiif/ServicePage/image-filters.ts";
import { provideService } from "@/arches_iiif/ServicePage/service-context.ts";
import {
    fetchFieldValues,
    fetchFields,
    fetchSections,
    fetchServiceImages,
    setFieldValue,
    updateService,
    updateServiceImage,
} from "@/arches_iiif/api.ts";
import {
    makeImage,
    makeImages,
    makeSection,
    makeService,
    mountPage,
    pageOf,
} from "@/arches_iiif/test-utils.ts";

import type { VueWrapper } from "@vue/test-utils";

import type { Service, ServiceImage } from "@/arches_iiif/types.ts";

vi.mock("@/arches_iiif/api.ts", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/arches_iiif/api.ts")>()),
    fetchServiceImages: vi.fn(),
    fetchFields: vi.fn(),
    fetchFieldValues: vi.fn(),
    fetchSections: vi.fn(),
    setFieldValue: vi.fn(),
    updateService: vi.fn(),
    updateServiceImage: vi.fn(),
}));

// The stand-in vitest.setup.mts gives for OpenSeadragon's viewer.
interface FakeViewer {
    handlers: Record<string, (event?: unknown) => void>;
    open: ReturnType<typeof vi.fn>;
    addTiledImage: ReturnType<typeof vi.fn>;
    world: { removeItem: ReturnType<typeof vi.fn> };
    destroy: ReturnType<typeof vi.fn>;
    addOverlay: ReturnType<typeof vi.fn>;
    clearOverlays: ReturnType<typeof vi.fn>;
    viewport: {
        zoomBy: ReturnType<typeof vi.fn>;
        goHome: ReturnType<typeof vi.fn>;
        setRotation: ReturnType<typeof vi.fn>;
    };
}

const SERVICE_PATH = "/plugins/arches-iiif/services/service-1/viewer";
const openSeadragonMock = vi.mocked(OpenSeadragon);
const fetchImagesMock = vi.mocked(fetchServiceImages);
const updateMock = vi.mocked(updateServiceImage);
const hostService = ref<Service | null>(null);
const hostFilters = reactive(noFilters());
// True for a service linked to a partner's manifest.
const hostReadOnly = ref(false);

const Host = defineComponent({
    setup() {
        provideService({
            service: hostService,
            applyService: (changed) => {
                hostService.value = changed;
            },
            reload: () => {},
            filters: hostFilters,
            movedSections: ref([]),
            isReadOnly: hostReadOnly,
            edits: shallowRef(null),
            editingLanguage: ref("en"),
            unsavedEditors: reactive(new Set<symbol>()),
        });
        return () => [h(ViewerTab, { serviceId: "service-1" }), h(Toast)];
    },
});

async function mountTab(images: ServiceImage[], query = "") {
    fetchImagesMock.mockResolvedValue(pageOf(images));
    const mounted = await mountPage(Host, { path: SERVICE_PATH + query });
    await flushPromises();
    return mounted;
}

function viewer(): FakeViewer {
    return openSeadragonMock.mock.results.at(-1)!.value as FakeViewer;
}

interface OpenedPage {
    tileSource: string | { type: string; url: string };
    x: number;
    y: number;
    height: number;
}

interface AddedTiles extends OpenedPage {
    success: (event: { item: unknown }) => void;
    error: () => void;
}

// The placeholders the viewer last opened, one for each page shown.
function openedPlaceholders(): OpenedPage[] {
    return viewer().open.mock.calls.at(-1)![0] as OpenedPage[];
}

// OpenSeadragon shows the placeholders, and the tab adds each page's tiles
// over them: their calls to addTiledImage.
function addedTiles(): AddedTiles[] {
    viewer().handlers.open();
    return viewer()
        .addTiledImage.mock.calls.slice(-openedPlaceholders().length)
        .map((call) => call[0] as AddedTiles);
}

// What the viewer last showed: one image, or the pages of a spread, from
// their info.json.
function openedPages(): OpenedPage[] {
    return addedTiles().map(({ tileSource, x, y, height }) => ({
        tileSource,
        x,
        y,
        height,
    }));
}

// OpenSeadragon draws a tile of the image.
async function drawTile(): Promise<void> {
    viewer().handlers["tile-loaded"]({
        tiledImage: { source: new OpenSeadragon.IIIFTileSource() },
    });
    await flushPromises();
}

function openedUrl(): string {
    return openedPages()
        .map((page) => page.tileSource)
        .join(" ");
}

// Where the ring around the current page was last put.
function ringPlace(): { x: number; width: number } {
    return viewer().addOverlay.mock.calls.at(-1)![1] as {
        x: number;
        width: number;
    };
}

function layoutButtons(wrapper: VueWrapper) {
    return wrapper.findAll(".viewer-toolbar .page-layout button");
}

function toolbarButton(wrapper: VueWrapper, label: string) {
    return wrapper.find(`.viewer-toolbar button[aria-label="${label}"]`);
}

function stripImages(wrapper: VueWrapper) {
    return wrapper.findAll(".thumbnail-strip .strip-image");
}

function legendItems(wrapper: VueWrapper, owner: string): string[] {
    return wrapper
        .findAll(`${owner} .legend > span`)
        .map((item) => item.text());
}

function serviceLinks(wrapper: VueWrapper) {
    return wrapper.findAll(".fix-image-panel .service-links button");
}

function contentsRows(wrapper: VueWrapper) {
    return wrapper.findAll(".contents-panel .section-row");
}

function contentsToggle(wrapper: VueWrapper) {
    return wrapper.find(".viewer-toolbar .toggle");
}

// Vol. 1 (1–40) and Vol. 2 (41–80), with an Index (71–80) inside Vol. 2.
function volumes(): void {
    vi.mocked(fetchSections).mockResolvedValue([
        makeSection("vol-1", 1, 40, { label: { en: ["Vol. 1"] } }),
        makeSection("vol-2", 41, 80, { label: { en: ["Vol. 2"] } }),
        makeSection("index", 71, 80, {
            parent: "vol-2",
            label: { en: ["Index"] },
        }),
    ]);
}

function saveButton(wrapper: VueWrapper) {
    return wrapper.findAll(".fix-image-panel .actions button")[0];
}

function nextButton(wrapper: VueWrapper) {
    return wrapper.findAll(".fix-image-panel .actions button")[1];
}

// A service's images, with no label on those at the given positions.
function imagesMissingLabels(
    count: number,
    positions: number[],
): ServiceImage[] {
    return makeImages(count).map((image) =>
        positions.includes(image.position) ? { ...image, label: {} } : image,
    );
}

// Top-level sections, each as [label, first position, last position].
function sectionsOf(...sections: [string, number, number][]): void {
    vi.mocked(fetchSections).mockResolvedValue(
        sections.map(([label, first, last]) =>
            makeSection(label, first, last, { label: { en: [label] } }),
        ),
    );
}

enableAutoUnmount(afterEach);

beforeEach(() => {
    vi.clearAllMocks();
    hostService.value = makeService();
    Object.assign(hostFilters, noFilters());
    hostReadOnly.value = false;
    vi.mocked(fetchFields).mockResolvedValue([]);
    vi.mocked(fetchFieldValues).mockResolvedValue(pageOf([]));
    vi.mocked(fetchSections).mockResolvedValue([]);
});

describe("ViewerTab", () => {
    it("shows the image the address names, with its strip and arrows", async () => {
        const { wrapper } = await mountTab(makeImages(3), "?image=2");

        expect(openedUrl()).toBe(
            "http://localhost:8182/iiif/3/page-2.jpg/info.json",
        );
        expect(openSeadragonMock.mock.calls[0][0]).toMatchObject({
            showNavigationControl: false,
            showNavigator: true,
        });
        expect(wrapper.find(".deep-zoom .caption").text()).toBe("Page 2");
        expect(wrapper.find(".image-arrows").text()).toBe("Image 2 of 3");
        const strip = stripImages(wrapper);
        expect(strip).toHaveLength(3);
        expect(strip[1].attributes("aria-current")).toBe("true");
        expect(strip[1].attributes("aria-label")).toBe("Show #2 Page 2");
        // The strip waits for the image's first tiles.
        expect(strip[0].find("img").exists()).toBe(false);
        await drawTile();
        expect(stripImages(wrapper)[0].find("img").attributes("src")).toBe(
            "http://localhost:8182/iiif/3/page-1.jpg/full/!128,128/0/default.jpg",
        );
        expect(wrapper.find(".thumbnail-strip .more").exists()).toBe(false);
        expect(wrapper.find(".image-edit-panel h2").text()).toBe("Page 2");
        expect(wrapper.findAll(".image-fields-form .read-only")).toHaveLength(
            0,
        );
    });

    it("zooms as far as the site allows, or to full size before the service loads", async () => {
        hostService.value = makeService({ max_zoom: 8 });
        await mountTab(makeImages(3));

        expect(openSeadragonMock.mock.calls.at(-1)![0]).toMatchObject({
            maxZoomPixelRatio: 8,
        });

        hostService.value = null;
        await mountTab(makeImages(3));

        expect(openSeadragonMock.mock.calls.at(-1)![0]).toMatchObject({
            maxZoomPixelRatio: 1.1,
        });
    });

    it("opens at the service's start image, or else the first", async () => {
        hostService.value = makeService({ start_image: "image-3" });
        await mountTab(makeImages(3));

        expect(openedUrl()).toContain("page-3.jpg");

        hostService.value = null;
        await mountTab(makeImages(3), "?image=9");

        expect(openedUrl()).toContain("page-1.jpg");
    });

    it("names an image without a label by its file", async () => {
        const { wrapper } = await mountTab([
            makeImage(1, { label: {} }),
            makeImage(2),
        ]);

        expect(wrapper.find(".deep-zoom .caption").text()).toBe("page-1.jpg");
        expect(stripImages(wrapper)[0].attributes("aria-label")).toBe(
            "Show #1 page-1.jpg",
        );
    });

    it("follows the strip and the arrows, wrapping around", async () => {
        const { wrapper, router } = await mountTab(makeImages(3));

        await stripImages(wrapper)[2].trigger("click");
        await flushPromises();
        expect(router.currentRoute.value.query.image).toBe("3");
        expect(openedPages()).toEqual([
            {
                tileSource: "http://localhost:8182/iiif/3/page-3.jpg/info.json",
                x: 0,
                y: 0,
                height: 1,
            },
        ]);
        expect(wrapper.find(".deep-zoom .caption").text()).toBe("Page 3");

        await toolbarButton(wrapper, "Next image").trigger("click");
        await flushPromises();
        expect(router.currentRoute.value.query.image).toBe("1");

        await toolbarButton(wrapper, "Previous image").trigger("click");
        await flushPromises();
        expect(router.currentRoute.value.query.image).toBe("3");
        expect(wrapper.find(".image-edit-panel h2").text()).toBe("Page 3");
    });

    it("shows a single image without a strip or arrows", async () => {
        const { wrapper } = await mountTab(makeImages(1));

        expect(wrapper.find(".image-viewer").classes()).toContain("one-image");
        expect(wrapper.find(".thumbnail-strip").exists()).toBe(false);
        expect(wrapper.find(".image-arrows").exists()).toBe(false);
        expect(wrapper.find(".panel-note").exists()).toBe(false);
    });

    it("zooms, fits and rotates the image from the toolbar", async () => {
        const { wrapper } = await mountTab(makeImages(2));
        viewer().handlers.open();
        expect(viewer().viewport.setRotation).toHaveBeenLastCalledWith(0, true);

        await toolbarButton(wrapper, "Zoom in").trigger("click");
        await toolbarButton(wrapper, "Zoom out").trigger("click");
        await toolbarButton(wrapper, "Fit image").trigger("click");
        await toolbarButton(wrapper, "Rotate right").trigger("click");
        await toolbarButton(wrapper, "Rotate right").trigger("click");

        expect(viewer().viewport.zoomBy.mock.calls).toEqual([[1.5], [1 / 1.5]]);
        expect(viewer().viewport.goHome).toHaveBeenCalledOnce();
        expect(viewer().viewport.setRotation).toHaveBeenLastCalledWith(180);
    });

    it("says when the image server can't send the image", async () => {
        const { wrapper } = await mountTab(makeImages(2));

        addedTiles()[0].error();
        await flushPromises();
        expect(wrapper.find(".deep-zoom .failed").text()).toContain(
            "couldn't be loaded",
        );

        await stripImages(wrapper)[1].trigger("click");
        await flushPromises();
        expect(wrapper.find(".deep-zoom .failed").exists()).toBe(false);
    });

    it("takes the toolbar and strip full screen with the image", async () => {
        const { wrapper } = await mountTab(makeImages(2));
        const section = wrapper.find(".image-viewer").element as HTMLElement;
        let fullScreenElement: Element | null = null;
        Object.defineProperty(document, "fullscreenElement", {
            configurable: true,
            get: () => fullScreenElement,
        });
        section.requestFullscreen = vi.fn(async () => {
            fullScreenElement = section;
            document.dispatchEvent(new Event("fullscreenchange"));
        });
        document.exitFullscreen = vi.fn(async () => {
            fullScreenElement = null;
            document.dispatchEvent(new Event("fullscreenchange"));
        });

        await toolbarButton(wrapper, "Full screen").trigger("click");
        await flushPromises();
        const exit = toolbarButton(wrapper, "Exit full screen");
        expect(exit.attributes("aria-pressed")).toBe("true");

        await exit.trigger("click");
        await flushPromises();
        expect(document.exitFullscreen).toHaveBeenCalledOnce();
        expect(toolbarButton(wrapper, "Full screen").exists()).toBe(true);

        fullScreenElement = document.body;
        document.dispatchEvent(new Event("fullscreenchange"));
        await flushPromises();
        expect(toolbarButton(wrapper, "Full screen").exists()).toBe(true);
        fullScreenElement = null;

        section.requestFullscreen = vi.fn(async () => {
            throw new Error("Refused");
        });
        await toolbarButton(wrapper, "Full screen").trigger("click");
        await flushPromises();
        expect(toolbarButton(wrapper, "Full screen").exists()).toBe(true);
    });

    it("has no later features in the toolbar", async () => {
        const { wrapper } = await mountTab(makeImages(2));

        expect(wrapper.find(".viewer-toolbar").text()).not.toContain(
            "later release",
        );
        expect(wrapper.find(".viewer-toolbar .divider").exists()).toBe(false);
    });

    it("points an empty service to the Images tab", async () => {
        const { wrapper } = await mountTab([]);

        expect(wrapper.find(".no-images").text()).toContain(
            "This service has no images yet.",
        );
        expect(wrapper.find(".no-images a").attributes("href")).toBe(
            "/plugins/arches-iiif/services/service-1/images",
        );
        expect(wrapper.find(".side-panel").exists()).toBe(false);
    });

    it("says why the images didn't load", async () => {
        fetchImagesMock.mockRejectedValue(new Error("Server unavailable"));
        const { wrapper } = await mountPage(Host, { path: SERVICE_PATH });
        await flushPromises();

        expect(wrapper.text()).toContain("Server unavailable");
        expect(wrapper.find(".image-viewer").exists()).toBe(false);
    });

    it("edits the image on screen, and hides the panel to a rail", async () => {
        updateMock.mockImplementation(async (_service, _image, changes) =>
            makeImage(2, changes),
        );
        const { wrapper } = await mountTab(makeImages(2), "?image=2");
        expect(wrapper.find(".panel-note").text()).toContain(
            "this panel follows",
        );

        await wrapper.find("#image-edit-label").setValue("Back");
        await wrapper
            .findAll(".image-edit-panel button")
            .find((button) => button.text() === "Save")!
            .trigger("click");
        await flushPromises();

        expect(updateMock).toHaveBeenCalledWith("service-1", "image-2", {
            label: { en: ["Back"] },
        });
        expect(wrapper.find(".deep-zoom .caption").text()).toBe("Back");

        await wrapper.find(".side-panel .hide-panel").trigger("click");
        expect(wrapper.find(".side-panel").exists()).toBe(false);
        expect(wrapper.find(".panel-rail").text()).toBe("Image details");
    });

    it("lets go of OpenSeadragon when it closes", async () => {
        const { wrapper } = await mountTab(makeImages(2));
        const opened = viewer();

        wrapper.unmount();

        expect(opened.destroy).toHaveBeenCalledOnce();
    });
});

describe("ViewerTab in a larger service", () => {
    it("shows the whole strip of 13 to 60 images, marked and split by section", async () => {
        sectionsOf(["Part A", 1, 12], ["Part B", 13, 30]);
        const { wrapper } = await mountTab(
            imagesMissingLabels(30, [2, 5]),
            "?image=5",
        );

        const strip = stripImages(wrapper);
        expect(strip).toHaveLength(30);
        expect(wrapper.find(".thumbnail-strip .more").exists()).toBe(false);
        expect(wrapper.findAll(".strip-image .missing-mark")).toHaveLength(2);
        expect(strip[1].find(".missing-mark").exists()).toBe(true);
        const breaks = wrapper.findAll(".thumbnail-strip .section-break");
        expect(breaks).toHaveLength(1);
        expect(breaks[0].element.nextElementSibling).toBe(strip[12].element);
        expect(legendItems(wrapper, ".thumbnail-strip")).toEqual([
            "missing metadata",
            "current",
            "in “Part A”",
        ]);
        expect(
            strip.map((image) => image.classes().includes("in-section")),
        ).toEqual(Array.from({ length: 30 }, (_, index) => index < 12));
        expect(wrapper.find(".overview-bar").exists()).toBe(false);
        expect(wrapper.find(".filter-note").exists()).toBe(false);
        expect(wrapper.find(".image-arrows").text()).toBe("Part A · #5 of 30");

        expect(wrapper.find(".image-edit-panel").exists()).toBe(false);
        expect(wrapper.find(".fix-image-panel .details").text()).toBe(
            "page-5.jpg · in section “Part A”",
        );
        expect(nextButton(wrapper).text()).toBe("Save and next");
        expect(wrapper.find(".fix-image-panel .tip").text()).toContain(
            "Fields with an orange outline are empty.",
        );
        expect(serviceLinks(wrapper).map((link) => link.text())).toEqual([
            "Use as cover image",
            "Open the service here",
        ]);

        await wrapper.find(".side-panel .hide-panel").trigger("click");
        expect(wrapper.find(".panel-rail .rail-mark").exists()).toBe(true);
    });

    it("leaves the rail unmarked for an image with all its metadata", async () => {
        const { wrapper } = await mountTab(
            imagesMissingLabels(30, [2]),
            "?image=3",
        );

        await wrapper.find(".side-panel .hide-panel").trigger("click");
        expect(wrapper.find(".panel-rail .rail-mark").exists()).toBe(false);
    });

    it("says where an image is outside the sections, or its size without any", async () => {
        sectionsOf(["Part A", 1, 12]);
        const { wrapper } = await mountTab(makeImages(30), "?image=20");

        expect(wrapper.find(".fix-image-panel .details").text()).toBe(
            "page-20.jpg · not in a section",
        );
        expect(wrapper.find(".image-arrows").text()).toBe("#20 of 30");

        vi.mocked(fetchSections).mockResolvedValue([]);
        const { wrapper: unsectioned } = await mountTab(makeImages(30));
        expect(unsectioned.find(".fix-image-panel .details").text()).toBe(
            "page-1.jpg · 2000 × 1500",
        );
    });

    it("steps through the Images tab's filter, fading the rest", async () => {
        hostFilters.missingKey = "label";
        sectionsOf(["Part A", 1, 12], ["Part B", 13, 30]);
        const { wrapper, router } = await mountTab(
            imagesMissingLabels(30, [2, 5, 20]),
            "?image=5",
        );

        expect(wrapper.find(".image-arrows").text()).toBe(
            "2 of 3 · Part A · #5 of 30",
        );
        expect(wrapper.find(".filter-note span").text()).toBe(
            "The arrows step through the 3 images filtered on the Images tab (Missing: Label); the rest are faded.",
        );
        expect(wrapper.find(".filter-note button").text()).toBe("Show all 30");
        expect(wrapper.findAll(".strip-image.faded")).toHaveLength(27);
        expect(wrapper.find(".thumbnail-strip .legend").text()).toContain(
            "Faded: outside the filter",
        );
        expect(nextButton(wrapper).text()).toBe("Save, next missing Label");
        expect(wrapper.find(".fix-image-panel .tip").text()).toBe(
            "You are stepping through the images missing: Label. Each one you fix drops out of the list.",
        );

        await toolbarButton(wrapper, "Next image").trigger("click");
        await flushPromises();
        expect(router.currentRoute.value.query.image).toBe("20");
        expect(wrapper.find(".image-arrows").text()).toBe(
            "3 of 3 · Part B · #20 of 30",
        );

        await toolbarButton(wrapper, "Next image").trigger("click");
        await flushPromises();
        expect(router.currentRoute.value.query.image).toBe("2");

        await toolbarButton(wrapper, "Previous image").trigger("click");
        await flushPromises();
        expect(router.currentRoute.value.query.image).toBe("20");

        // A thumbnail the filter shows keeps the filter.
        await stripImages(wrapper)[4].trigger("click");
        await flushPromises();
        expect(router.currentRoute.value.query.image).toBe("5");
        expect(hostFilters.missingKey).toBe("label");

        // A faded one clears it.
        await stripImages(wrapper)[0].trigger("click");
        await flushPromises();
        expect(router.currentRoute.value.query.image).toBe("1");
        expect(hostFilters.missingKey).toBeNull();
        expect(wrapper.find(".filter-note").exists()).toBe(false);
        expect(wrapper.find(".image-arrows").text()).toBe("Part A · #1 of 30");
    });

    it("keeps an image the address names on screen when the filter leaves it out", async () => {
        hostFilters.missingKey = "label";
        const { wrapper, router } = await mountTab(
            imagesMissingLabels(30, [2, 20]),
            "?image=7",
        );

        expect(wrapper.find(".image-arrows").text()).toBe("#7 of 30");
        expect(stripImages(wrapper)[6].classes()).not.toContain("faded");

        await toolbarButton(wrapper, "Next image").trigger("click");
        await flushPromises();
        expect(router.currentRoute.value.query.image).toBe("20");
    });

    it("shows all the images again from the filter note", async () => {
        hostFilters.missingKey = "label";
        const { wrapper } = await mountTab(
            imagesMissingLabels(30, [2]),
            "?image=2",
        );

        await wrapper.find(".filter-note button").trigger("click");

        expect(hostFilters.missingKey).toBeNull();
        expect(wrapper.find(".filter-note").exists()).toBe(false);
        expect(wrapper.findAll(".strip-image.faded")).toHaveLength(0);
    });

    it("ignores a filter that matches nothing", async () => {
        hostFilters.missingKey = "label";
        const { wrapper } = await mountTab(makeImages(30), "?image=3");

        expect(wrapper.find(".filter-note").exists()).toBe(false);
        expect(wrapper.find(".image-arrows").text()).toBe("#3 of 30");
        expect(nextButton(wrapper).text()).toBe("Save, next missing Label");
    });

    it("shows a run of the strip and an overview bar of every image over 60", async () => {
        sectionsOf(["Vol. 1", 1, 40], ["Vol. 2", 41, 80]);
        const { wrapper, router } = await mountTab(
            imagesMissingLabels(80, [10, 45]),
            "?image=45",
        );

        const strip = stripImages(wrapper);
        expect(strip).toHaveLength(12);
        expect(strip[0].find(".position").text()).toBe("39");
        expect(strip[11].find(".position").text()).toBe("50");
        expect(wrapper.findAll(".thumbnail-strip .more")).toHaveLength(2);
        expect(wrapper.find(".thumbnail-strip .legend").exists()).toBe(false);
        expect(wrapper.find(".thumbnail-strip .section-break").exists()).toBe(
            false,
        );
        expect(wrapper.find(".image-arrows").text()).toBe("Vol. 2 · #45 of 80");

        const ticks = wrapper.findAll(".overview-bar .tick");
        expect(ticks).toHaveLength(80);
        expect(ticks[44].classes()).toEqual(["tick", "current", "marked"]);
        expect(ticks[44].attributes("aria-current")).toBe("true");
        expect(ticks[9].attributes("aria-label")).toBe("#10 page-10.jpg");
        expect(wrapper.findAll(".overview-bar .tick.marked")).toHaveLength(2);
        const sections = wrapper.findAll(".overview-bar .section");
        expect(sections.map((section) => section.text())).toEqual([
            "Vol. 1",
            "Vol. 2",
        ]);
        expect((sections[0].element as HTMLElement).style.flexGrow).toBe("40");
        expect(legendItems(wrapper, ".overview-bar")).toEqual([
            "complete",
            "missing metadata",
            "current",
        ]);

        await ticks[9].trigger("click");
        await flushPromises();
        expect(router.currentRoute.value.query.image).toBe("10");
        expect(wrapper.find(".fix-image-panel .details").text()).toBe(
            "page-10.jpg · in section “Vol. 1”",
        );
    });

    it("runs the strip through the filter over 60 images, naming a search", async () => {
        hostFilters.search = "page 7";
        vi.mocked(fetchSections).mockResolvedValue([
            makeSection("untitled", 1, 80, { label: {} }),
        ]);
        const { wrapper } = await mountTab(makeImages(80), "?image=72");

        expect(stripImages(wrapper).map((image) => image.text())).toEqual([
            "7",
            "70",
            "71",
            "72",
            "73",
            "74",
            "75",
            "76",
            "77",
            "78",
            "79",
        ]);
        expect(wrapper.find(".filter-note span").text()).toBe(
            "Showing the 11 images filtered on the Images tab (Search: “page 7”).",
        );
        expect(wrapper.find(".image-arrows").text()).toBe(
            "4 of 11 · Untitled section · #72 of 80",
        );
        expect(wrapper.findAll(".overview-bar .tick.faded")).toHaveLength(69);
        expect(wrapper.find(".overview-bar .section").text()).toBe(
            "Untitled section",
        );
        expect(wrapper.find(".overview-bar .legend").text()).toContain(
            "Faded: outside the filter",
        );
    });

    it("leaves the overview bar's sections out when there are none", async () => {
        const { wrapper } = await mountTab(makeImages(61));

        expect(wrapper.findAll(".overview-bar .tick")).toHaveLength(61);
        expect(wrapper.find(".overview-bar .sections").exists()).toBe(false);
    });

    it("puts the image's fields back with Cancel", async () => {
        const { wrapper } = await mountTab(
            imagesMissingLabels(30, [2, 5]),
            "?image=2",
        );
        const cancel = wrapper.find<HTMLButtonElement>(
            ".fix-image-panel .actions .cancel",
        );
        expect(cancel.text()).toBe("Cancel");
        expect(cancel.element.disabled).toBe(true);

        const label = wrapper.find<HTMLInputElement>("#fix-image-label");
        await label.setValue("Two");
        expect(cancel.element.disabled).toBe(false);
        await cancel.trigger("click");
        await flushPromises();

        expect(label.element.value).toBe("");
        expect(cancel.element.disabled).toBe(true);
        expect(updateMock).not.toHaveBeenCalled();
    });

    it("saves an image, then moves on to the next one missing the field", async () => {
        hostFilters.missingKey = "label";
        updateMock.mockImplementation(async (_service, imageId, changes) =>
            makeImage(Number(imageId.split("-")[1]), changes),
        );
        const { wrapper, router } = await mountTab(
            imagesMissingLabels(30, [2, 5]),
            "?image=2",
        );

        await wrapper.find("#fix-image-label").setValue("Two");
        await nextButton(wrapper).trigger("click");
        await flushPromises();

        expect(updateMock).toHaveBeenCalledWith("service-1", "image-2", {
            label: { en: ["Two"] },
        });
        expect(router.currentRoute.value.query.image).toBe("5");
        expect(wrapper.find(".fix-image-panel .message").text()).toBe(
            "Saved #2.",
        );
        expect(wrapper.find(".image-arrows").text()).toBe("1 of 1 · #5 of 30");

        // The last one empties the filter, which is cleared.
        await wrapper.find("#fix-image-label").setValue("Five");
        await nextButton(wrapper).trigger("click");
        await flushPromises();

        expect(router.currentRoute.value.query.image).toBe("5");
        expect(hostFilters.missingKey).toBeNull();
        expect(wrapper.find(".fix-image-panel .message").text()).toBe(
            "Saved #5. No images match the filter now, so it was cleared.",
        );
        expect(wrapper.find(".filter-note").exists()).toBe(false);

        // Moving on clears the message.
        await toolbarButton(wrapper, "Next image").trigger("click");
        await flushPromises();
        expect(wrapper.find(".fix-image-panel .message").text()).toBe("");
    });

    it("saves without moving, and moves on without saving", async () => {
        updateMock.mockImplementation(async (_service, imageId, changes) =>
            makeImage(Number(imageId.split("-")[1]), changes),
        );
        const { wrapper, router } = await mountTab(makeImages(30), "?image=3");

        await nextButton(wrapper).trigger("click");
        await flushPromises();
        expect(updateMock).not.toHaveBeenCalled();
        expect(router.currentRoute.value.query.image).toBe("4");

        await wrapper.find("#fix-image-label").setValue("Four");
        await saveButton(wrapper).trigger("click");
        await flushPromises();
        expect(updateMock).toHaveBeenCalledOnce();
        expect(router.currentRoute.value.query.image).toBe("4");
        expect(wrapper.find(".fix-image-panel .message").text()).toBe(
            "Saved #4.",
        );
        expect(wrapper.find(".deep-zoom .caption").text()).toBe("Four");

        await stripImages(wrapper)[9].trigger("click");
        await flushPromises();
        expect(wrapper.find(".fix-image-panel .message").text()).toBe("");
    });

    it("saves the image's Other fields too", async () => {
        vi.mocked(fetchFields).mockResolvedValue([
            {
                id: "specimen",
                level: "image",
                label: { en: ["Specimen"] },
                position: 1,
                filled_count: 0,
                created_at: "",
                updated_at: "",
            },
        ]);
        vi.mocked(setFieldValue).mockResolvedValue(undefined);
        const { wrapper, router } = await mountTab(makeImages(30), "?image=3");
        expect(wrapper.findAll(".strip-image .missing-mark")).toHaveLength(30);

        await wrapper.find("#fix-image-specimen").setValue("QZ-0118");
        await nextButton(wrapper).trigger("click");
        await flushPromises();

        expect(setFieldValue).toHaveBeenCalledWith(
            "service-1",
            "specimen",
            { en: ["QZ-0118"] },
            { image: "image-3" },
        );
        expect(updateMock).not.toHaveBeenCalled();
        expect(router.currentRoute.value.query.image).toBe("4");
        expect(wrapper.findAll(".strip-image .missing-mark")).toHaveLength(29);
        expect(stripImages(wrapper)[2].find(".missing-mark").exists()).toBe(
            false,
        );
    });

    it("stays on an image whose changes weren't saved", async () => {
        updateMock.mockRejectedValue(new Error("Server unavailable"));
        const { wrapper, router } = await mountTab(makeImages(30), "?image=3");

        await wrapper.find("#fix-image-label").setValue("Three");
        await nextButton(wrapper).trigger("click");
        await flushPromises();

        expect(router.currentRoute.value.query.image).toBe("3");
        expect(wrapper.find(".fix-image-panel .message").text()).toBe("");
        expect(document.body.textContent).toContain(
            "The changes weren't all saved",
        );

        await saveButton(wrapper).trigger("click");
        await flushPromises();
        expect(wrapper.find(".fix-image-panel .message").text()).toBe("");
    });
});

describe("ViewerTab's contents", () => {
    it("lists the sections beside the image, with how complete each is", async () => {
        volumes();
        const { wrapper } = await mountTab(
            imagesMissingLabels(80, [10]),
            "?image=75",
        );

        const rows = contentsRows(wrapper);
        expect(
            rows.map((row) => [
                row.find(".section-label").text(),
                row.find(".count").text(),
            ]),
        ).toEqual([
            ["Vol. 1", "40"],
            ["Vol. 2", "40"],
            ["Index", "10"],
        ]);
        // The smallest section the image is in is pointed out; the one
        // around it is only marked as holding the image.
        expect(rows.map((row) => row.attributes("aria-current"))).toEqual([
            undefined,
            undefined,
            "true",
        ]);
        expect(rows[1].classes()).toEqual(["section-row", "here"]);
        expect(rows[2].classes()).toEqual(["section-row", "here", "focused"]);
        expect((rows[2].element as HTMLElement).style.paddingInlineStart).toBe(
            "2.2rem",
        );
        const firstBar = rows[0].find(".bar");
        expect(firstBar.attributes("aria-label")).toBe(
            "98% of the images have complete metadata",
        );
        expect(firstBar.find(".fill").classes()).toContain("mostly");
        expect(
            (firstBar.find(".fill").element as HTMLElement).style.inlineSize,
        ).toBe("97.5%");
        expect(rows[1].find(".fill").classes()).toContain("complete");
        expect(wrapper.find(".contents-panel .note").text()).toBe(
            "Bars show how many images in each section have complete metadata.",
        );
    });

    it("points out a picked section and its images until the image leaves it", async () => {
        volumes();
        const { wrapper, router } = await mountTab(makeImages(80), "?image=75");
        const focused = (): string[] =>
            contentsRows(wrapper)
                .filter((row) => row.classes().includes("focused"))
                .map((row) => row.find(".section-label").text());
        const striped = (): number[] =>
            stripImages(wrapper)
                .filter((image) => image.classes().includes("in-section"))
                .map((image) => Number(image.find(".position").text()));

        expect(focused()).toEqual(["Index"]);
        expect(striped().every((position) => position >= 71)).toBe(true);

        // Vol. 2 starts before the Index, so it is picked, not the Index.
        await contentsRows(wrapper)[1].trigger("click");
        await flushPromises();
        expect(router.currentRoute.value.query.image).toBe("41");
        expect(focused()).toEqual(["Vol. 2"]);

        // Still in Vol. 2, though now in its Index too.
        await router.push({ query: { image: "75" } });
        await flushPromises();
        expect(focused()).toEqual(["Vol. 2"]);
        expect(striped()).toContain(70);

        await router.push({ query: { image: "10" } });
        await flushPromises();
        expect(focused()).toEqual(["Vol. 1"]);
        expect(striped()).toContain(10);
        expect(striped()).not.toContain(41);
    });

    it("points out no section for an image outside them", async () => {
        sectionsOf(["Part A", 1, 12]);
        const { wrapper } = await mountTab(makeImages(30), "?image=20");

        expect(wrapper.find(".contents-panel .focused").exists()).toBe(false);
        expect(wrapper.find(".strip-image.in-section").exists()).toBe(false);
        expect(legendItems(wrapper, ".thumbnail-strip")).toEqual([
            "missing metadata",
            "current",
        ]);
    });

    it("goes to a section, keeping to the filter while it can", async () => {
        volumes();
        hostFilters.missingKey = "label";
        const { wrapper, router } = await mountTab(
            imagesMissingLabels(80, [10, 50]),
            "?image=10",
        );

        await contentsRows(wrapper)[1].trigger("click");
        await flushPromises();
        expect(router.currentRoute.value.query.image).toBe("50");
        expect(hostFilters.missingKey).toBe("label");

        // Nothing in the Index is missing a label: the filter is cleared.
        await contentsRows(wrapper)[2].trigger("click");
        await flushPromises();
        expect(router.currentRoute.value.query.image).toBe("71");
        expect(hostFilters.missingKey).toBeNull();

        await contentsRows(wrapper)[0].trigger("click");
        await flushPromises();
        expect(router.currentRoute.value.query.image).toBe("1");
    });

    it("hides and shows the contents", async () => {
        volumes();
        const { wrapper } = await mountTab(makeImages(80));
        expect(contentsToggle(wrapper).text()).toBe("Contents");
        expect(contentsToggle(wrapper).attributes("aria-pressed")).toBe("true");

        await wrapper.find(".contents-panel .hide-contents").trigger("click");
        expect(wrapper.find(".contents-panel").exists()).toBe(false);
        expect(contentsToggle(wrapper).attributes("aria-pressed")).toBe(
            "false",
        );

        await contentsToggle(wrapper).trigger("click");
        expect(wrapper.find(".contents-panel").exists()).toBe(true);
    });

    it("names a section without a label", async () => {
        vi.mocked(fetchSections).mockResolvedValue([
            makeSection("untitled", 1, 30, { label: {} }),
        ]);
        const { wrapper } = await mountTab(makeImages(30));

        expect(wrapper.find(".contents-panel .section-label").text()).toBe(
            "Untitled section",
        );
    });

    it("has no contents without sections, or in a small service", async () => {
        const { wrapper } = await mountTab(makeImages(80));
        expect(wrapper.find(".contents-panel").exists()).toBe(false);
        expect(contentsToggle(wrapper).exists()).toBe(false);

        sectionsOf(["Part A", 1, 3]);
        const { wrapper: small } = await mountTab(makeImages(3));
        expect(small.find(".contents-panel").exists()).toBe(false);
        expect(contentsToggle(small).exists()).toBe(false);
    });
});

describe("ViewerTab's cover and start", () => {
    it("says the first image is the cover and the start until others are chosen", async () => {
        const { wrapper } = await mountTab(makeImages(30), "?image=1");

        const links = serviceLinks(wrapper);
        expect(links.map((link) => link.text())).toEqual([
            "Cover image ✓",
            "Service opens here ✓",
        ]);
        expect(links.map((link) => link.attributes("disabled"))).toEqual([
            "",
            "",
        ]);
    });

    it("makes the image on screen the cover, then the start", async () => {
        vi.mocked(updateService).mockImplementation(async (_id, changes) =>
            makeService({ ...hostService.value, ...changes }),
        );
        const { wrapper } = await mountTab(makeImages(30), "?image=5");

        await serviceLinks(wrapper)[0].trigger("click");
        await flushPromises();
        expect(updateService).toHaveBeenCalledWith("service-1", {
            thumbnail_image: "image-5",
        });
        expect(serviceLinks(wrapper)[0].text()).toBe("Cover image ✓");
        expect(wrapper.find(".fix-image-panel .message").text()).toBe(
            "#5 is now the cover image (IIIF thumbnail).",
        );

        await serviceLinks(wrapper)[1].trigger("click");
        await flushPromises();
        expect(updateService).toHaveBeenLastCalledWith("service-1", {
            start_image: "image-5",
        });
        expect(serviceLinks(wrapper)[1].text()).toBe("Service opens here ✓");
        expect(wrapper.find(".fix-image-panel .message").text()).toBe(
            "The service now opens at #5 (IIIF start).",
        );
    });

    it("holds the links while the service saves", async () => {
        let finish: () => void = () => {};
        vi.mocked(updateService).mockImplementation(
            (_id, changes) =>
                new Promise((resolve) => {
                    finish = () =>
                        resolve(
                            makeService({ ...hostService.value, ...changes }),
                        );
                }),
        );
        const { wrapper } = await mountTab(makeImages(30), "?image=5");

        await serviceLinks(wrapper)[1].trigger("click");
        expect(
            serviceLinks(wrapper).map((link) => link.attributes("disabled")),
        ).toEqual(["", ""]);

        finish();
        await flushPromises();
        expect(serviceLinks(wrapper)[0].attributes("disabled")).toBeUndefined();
    });

    it("says when the service wasn't changed", async () => {
        vi.mocked(updateService).mockRejectedValue(
            new Error("Server unavailable"),
        );
        const { wrapper } = await mountTab(makeImages(30), "?image=5");

        await serviceLinks(wrapper)[0].trigger("click");
        await flushPromises();

        expect(serviceLinks(wrapper)[0].text()).toBe("Use as cover image");
        expect(wrapper.find(".fix-image-panel .message").text()).toBe("");
        expect(document.body.textContent).toContain(
            "The service wasn't changed",
        );
    });

    it("says why a failure that isn't an error happened", async () => {
        vi.mocked(updateService).mockRejectedValue("Offline");
        const { wrapper } = await mountTab(makeImages(30), "?image=5");

        await serviceLinks(wrapper)[1].trigger("click");
        await flushPromises();

        expect(document.body.textContent).toContain("Offline");
    });

    it("takes the first image as the cover before the service loads", async () => {
        hostService.value = null;
        const { wrapper } = await mountTab(makeImages(30));

        expect(serviceLinks(wrapper)[0].text()).toBe("Cover image ✓");
    });
});

describe("ViewerTab loading images", () => {
    const INFO = (position: number): string =>
        `http://localhost:8182/iiif/3/page-${position}.jpg/info.json`;
    const THUMBNAIL = (position: number): string =>
        `http://localhost:8182/iiif/3/page-${position}.jpg/full/!128,128/0/default.jpg`;
    // Each new Image() the tab makes, to preload a thumbnail.
    let preloaded: string[];

    beforeEach(() => {
        preloaded = [];
        vi.stubGlobal(
            "Image",
            class {
                set src(url: string) {
                    preloaded.push(url);
                }
            },
        );
        vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}"));
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
        vi.useRealTimers();
    });

    function fetched(): string[] {
        return vi.mocked(fetch).mock.calls.map((call) => String(call[0]));
    }

    it("asks for tiles a few at a time, retries them and draws each level as it comes", async () => {
        await mountTab(makeImages(2));

        expect(openSeadragonMock.mock.calls.at(-1)![0]).toMatchObject({
            immediateRender: true,
            imageLoaderLimit: 4,
            tileRetryMax: 2,
        });
    });

    it("shows the strip's thumbnail first, then adds the image's tiles over it", async () => {
        await mountTab(makeImages(2), "?image=2");

        expect(openedPlaceholders()).toEqual([
            {
                tileSource: { type: "image", url: THUMBNAIL(2) },
                x: 0,
                y: 0,
                height: 1,
            },
        ]);
        expect(viewer().addTiledImage).not.toHaveBeenCalled();
        expect(openedPages()).toEqual([
            { tileSource: INFO(2), x: 0, y: 0, height: 1 },
        ]);
    });

    it("adds the tiles when the placeholder can't be shown, and fits them", async () => {
        await mountTab(makeImages(2));

        viewer().handlers["open-failed"]();
        const [tiles] = viewer().addTiledImage.mock.calls.at(-1)!;
        expect(tiles.tileSource).toBe(INFO(1));
        expect(viewer().viewport.goHome).not.toHaveBeenCalled();

        tiles.success({ item: {} });
        expect(viewer().viewport.goHome).toHaveBeenCalledWith(true);
    });

    it("drops tiles that arrive after another image was opened", async () => {
        const { wrapper } = await mountTab(makeImages(2));
        const [first] = addedTiles();
        first.success({ item: "tiles of #1" });
        expect(viewer().world.removeItem).not.toHaveBeenCalled();
        expect(viewer().viewport.goHome).not.toHaveBeenCalled();

        const [late] = addedTiles();
        await stripImages(wrapper)[1].trigger("click");
        await flushPromises();
        late.success({ item: "late tiles of #1" });
        late.error();
        await flushPromises();

        expect(viewer().world.removeItem).toHaveBeenCalledWith(
            "late tiles of #1",
        );
        expect(wrapper.find(".deep-zoom .failed").exists()).toBe(false);
    });

    it("says it is loading until a tile of the image is drawn", async () => {
        const { wrapper } = await mountTab(makeImages(2));
        expect(wrapper.find(".deep-zoom .loading").text()).toBe(
            "Loading image…",
        );

        // The placeholder's own tile doesn't count.
        viewer().handlers["tile-loaded"]({ tiledImage: { source: {} } });
        await flushPromises();
        expect(wrapper.find(".deep-zoom .loading").exists()).toBe(true);

        await drawTile();
        expect(wrapper.find(".deep-zoom .loading").exists()).toBe(false);

        await stripImages(wrapper)[1].trigger("click");
        await flushPromises();
        expect(wrapper.find(".deep-zoom .loading").text()).toBe(
            "Loading image…",
        );
    });

    it("says when tiles still fail after being asked for again", async () => {
        const { wrapper } = await mountTab(makeImages(2));
        await drawTile();
        const image = { source: new OpenSeadragon.IIIFTileSource() };

        viewer().handlers["tile-load-failed"]({
            tiledImage: image,
            maxReached: false,
        });
        viewer().handlers["tile-load-failed"]({
            tiledImage: { source: {} },
            maxReached: true,
        });
        await flushPromises();
        expect(wrapper.find(".deep-zoom .loading").exists()).toBe(false);

        viewer().handlers["tile-load-failed"]({
            tiledImage: image,
            maxReached: true,
        });
        await flushPromises();
        expect(wrapper.find(".deep-zoom .loading").text()).toBe(
            "Parts of this image didn't load. Its image server may be slow or unavailable.",
        );

        await stripImages(wrapper)[1].trigger("click");
        await flushPromises();
        expect(wrapper.find(".deep-zoom .loading").text()).toBe(
            "Loading image…",
        );
    });

    it("says the image couldn't be loaded when its info.json fails, not its placeholder", async () => {
        const { wrapper } = await mountTab(makeImages(2));

        viewer().handlers["open-failed"]();
        await flushPromises();
        expect(wrapper.find(".deep-zoom .failed").exists()).toBe(false);

        viewer().addTiledImage.mock.calls.at(-1)![0].error();
        await flushPromises();
        expect(wrapper.find(".deep-zoom .failed").text()).toContain(
            "couldn't be loaded",
        );
        expect(wrapper.find(".deep-zoom .loading").exists()).toBe(false);
    });

    it("loads the strip once the image shows, or after a few seconds", async () => {
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
        const { wrapper } = await mountTab(makeImages(3));
        expect(stripImages(wrapper)[1].find("img").exists()).toBe(false);

        vi.advanceTimersByTime(4000);
        await flushPromises();

        expect(stripImages(wrapper)[1].find("img").attributes("src")).toBe(
            THUMBNAIL(2),
        );
    });

    it("fetches the next image ahead once one shows, each once", async () => {
        const { wrapper } = await mountTab(makeImages(3));
        expect(fetched()).toEqual([]);

        await drawTile();
        expect(fetched()).toEqual([INFO(2)]);
        expect(preloaded).toEqual([THUMBNAIL(2)]);
        expect(vi.mocked(fetch).mock.calls[0][1]).toEqual({
            mode: "cors",
            credentials: "omit",
        });

        // Wrapping around to the first, already fetched by the browser.
        await stripImages(wrapper)[2].trigger("click");
        await flushPromises();
        await drawTile();
        await drawTile();
        expect(fetched()).toEqual([INFO(2), INFO(1)]);

        await stripImages(wrapper)[0].trigger("click");
        await flushPromises();
        await drawTile();
        expect(fetched()).toEqual([INFO(2), INFO(1)]);
    });

    it("fetches nothing ahead for a single image, and shrugs off a failed fetch", async () => {
        vi.mocked(fetch).mockRejectedValue(new Error("offline"));
        await mountTab(makeImages(2));

        await drawTile();
        await flushPromises();
        expect(fetched()).toEqual([INFO(2)]);

        await mountTab(makeImages(1));
        await drawTile();
        expect(fetched()).toEqual([INFO(2)]);
    });

    it("fetches the next spread ahead in the two-page view", async () => {
        hostService.value = makeService({ behavior: ["paged"] });
        const { wrapper } = await mountTab(makeImages(6), "?image=2");
        await layoutButtons(wrapper)[1].trigger("click");
        await flushPromises();

        await drawTile();

        expect(fetched()).toEqual([INFO(4), INFO(5)]);
        expect(openedPlaceholders().map((layer) => layer.tileSource)).toEqual([
            { type: "image", url: THUMBNAIL(2) },
            { type: "image", url: THUMBNAIL(3) },
        ]);
    });
});

describe("ViewerTab's two-page view", () => {
    // 2000 × 1500 pages: each 4/3 wide, with a gap of 0.02.
    const PAGE_WIDTH = 2000 / 1500;
    const SECOND_PAGE_X = PAGE_WIDTH + 0.02;

    beforeEach(() => {
        hostService.value = makeService({ behavior: ["paged"] });
    });

    it("shows a spread of two pages, ringing the current one", async () => {
        const { wrapper, router } = await mountTab(makeImages(6), "?image=2");
        expect(layoutButtons(wrapper).map((button) => button.text())).toEqual([
            "One page",
            "Two pages",
        ]);
        expect(
            layoutButtons(wrapper).map((button) =>
                button.attributes("aria-pressed"),
            ),
        ).toEqual(["true", "false"]);
        expect(viewer().addOverlay).not.toHaveBeenCalled();

        await layoutButtons(wrapper)[1].trigger("click");
        await flushPromises();

        expect(layoutButtons(wrapper)[1].attributes("aria-pressed")).toBe(
            "true",
        );
        const pages = openedPages();
        expect(pages.map((page) => page.tileSource)).toEqual([
            "http://localhost:8182/iiif/3/page-2.jpg/info.json",
            "http://localhost:8182/iiif/3/page-3.jpg/info.json",
        ]);
        expect(pages[1].x).toBeCloseTo(SECOND_PAGE_X);
        expect(wrapper.find(".deep-zoom .caption").text()).toBe(
            "Page 2  |  Page 3",
        );
        viewer().handlers.open();
        expect(ringPlace()).toMatchObject({ x: 0, y: 0, height: 1 });
        expect(ringPlace().width).toBeCloseTo(PAGE_WIDTH);

        // The next image is in the same spread: only the ring moves.
        const opens = viewer().open.mock.calls.length;
        await toolbarButton(wrapper, "Next image").trigger("click");
        await flushPromises();
        expect(router.currentRoute.value.query.image).toBe("3");
        expect(viewer().open.mock.calls.length).toBe(opens);
        expect(ringPlace().x).toBeCloseTo(SECOND_PAGE_X);
    });

    it("picks the other page with a click, and lets other clicks zoom", async () => {
        const { wrapper, router } = await mountTab(makeImages(6), "?image=3");
        await layoutButtons(wrapper)[1].trigger("click");
        await flushPromises();
        const click = (x: number, y = 0.5, quick = true) => {
            const event = {
                quick,
                position: { x, y },
                preventDefaultAction: false,
            };
            viewer().handlers["canvas-click"](event);
            return event;
        };

        // The current page, a drag, the gap and below the pages: no pick.
        expect(click(SECOND_PAGE_X + 0.5).preventDefaultAction).toBe(false);
        expect(click(0.5, 0.5, false).preventDefaultAction).toBe(false);
        expect(click(PAGE_WIDTH + 0.01).preventDefaultAction).toBe(false);
        expect(click(0.5, 1.5).preventDefaultAction).toBe(false);
        await flushPromises();
        expect(router.currentRoute.value.query.image).toBe("3");

        expect(click(0.5).preventDefaultAction).toBe(true);
        await flushPromises();
        expect(router.currentRoute.value.query.image).toBe("2");
    });

    it("shows the first page and a non-paged image on their own", async () => {
        const images = makeImages(6).map((image) =>
            image.position === 4
                ? { ...image, behavior: ["non-paged"] }
                : image,
        );
        const { wrapper, router } = await mountTab(images, "?image=1");
        await layoutButtons(wrapper)[1].trigger("click");
        await flushPromises();
        expect(openedUrl()).toBe(
            "http://localhost:8182/iiif/3/page-1.jpg/info.json",
        );
        viewer().handlers.open();
        expect(viewer().clearOverlays).toHaveBeenCalled();
        expect(viewer().addOverlay).not.toHaveBeenCalled();
        // A click in one-image view is OpenSeadragon's to zoom.
        const event = { quick: true, position: { x: 0.5, y: 0.5 } };
        viewer().handlers["canvas-click"](event);
        expect(event).not.toHaveProperty("preventDefaultAction");

        await router.replace({ query: { image: "4" } });
        await flushPromises();
        expect(wrapper.find(".deep-zoom .caption").text()).toBe("Page 4");
    });

    it("goes back to one page", async () => {
        const { wrapper } = await mountTab(makeImages(6), "?image=2");
        await layoutButtons(wrapper)[1].trigger("click");
        await flushPromises();

        await layoutButtons(wrapper)[0].trigger("click");
        await flushPromises();

        expect(openedUrl()).toBe(
            "http://localhost:8182/iiif/3/page-2.jpg/info.json",
        );
        expect(wrapper.find(".deep-zoom .caption").text()).toBe("Page 2");
    });

    it("offers two pages only for a paged service of several images", async () => {
        const { wrapper } = await mountTab(makeImages(1));
        expect(wrapper.find(".page-layout").exists()).toBe(false);

        hostService.value = makeService();
        const { wrapper: notPaged } = await mountTab(makeImages(6));
        expect(notPaged.find(".page-layout").exists()).toBe(false);
        expect(notPaged.find(".page-mode").exists()).toBe(false);
    });

    it("sets how an image shows in the two-page view", async () => {
        updateMock.mockImplementation(async (_service, imageId, changes) =>
            makeImage(Number(imageId.split("-")[1]), changes),
        );
        const { wrapper } = await mountTab(makeImages(30), "?image=4");
        const field = wrapper.find(".fix-image-panel .page-mode");
        expect(field.text()).toContain("In the two-page view");
        expect(field.text()).toContain("behavior");
        expect(field.text()).toContain("Normal page");

        field
            .findComponent(Select)
            .vm.$emit("update:modelValue", "facing-pages");
        await flushPromises();
        await saveButton(wrapper).trigger("click");
        await flushPromises();

        expect(updateMock).toHaveBeenCalledWith("service-1", "image-4", {
            behavior: ["facing-pages"],
        });

        // And back to an ordinary page.
        wrapper
            .find(".fix-image-panel .page-mode")
            .findComponent(Select)
            .vm.$emit("update:modelValue", "page");
        await flushPromises();
        await saveButton(wrapper).trigger("click");
        await flushPromises();
        expect(updateMock).toHaveBeenLastCalledWith("service-1", "image-4", {
            behavior: [],
        });
    });

    it("has the field in the small-service panel too", async () => {
        const { wrapper } = await mountTab(makeImages(3));

        expect(wrapper.find(".image-edit-panel .page-mode").exists()).toBe(
            true,
        );
    });
});

describe("ViewerTab for a partner's service", () => {
    beforeEach(() => {
        hostReadOnly.value = true;
    });

    it("shows a larger service's image read only, with contents but no fix panel", async () => {
        volumes();
        const { wrapper } = await mountTab(makeImages(80));

        expect(wrapper.find(".fix-image-panel").exists()).toBe(false);
        expect(contentsToggle(wrapper).exists()).toBe(true);
        expect(contentsRows(wrapper).length).toBeGreaterThan(0);
        const panel = wrapper.find(".image-edit-panel");
        expect(panel.find(".read-only-note").exists()).toBe(true);
        expect(panel.find(".actions").exists()).toBe(false);
        expect(
            panel.find("#image-edit-label").attributes("readonly"),
        ).toBeDefined();
        // Read-only text looks disabled, as the Rights select is.
        expect(
            panel
                .findAll(".image-fields-form input")
                .every((input) => input.classes("read-only")),
        ).toBe(true);
    });
});

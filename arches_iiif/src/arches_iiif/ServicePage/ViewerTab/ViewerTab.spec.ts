import { enableAutoUnmount, flushPromises } from "@vue/test-utils";
import { defineComponent, h, ref } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import OpenSeadragon from "openseadragon";
import Toast from "openvue/toast";

import ViewerTab from "@/arches_iiif/ServicePage/ViewerTab/ViewerTab.vue";
import { provideService } from "@/arches_iiif/ServicePage/service-context.ts";
import {
    fetchFieldValues,
    fetchFields,
    fetchSections,
    fetchServiceImages,
    updateServiceImage,
} from "@/arches_iiif/api.ts";
import {
    makeImage,
    makeImages,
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
    updateServiceImage: vi.fn(),
}));

// The stand-in vitest.setup.mts gives for OpenSeadragon's viewer.
interface FakeViewer {
    handlers: Record<string, () => void>;
    open: ReturnType<typeof vi.fn>;
    destroy: ReturnType<typeof vi.fn>;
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

const Host = defineComponent({
    setup() {
        provideService({ service: hostService, reload: () => {} });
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

function openedUrl(): string {
    const options = openSeadragonMock.mock.calls.at(-1)![0] as {
        tileSources: string;
    };
    return options.tileSources;
}

function toolbarButton(wrapper: VueWrapper, label: string) {
    return wrapper.find(`.viewer-toolbar button[aria-label="${label}"]`);
}

function stripImages(wrapper: VueWrapper) {
    return wrapper.findAll(".thumbnail-strip .strip-image");
}

enableAutoUnmount(afterEach);

beforeEach(() => {
    vi.clearAllMocks();
    hostService.value = makeService();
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
        expect(strip[0].find("img").attributes("src")).toBe(
            "http://localhost:8182/iiif/3/page-1.jpg/full/!128,128/0/default.jpg",
        );
        expect(wrapper.find(".thumbnail-strip .more").exists()).toBe(false);
        expect(wrapper.find(".image-edit-panel h2").text()).toBe("Page 2");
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
        expect(viewer().open).toHaveBeenLastCalledWith({
            tileSource: "http://localhost:8182/iiif/3/page-3.jpg/info.json",
        });
        expect(wrapper.find(".deep-zoom .caption").text()).toBe("Page 3");

        await toolbarButton(wrapper, "Next image").trigger("click");
        await flushPromises();
        expect(router.currentRoute.value.query.image).toBe("1");

        await toolbarButton(wrapper, "Previous image").trigger("click");
        await flushPromises();
        expect(router.currentRoute.value.query.image).toBe("3");
        expect(wrapper.find(".image-edit-panel h2").text()).toBe("Page 3");
    });

    it("shows a run of the strip around the current image in a longer service", async () => {
        const { wrapper } = await mountTab(makeImages(30), "?image=15");

        const strip = stripImages(wrapper);
        expect(strip).toHaveLength(12);
        expect(strip[0].text()).toBe("9");
        expect(strip[11].text()).toBe("20");
        expect(wrapper.findAll(".thumbnail-strip .more")).toHaveLength(2);
        expect(wrapper.find(".image-viewer").classes()).not.toContain(
            "one-image",
        );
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

        viewer().handlers["open-failed"]();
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

    it("shows the view link disabled until publishing arrives", async () => {
        const { wrapper } = await mountTab(makeImages(2));

        const link = wrapper.find(".viewer-toolbar .outlined");
        expect(link.text()).toBe("Copy link to this view");
        expect(link.attributes("disabled")).toBeDefined();
        expect(wrapper.find(".viewer-toolbar").text()).toContain(
            "comes with publishing",
        );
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

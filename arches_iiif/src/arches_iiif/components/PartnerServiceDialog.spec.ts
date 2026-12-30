import { enableAutoUnmount, flushPromises } from "@vue/test-utils";
import { defineComponent, h, ref } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import Toast from "openvue/toast";

import PartnerServiceDialog from "@/arches_iiif/components/PartnerServiceDialog.vue";
import {
    ApiError,
    addPartnerService,
    checkPartnerService,
} from "@/arches_iiif/api.ts";
import {
    makePartnerPreview,
    makeService,
    mountPage,
} from "@/arches_iiif/test-utils.ts";

import type { VueWrapper } from "@vue/test-utils";

vi.mock("@/arches_iiif/api.ts", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/arches_iiif/api.ts")>()),
    checkPartnerService: vi.fn(),
    addPartnerService: vi.fn(),
}));

const checkMock = vi.mocked(checkPartnerService);
const addMock = vi.mocked(addPartnerService);

const ADDRESS = "https://museum.example/iiif/ledger/manifest";

// Opens and closes the dialog as the pages do, with the toasts they host.
const DialogHost = defineComponent({
    setup() {
        const visible = ref(false);
        return () =>
            h("div", [
                h(
                    "button",
                    { class: "open", onClick: () => (visible.value = true) },
                    "Open",
                ),
                h("span", { class: "is-open" }, String(visible.value)),
                h(PartnerServiceDialog, {
                    visible: visible.value,
                    "onUpdate:visible": (value: boolean) =>
                        (visible.value = value),
                }),
                h(Toast),
            ]);
    },
});

async function openDialog() {
    const mounted = await mountPage(DialogHost);
    await mounted.wrapper.find("button.open").trigger("click");
    await flushPromises();
    return mounted;
}

function dialog(): Element {
    return [...document.body.querySelectorAll(".p-dialog")].at(-1)!;
}

function button(label: string): HTMLButtonElement {
    return [...dialog().querySelectorAll<HTMLButtonElement>("button")].find(
        (candidate) => candidate.textContent?.trim() === label,
    )!;
}

function addressInput(): HTMLInputElement {
    return dialog().querySelector<HTMLInputElement>(".address-row input")!;
}

async function type(value: string): Promise<void> {
    const input = addressInput();
    input.value = value;
    input.dispatchEvent(new Event("input"));
    await flushPromises();
}

async function click(label: string): Promise<void> {
    button(label).click();
    await flushPromises();
}

async function checkAddress(): Promise<void> {
    await type(`  ${ADDRESS} `);
    await click("Check");
}

function checkTexts(): string[] {
    return [...dialog().querySelectorAll(".check-text")].map(
        (check) => check.textContent?.trim() ?? "",
    );
}

function isOpen(wrapper: VueWrapper): boolean {
    return wrapper.find(".is-open").text() === "true";
}

enableAutoUnmount(afterEach);

beforeEach(() => {
    checkMock.mockReset();
    addMock.mockReset();
    checkMock.mockResolvedValue(makePartnerPreview());
});

describe("PartnerServiceDialog", () => {
    it("checks the address and shows what adding it would give", async () => {
        await openDialog();
        expect(button("Check").disabled).toBe(true);
        expect(button("Link service").disabled).toBe(true);

        await checkAddress();

        expect(checkMock).toHaveBeenCalledWith(ADDRESS);
        expect(dialog().querySelector(".found strong")!.textContent).toBe(
            "Accession ledger",
        );
        expect(dialog().querySelector(".found .hint")!.textContent).toBe(
            "The Museum · 3 images · IIIF Presentation 3",
        );
        const thumbnails = [
            ...dialog().querySelectorAll<HTMLImageElement>(".preview-image"),
        ].map((image) => image.getAttribute("src"));
        expect(thumbnails).toEqual([
            "https://images.museum.example/iiif/3/page-1/full/!96,96/0/default.jpg",
            "https://images.museum.example/iiif/3/page-2/full/!96,96/0/default.jpg",
            "https://images.museum.example/iiif/3/page-3/full/!96,96/0/default.jpg",
        ]);
        expect(checkTexts()[0]).toBe(
            "Valid IIIF Presentation 3 manifest · 3 images",
        );
        expect(button("Link service").disabled).toBe(false);
    });

    it("names an untitled manifest, and leaves out a provider it doesn't name", async () => {
        checkMock.mockResolvedValue(
            makePartnerPreview({ label: {}, provider: "" }),
        );
        await openDialog();

        await checkAddress();

        expect(dialog().querySelector(".found strong")!.textContent).toBe(
            "Untitled image service",
        );
        expect(dialog().querySelector(".found .hint")!.textContent).toBe(
            "3 images · IIIF Presentation 3",
        );
    });

    it("checks when Enter is pressed, if there is an address", async () => {
        await openDialog();

        addressInput().dispatchEvent(
            new KeyboardEvent("keydown", { key: "Enter" }),
        );
        await flushPromises();
        expect(checkMock).not.toHaveBeenCalled();

        await type(ADDRESS);
        addressInput().dispatchEvent(
            new KeyboardEvent("keydown", { key: "Enter" }),
        );
        await flushPromises();
        expect(checkMock).toHaveBeenCalledWith(ADDRESS);
    });

    it("checks a link dropped on the address", async () => {
        await openDialog();
        const drop = (types: Record<string, string>) => {
            const event = new Event("drop", { cancelable: true });
            Object.defineProperty(event, "dataTransfer", {
                value: { getData: (type: string) => types[type] ?? "" },
            });
            addressInput().dispatchEvent(event);
            return event;
        };

        drop({ "text/uri-list": "" });
        // Dropped files, say, carry no text.
        addressInput().dispatchEvent(new Event("drop", { cancelable: true }));
        await flushPromises();
        expect(checkMock).not.toHaveBeenCalled();

        const event = drop({ "text/uri-list": `${ADDRESS}\r\n# a comment` });
        await flushPromises();

        expect(event.defaultPrevented).toBe(true);
        expect(addressInput().value).toBe(ADDRESS);
        expect(checkMock).toHaveBeenCalledWith(ADDRESS);
    });

    it("says why the address couldn't be read, until it changes", async () => {
        checkMock.mockRejectedValue(
            new ApiError(400, "This isn't a IIIF manifest.", {
                url: ["This isn't a IIIF manifest."],
            }),
        );
        await openDialog();

        await checkAddress();

        expect(dialog().querySelector(".p-message")!.textContent).toContain(
            "This isn't a IIIF manifest.",
        );
        expect(dialog().querySelector(".found")).toBeNull();

        await type("https://museum.example/other");
        expect(dialog().querySelector(".p-message")).toBeNull();
    });

    it("needs checking again after the address changes", async () => {
        await openDialog();
        await checkAddress();

        await type("https://museum.example/other");

        expect(dialog().querySelector(".found")).toBeNull();
        expect(button("Link service").disabled).toBe(true);
    });

    it("links to it, then opens the new service", async () => {
        addMock.mockResolvedValue({
            ...makeService({ id: "linked-1", is_linked: true }),
            warnings: ["Canvas 4 has no IIIF image service; not imported."],
        });
        const { wrapper, router } = await openDialog();
        await checkAddress();

        await click("Link service");

        expect(addMock).toHaveBeenCalledWith(ADDRESS, "link");
        expect(isOpen(wrapper)).toBe(false);
        expect(router.currentRoute.value.fullPath).toBe(
            "/plugins/arches-iiif/services/linked-1",
        );
        const toast = document.body.querySelector(".p-toast")!.textContent;
        expect(toast).toContain("Linked “Ledger”");
        expect(toast).toContain(
            "Canvas 4 has no IIIF image service; not imported.",
        );
    });

    it("makes an editable copy when that is chosen", async () => {
        addMock.mockResolvedValue({
            ...makeService({ id: "copy-1", label: {} }),
            warnings: [],
        });
        await openDialog();
        await checkAddress();
        const modes = [
            ...dialog().querySelectorAll<HTMLButtonElement>(".mode"),
        ];
        expect(modes.map((mode) => mode.getAttribute("aria-checked"))).toEqual([
            "true",
            "false",
        ]);

        modes[1].click();
        await flushPromises();
        expect(modes[1].getAttribute("aria-checked")).toBe("true");
        await click("Make copy");

        expect(addMock).toHaveBeenCalledWith(ADDRESS, "copy");
        // An untitled copy is named after what the check found.
        expect(document.body.querySelector(".p-toast")!.textContent).toContain(
            "Copied “Accession ledger”",
        );
    });

    it("says why it wasn't added, and stays open", async () => {
        addMock.mockRejectedValue("No answer from museum.example.");
        const { wrapper } = await openDialog();
        await checkAddress();

        await click("Link service");

        expect(isOpen(wrapper)).toBe(true);
        expect(dialog().querySelector(".p-message")!.textContent).toContain(
            "No answer from museum.example.",
        );
    });

    it("starts afresh each time it opens", async () => {
        const { wrapper } = await openDialog();
        await checkAddress();
        dialog().querySelectorAll<HTMLButtonElement>(".mode")[1].click();
        await click("Cancel");
        expect(isOpen(wrapper)).toBe(false);
        await wrapper.find("button.open").trigger("click");
        await flushPromises();
        dialog()
            .querySelector<HTMLButtonElement>(".p-dialog-close-button")!
            .click();
        await flushPromises();
        expect(isOpen(wrapper)).toBe(false);

        await wrapper.find("button.open").trigger("click");
        await flushPromises();

        expect(addressInput().value).toBe("");
        expect(dialog().querySelector(".found")).toBeNull();
        expect(button("Link service")).toBeDefined();
    });
});

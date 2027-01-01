import { vi } from "vitest";

// routes.ts builds paths from Arches' URL globals, which tests don't load.
vi.mock("arches", () => ({
    default: {
        urls: {
            plugin: (slug: string) => `/plugins/${slug}`,
        },
    },
}));

function interpolate(
    text: string,
    values: Record<string, unknown> = {},
): string {
    return text.replace(/%\{\s*(\w+)\s*\}/g, (_match, key: string) =>
        String(values[key]),
    );
}

vi.mock("vue3-gettext", () => ({
    useGettext: () => ({
        $gettext: (text: string) => text,
        $ngettext: (singular: string, plural: string, count: number) =>
            count === 1 ? singular : plural,
        interpolate,
        current: "en",
    }),
}));

// jsdom has no ResizeObserver; OpenVue's auto-resizing Textarea needs one.
class ResizeObserverStub {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
}
globalThis.ResizeObserver ??= ResizeObserverStub;

// jsdom has no scrollIntoView; stepping through images brings each card
// into view with it. Specs spy on it.
Element.prototype.scrollIntoView ??= function scrollIntoView(): void {};

// jsdom has no IntersectionObserver; the image grid draws more cards with
// one. Specs that scroll the grid put in their own.
class IntersectionObserverStub {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
}
globalThis.IntersectionObserver ??=
    IntersectionObserverStub as unknown as typeof IntersectionObserver;

// jsdom has no matchMedia; OpenVue's Select checks the screen size with it.
window.matchMedia ??= (query: string) =>
    ({
        matches: false,
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
    }) as MediaQueryList;

// OpenSeadragon draws on a canvas, which jsdom lacks. Tests get a stand-in
// viewer that records what it was asked to do; its handlers can be called to
// play OpenSeadragon's events.
vi.mock("openseadragon", () => ({
    default: Object.assign(
        vi.fn(() => {
            let rotation = 0;
            const handlers: Record<string, (event?: unknown) => void> = {};
            return {
                handlers,
                open: vi.fn(),
                addTiledImage: vi.fn(),
                world: { removeItem: vi.fn() },
                destroy: vi.fn(),
                addHandler: vi.fn(
                    (name: string, handler: (event?: unknown) => void) => {
                        handlers[name] = handler;
                    },
                ),
                addOverlay: vi.fn(),
                clearOverlays: vi.fn(),
                viewport: {
                    zoomBy: vi.fn(),
                    applyConstraints: vi.fn(),
                    goHome: vi.fn(),
                    getRotation: () => rotation,
                    setRotation: vi.fn((degrees: number) => {
                        rotation = degrees;
                    }),
                    // Tests click in world coordinates: the pixel is the point.
                    pointFromPixel: vi.fn((pixel: unknown) => pixel),
                },
            };
        }),
        {
            // What the viewer's tile events carry for an image's own tiles.
            IIIFTileSource: class {},
            Rect: class {
                constructor(
                    public x: number,
                    public y: number,
                    public width: number,
                    public height: number,
                ) {}
            },
        },
    ),
}));

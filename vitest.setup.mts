import { vi } from 'vitest';

// routes.ts builds paths from Arches' URL globals, which tests don't load.
vi.mock('arches', () => ({
    default: {
        urls: {
            plugin: (slug: string) => `/plugins/${slug}`,
        },
    },
}));

function interpolate(text: string, values: Record<string, unknown> = {}): string {
    return text.replace(/%\{\s*(\w+)\s*\}/g, (_match, key: string) => String(values[key]));
}

vi.mock('vue3-gettext', () => ({
    useGettext: () => ({
        $gettext: (text: string) => text,
        $ngettext: (singular: string, plural: string, count: number) =>
            count === 1 ? singular : plural,
        interpolate,
        current: 'en',
    }),
}));

// jsdom has no ResizeObserver; OpenVue's auto-resizing Textarea needs one.
class ResizeObserverStub {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
}
globalThis.ResizeObserver ??= ResizeObserverStub;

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
vi.mock('openseadragon', () => ({
    default: vi.fn(() => {
        let rotation = 0;
        const handlers: Record<string, () => void> = {};
        return {
            handlers,
            open: vi.fn(),
            destroy: vi.fn(),
            addHandler: vi.fn((name: string, handler: () => void) => {
                handlers[name] = handler;
            }),
            viewport: {
                zoomBy: vi.fn(),
                applyConstraints: vi.fn(),
                goHome: vi.fn(),
                getRotation: () => rotation,
                setRotation: vi.fn((degrees: number) => {
                    rotation = degrees;
                }),
            },
        };
    }),
}));

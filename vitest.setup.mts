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

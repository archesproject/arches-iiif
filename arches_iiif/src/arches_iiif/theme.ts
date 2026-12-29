import { definePreset } from "@openvue/themes";

import { DEFAULT_THEME } from "@/arches_vue_components/themes";

import type { ArchesThemeConfiguration } from "@/arches_vue_components/themes";

// The palette from the design boards (docs/design): a navy primary color on
// slate surfaces, as arches-search uses. Built on core's preset, so anything
// not set here stays as core has it. See docs/decisions/0006-theme.md.
const NAVY = {
    50: "#f0f2f8",
    100: "#dfe4f0",
    200: "#bfc8e1",
    300: "#93a2cd",
    400: "#6278b6",
    500: "#3552a2",
    600: "#092c8d",
    700: "#072371",
    800: "#061c5a",
    900: "#041544",
    950: "#020c28",
};

const SLATE = {
    0: "#ffffff",
    50: "#f8fafc",
    100: "#f1f5f9",
    200: "#e2e8f0",
    300: "#cbd5e1",
    400: "#94a3b8",
    500: "#64748b",
    600: "#475569",
    700: "#334155",
    800: "#1e293b",
    900: "#0f172a",
    950: "#020617",
};

const IiifPreset = definePreset(DEFAULT_THEME.theme.preset, {
    semantic: {
        primary: NAVY,
        formField: {
            borderRadius: "0.2rem",
            paddingX: "1rem",
            paddingY: "0.6rem",
        },
        content: {
            borderRadius: "0.4rem",
        },
        colorScheme: {
            light: {
                surface: SLATE,
                primary: {
                    color: "{primary.600}",
                    contrastColor: "#ffffff",
                    hoverColor: "{primary.700}",
                    activeColor: "{primary.800}",
                },
                highlight: {
                    background: "{primary.50}",
                    focusBackground: "{primary.100}",
                    color: "{primary.600}",
                    focusColor: "{primary.700}",
                },
            },
            dark: {
                surface: SLATE,
                primary: {
                    color: "{primary.300}",
                    contrastColor: "{surface.900}",
                    hoverColor: "{primary.200}",
                    activeColor: "{primary.100}",
                },
                highlight: {
                    background:
                        "color-mix(in srgb, {primary.400}, transparent 84%)",
                    focusBackground:
                        "color-mix(in srgb, {primary.400}, transparent 76%)",
                    color: "rgba(255,255,255,.87)",
                    focusColor: "rgba(255,255,255,.87)",
                },
            },
        },
    },
    components: {
        button: {
            root: {
                borderRadius: "0.2rem",
                paddingX: "1.2rem",
                paddingY: "0.6rem",
                gap: "0.6rem",
            },
        },
        togglebutton: {
            root: {
                borderRadius: "0.2rem",
            },
        },
        datatable: {
            headerCell: {
                padding: "1rem 1.2rem",
            },
            bodyCell: {
                padding: "1rem 1.2rem",
            },
        },
        tabs: {
            tablist: {
                background: "transparent",
            },
            tab: {
                padding: "1rem 0.2rem",
                fontWeight: "400",
            },
        },
        tag: {
            root: {
                borderRadius: "10rem",
                fontSize: "1.2rem",
                padding: "0.3rem 0.8rem",
            },
        },
    },
});

export const IIIF_THEME = {
    theme: {
        ...DEFAULT_THEME.theme,
        preset: IiifPreset,
    },
} satisfies ArchesThemeConfiguration;

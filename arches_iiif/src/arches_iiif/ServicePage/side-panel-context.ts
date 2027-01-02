import type { InjectionKey, Ref } from "vue";

// What a side panel offers the content inside it: its hide button can move
// into the content's own heading, beside the title.
export interface SidePanelContext {
    hide: () => void;
    // Says what hiding the panel is for.
    hideTitle: Ref<string>;
    // How many headings inside show the hide button; while any do, the
    // panel doesn't show its own in the corner.
    headingCount: Ref<number>;
}

export const SIDE_PANEL_KEY: InjectionKey<SidePanelContext> = Symbol(
    "arches-iiif.side-panel",
);

import {
    inject,
    onUnmounted,
    provide,
    reactive,
    ref,
    shallowRef,
    watch,
} from "vue";

import type { InjectionKey, Ref, ShallowRef } from "vue";

import { noFilters } from "@/arches_iiif/ServicePage/image-filters.ts";

import type { MovedSection } from "@/arches_iiif/ServicePage/section-moves.ts";
import type { ImageFilters } from "@/arches_iiif/ServicePage/types.ts";
import type { Service } from "@/arches_iiif/types.ts";

// A tab's unsaved changes to the service, saved by the header's Save.
export interface ServiceEdits {
    // Whether there are changes Save can save.
    hasChanges: Readonly<Ref<boolean>>;
    isSaving: Readonly<Ref<boolean>>;
    // Resolves to whether the changes were saved.
    save: () => Promise<boolean>;
}

export interface ServiceContext {
    // The open service. Null while it loads or if it failed to load.
    service: Ref<Service | null>;
    // A service linked to a partner's manifest can't be changed here: the
    // tabs show it without their editing controls.
    isReadOnly: Readonly<Ref<boolean>>;
    // Loads the service again, after a tab changes its images or sections.
    reload: () => void;
    // Shows a service a tab has just saved, as the API returned it.
    applyService: (changed: Service) => void;
    // The filter set on the Images tab. The Viewer steps through the same
    // images, so it lives here rather than in either tab.
    filters: ImageFilters;
    // Sections whose images changed when images were moved on the Images
    // tab. The Sections tab points them out until they are reviewed.
    movedSections: Ref<MovedSection[]>;
    // Set by a tab with unsaved changes to the service (the Details tab)
    // while it is open.
    edits: ShallowRef<ServiceEdits | null>;
    // The language every editor on the page edits. It starts as the Arches
    // menu's, and the language tags change it.
    editingLanguage: Ref<string>;
    // Editors with unsaved changes. While there are any, the language tags
    // wait, so switching language loses nothing.
    unsavedEditors: Set<symbol>;
}

const SERVICE_KEY: InjectionKey<ServiceContext> = Symbol("arches-iiif.service");

// Called by the service page, which owns the service.
export function provideService(context: ServiceContext): void {
    provide(SERVICE_KEY, context);
}

// A tab mounted outside a service page (in a test) sees no service.
export function useService(): ServiceContext {
    return inject(
        SERVICE_KEY,
        () => ({
            service: ref(null),
            isReadOnly: ref(false),
            reload: () => {},
            applyService: () => {},
            filters: reactive(noFilters()),
            movedSections: ref([]),
            edits: shallowRef(null),
            editingLanguage: ref("en"),
            unsavedEditors: reactive(new Set<symbol>()),
        }),
        true,
    );
}

// Holds the language tags while the editor has unsaved changes, and lets go
// when it saves, discards or goes away.
export function useHoldsLanguage(hasChanges: Readonly<Ref<boolean>>): void {
    const { unsavedEditors } = useService();
    const editor = Symbol("editor");
    watch(
        hasChanges,
        (changed) => {
            if (changed) {
                unsavedEditors.add(editor);
            } else {
                unsavedEditors.delete(editor);
            }
        },
        { immediate: true },
    );
    onUnmounted(() => unsavedEditors.delete(editor));
}

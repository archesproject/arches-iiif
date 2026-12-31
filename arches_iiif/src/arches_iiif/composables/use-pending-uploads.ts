import { inject, provide, shallowRef } from "vue";

import type { InjectionKey } from "vue";

export interface PendingUploads {
    // Keeps files to upload once a page that can take them opens.
    hold: (files: File[]) => void;
    // Gives the files held, and forgets them.
    take: () => File[];
}

const PENDING_UPLOADS_KEY: InjectionKey<PendingUploads> = Symbol(
    "arches-iiif.pending-uploads",
);

function makePendingUploads(): PendingUploads {
    const held = shallowRef<File[]>([]);
    function hold(files: File[]): void {
        held.value = files;
    }
    function take(): File[] {
        const files = held.value;
        held.value = [];
        return files;
    }
    return { hold, take };
}

// Called by the app root, so files dropped on the New image service page
// reach the new service's Add images dialog.
export function providePendingUploads(): PendingUploads {
    const pendingUploads = makePendingUploads();
    provide(PENDING_UPLOADS_KEY, pendingUploads);
    return pendingUploads;
}

// Outside the app (a page mounted on its own in a test) each page gets its
// own, empty.
export function usePendingUploads(): PendingUploads {
    return inject(PENDING_UPLOADS_KEY, makePendingUploads, true);
}

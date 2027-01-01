// A service as the library shows it, in the user's language.
export interface ServiceRow {
    serviceId: string;
    title: string;
    summary: string;
    imageCount: number;
    coverUrl: string | null;
    updatedAt: string;
    // The live version; null for a draft.
    publishedVersion: number | null;
    publishedAt: string | null;
    // Whether edits wait to be published since the live version.
    hasUnpublishedChanges: boolean;
    // Made here, or from a partner's manifest: linked (read only) or copied.
    source: "hosted" | "linked" | "copy";
    // Its images that core annotations point at; it can't be deleted
    // while there are any.
    annotatedImageCount: number;
}

export type LibraryLayout = "gallery" | "list";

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
}

export type LibraryLayout = "gallery" | "list";

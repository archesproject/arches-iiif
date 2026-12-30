// A service as the library shows it, in the user's language.
export interface ServiceRow {
    serviceId: string;
    title: string;
    summary: string;
    imageCount: number;
    coverUrl: string | null;
    updatedAt: string;
}

export type LibraryLayout = "gallery" | "list";

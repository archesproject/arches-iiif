import { deleteServiceImage } from "@/arches_iiif/api.ts";

export interface RemovalResult {
    removedCount: number;
    // The server's reasons for the images it kept, such as an image that
    // starts a section. Each reason is listed once.
    reasons: string[];
    keptCount: number;
}

// Removes images one at a time, so one refusal doesn't stop the rest.
export async function removeImages(
    serviceId: string,
    imageIds: string[],
): Promise<RemovalResult> {
    let removedCount = 0;
    const reasons = new Set<string>();
    for (const imageId of imageIds) {
        try {
            await deleteServiceImage(serviceId, imageId);
            removedCount += 1;
        } catch (caught) {
            reasons.add(
                caught instanceof Error ? caught.message : String(caught),
            );
        }
    }
    return {
        removedCount,
        reasons: [...reasons],
        keptCount: imageIds.length - removedCount,
    };
}

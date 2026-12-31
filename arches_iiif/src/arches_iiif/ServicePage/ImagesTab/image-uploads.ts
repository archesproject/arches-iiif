import {
    ApiError,
    NO_RESPONSE,
    uploadServiceImage,
} from "@/arches_iiif/api.ts";
import { navDateFromText } from "@/arches_iiif/ServicePage/image-drafts.ts";

import type {
    AddImagesRequest,
    UploadRow,
} from "@/arches_iiif/ServicePage/ImagesTab/types.ts";
import type { ImageUpload, LanguageMap } from "@/arches_iiif/types.ts";

// The extensions the upload endpoint accepts (docs/uploads.md), for the
// file picker. The server checks each file's contents anyway.
export const ACCEPTED_FILES =
    ".jpg,.jpeg,.png,.tif,.tiff,.jp2,image/jpeg,image/png,image/tiff,image/jp2";

const EXTENSION = /\.[^.]+$/;
const FILES_TYPE = "Files";

export interface UploadOutcome {
    addedIds: string[];
    failedCount: number;
}

// The file's name without its extension, as a label.
export function labelFromFileName(
    fileName: string,
    language: string,
): LanguageMap {
    const stem = fileName.replace(EXTENSION, "").trim();
    return stem ? { [language]: [stem] } : {};
}

// The last part of an image's address, without an extension, as a label.
export function labelFromAddress(
    address: string,
    language: string,
): LanguageMap {
    const name = address.replace(/\/+$/, "").split("/").pop() as string;
    let decoded = name;
    try {
        decoded = decodeURIComponent(name);
    } catch {
        // A stray "%" in the address: use it as written.
    }
    return labelFromFileName(decoded, language);
}

// Whether a drag carries files from the computer (not an image card
// being reordered).
export function isFileDrag(event: DragEvent): boolean {
    return Array.from(event.dataTransfer?.types ?? []).includes(FILES_TYPE);
}

// The files a drop carries; none for any other drop.
export function droppedFiles(event: DragEvent): File[] {
    return Array.from(event.dataTransfer?.files ?? []);
}

// Turns the dialog's choices into what each upload starts with. Positions
// are 1-based; "after" counts the images already added in this batch so the
// files stay in the order they were chosen.
export function uploadFor(
    file: File,
    request: AddImagesRequest,
    addedSoFar: number,
    language: string,
): ImageUpload {
    const upload: ImageUpload = {};
    if (request.afterPosition !== null) {
        upload.position = request.afterPosition + 1 + addedSoFar;
    }
    if (request.labelsFromFileNames) {
        const label = labelFromFileName(file.name, language);
        if (Object.keys(label).length > 0) {
            upload.label = label;
        }
    }
    if (request.rights) {
        upload.rights = request.rights;
    }
    const navDate = navDateFromText(request.date);
    if (navDate) {
        upload.nav_date = navDate;
    }
    return upload;
}

function reasonFor(caught: unknown, noResponseReason: string): string {
    if (caught instanceof ApiError && caught.status === NO_RESPONSE) {
        return noResponseReason;
    }
    return caught instanceof Error ? caught.message : String(caught);
}

// Uploads the files one at a time, in order, telling the caller about each
// row's progress. A file that fails doesn't stop the rest.
export async function uploadFiles(
    serviceId: string,
    rows: UploadRow[],
    request: AddImagesRequest,
    language: string,
    onChange: (row: UploadRow) => void,
    // Shown for a file whose upload got no answer (connection lost).
    noResponseReason: string,
): Promise<UploadOutcome> {
    const addedIds: string[] = [];
    let failedCount = 0;
    for (const row of rows) {
        onChange({ ...row, state: "uploading", sent: 0 });
        try {
            const image = await uploadServiceImage(
                serviceId,
                row.file,
                uploadFor(row.file, request, addedIds.length, language),
                (sent) => onChange({ ...row, state: "uploading", sent }),
            );
            addedIds.push(image.id);
            onChange({ ...row, state: "added", sent: 1 });
        } catch (caught) {
            failedCount += 1;
            onChange({
                ...row,
                state: "failed",
                reason: reasonFor(caught, noResponseReason),
            });
        }
    }
    return { addedIds, failedCount };
}

const BYTES_PER_KILOBYTE = 1000;
const BYTES_PER_MEGABYTE = 1000 * 1000;

// A file size for people, such as "3.2 MB", "640 kB" or "13 byte".
export function fileSize(bytes: number, locale: string): string {
    const [unit, divisor] =
        bytes >= BYTES_PER_MEGABYTE
            ? ["megabyte", BYTES_PER_MEGABYTE]
            : bytes >= BYTES_PER_KILOBYTE
              ? ["kilobyte", BYTES_PER_KILOBYTE]
              : ["byte", 1];
    return new Intl.NumberFormat(locale, {
        style: "unit",
        unit,
        maximumFractionDigits: 1,
    }).format(bytes / divisor);
}

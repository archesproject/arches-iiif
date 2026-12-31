import { beforeEach, describe, expect, it, vi } from "vitest";

import {
    droppedFiles,
    fileSize,
    isFileDrag,
    labelFromAddress,
    labelFromFileName,
    uploadFiles,
    uploadFor,
} from "@/arches_iiif/ServicePage/ImagesTab/image-uploads.ts";
import {
    ApiError,
    NO_RESPONSE,
    uploadServiceImage,
} from "@/arches_iiif/api.ts";
import { makeImage } from "@/arches_iiif/test-utils.ts";

import type {
    AddImagesRequest,
    UploadRow,
} from "@/arches_iiif/ServicePage/ImagesTab/types.ts";

vi.mock("@/arches_iiif/api.ts", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/arches_iiif/api.ts")>()),
    uploadServiceImage: vi.fn(),
}));

const uploadMock = vi.mocked(uploadServiceImage);

const AT_THE_END: AddImagesRequest = {
    afterPosition: null,
    labelsFromFileNames: true,
    rights: "",
    date: "",
};

function fileNamed(name: string, size = 10): File {
    return new File(["x".repeat(size)], name, { type: "image/jpeg" });
}

function rowFor(key: number, name: string): UploadRow {
    return {
        key,
        file: fileNamed(name),
        state: "waiting",
        sent: 0,
        reason: "",
    };
}

function dragWith(types: string[], files: File[] = []): DragEvent {
    const event = new Event("drop") as DragEvent;
    Object.defineProperty(event, "dataTransfer", {
        value: { types, files },
    });
    return event;
}

beforeEach(() => {
    vi.resetAllMocks();
});

describe("labelFromAddress", () => {
    it("uses the address's last part, decoded, without its extension", () => {
        expect(
            labelFromAddress("https://images.example/iiif/3/p%2012.jpg/", "en"),
        ).toEqual({ en: ["p 12"] });
        expect(
            labelFromAddress("https://images.example/iiif/2/a", "fr"),
        ).toEqual({ fr: ["a"] });
    });

    it("keeps an address that isn't encoded as it is", () => {
        expect(
            labelFromAddress("https://images.example/50%.tif", "en"),
        ).toEqual({
            en: ["50%"],
        });
    });
});

describe("labelFromFileName", () => {
    it("drops the extension", () => {
        expect(labelFromFileName("ledger p.12.jpg", "en")).toEqual({
            en: ["ledger p.12"],
        });
    });

    it("gives no label for a name that is only an extension", () => {
        expect(labelFromFileName(".jpg", "en")).toEqual({});
    });
});

describe("uploadFor", () => {
    it("adds at the end with the file name as label", () => {
        expect(uploadFor(fileNamed("page-1.jpg"), AT_THE_END, 0, "en")).toEqual(
            { label: { en: ["page-1"] } },
        );
    });

    it("keeps a batch in order after the chosen image", () => {
        const request = { ...AT_THE_END, afterPosition: 4 };

        expect(uploadFor(fileNamed("a.jpg"), request, 0, "en").position).toBe(
            5,
        );
        expect(uploadFor(fileNamed("b.jpg"), request, 2, "en").position).toBe(
            7,
        );
    });

    it("leaves labels empty and sets rights and date when asked", () => {
        const upload = uploadFor(
            fileNamed("page-1.jpg"),
            {
                afterPosition: null,
                labelsFromFileNames: false,
                rights: "http://creativecommons.org/licenses/by/4.0/",
                date: "1921-03",
            },
            0,
            "en",
        );

        expect(upload).toEqual({
            rights: "http://creativecommons.org/licenses/by/4.0/",
            nav_date: "1921-03-01T00:00:00Z",
        });
    });

    it("gives no label for a file name without a stem", () => {
        expect(uploadFor(fileNamed(".png"), AT_THE_END, 0, "en")).toEqual({});
    });
});

describe("uploadFiles", () => {
    it("uploads one at a time and reports each row", async () => {
        uploadMock.mockImplementation(
            async (_service, file, _upload, onProgress) => {
                onProgress!(0.5);
                return makeImage(file.name === "a.jpg" ? 1 : 2);
            },
        );
        const changes: UploadRow[] = [];

        const outcome = await uploadFiles(
            "service-1",
            [rowFor(1, "a.jpg"), rowFor(2, "b.jpg")],
            { ...AT_THE_END, afterPosition: 3 },
            "en",
            (row) => changes.push(row),
            "No answer",
        );

        expect(outcome).toEqual({
            addedIds: ["image-1", "image-2"],
            failedCount: 0,
        });
        expect(uploadMock.mock.calls.map((call) => call[2]?.position)).toEqual([
            4, 5,
        ]);
        expect(
            changes.map((row) => `${row.key}:${row.state}:${row.sent}`),
        ).toEqual([
            "1:uploading:0",
            "1:uploading:0.5",
            "1:added:1",
            "2:uploading:0",
            "2:uploading:0.5",
            "2:added:1",
        ]);
    });

    it("carries on past a failure and gives each reason", async () => {
        uploadMock
            .mockRejectedValueOnce(new ApiError(400, "Not an image."))
            .mockRejectedValueOnce(new ApiError(NO_RESPONSE, "error"))
            .mockRejectedValueOnce("odd")
            .mockResolvedValueOnce(makeImage(4));
        const changes: UploadRow[] = [];

        const outcome = await uploadFiles(
            "service-1",
            [
                rowFor(1, "a.jpg"),
                rowFor(2, "b.jpg"),
                rowFor(3, "c.jpg"),
                rowFor(4, "d.jpg"),
            ],
            AT_THE_END,
            "en",
            (row) => changes.push(row),
            "No answer",
        );

        expect(outcome).toEqual({ addedIds: ["image-4"], failedCount: 3 });
        expect(
            changes
                .filter((row) => row.state === "failed")
                .map((row) => row.reason),
        ).toEqual(["Not an image.", "No answer", "odd"]);
    });
});

describe("fileSize", () => {
    it("gives bytes, kilobytes or megabytes", () => {
        expect(fileSize(13, "en")).toBe("13 byte");
        expect(fileSize(640_000, "en")).toBe("640 kB");
        expect(fileSize(3_240_000, "en")).toBe("3.2 MB");
    });
});

describe("dragged files", () => {
    it("tells a drag of files from a drag of cards", () => {
        expect(isFileDrag(dragWith(["Files"]))).toBe(true);
        expect(isFileDrag(dragWith(["text/plain"]))).toBe(false);
        expect(isFileDrag(new Event("dragover") as DragEvent)).toBe(false);
    });

    it("gives the dropped files, or none", () => {
        const file = fileNamed("a.jpg");

        expect(droppedFiles(dragWith(["Files"], [file]))).toEqual([file]);
        expect(droppedFiles(new Event("drop") as DragEvent)).toEqual([]);
    });
});

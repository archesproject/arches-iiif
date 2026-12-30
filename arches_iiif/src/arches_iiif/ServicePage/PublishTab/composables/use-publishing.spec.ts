import { flushPromises } from "@vue/test-utils";
import { effectScope, ref } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
    fetchChanges,
    fetchChecks,
    fetchVersions,
    publishService,
    restoreVersion,
} from "@/arches_iiif/api.ts";
import { usePublishing } from "@/arches_iiif/ServicePage/PublishTab/composables/use-publishing.ts";

import type { EffectScope } from "vue";

import type { PublishedVersion } from "@/arches_iiif/types.ts";

vi.mock("@/arches_iiif/api.ts", () => ({
    fetchChanges: vi.fn(),
    fetchChecks: vi.fn(),
    fetchVersions: vi.fn(),
    publishService: vi.fn(),
    restoreVersion: vi.fn(),
}));

function makeVersion(number: number): PublishedVersion {
    return {
        id: `version-${number}`,
        number,
        note: "",
        restored_from: null,
        published_by: null,
        published_at: "2026-12-30T09:30:00",
    };
}

// A request that resolves or rejects when the test says.
function pending<Result>() {
    let resolve!: (value: Result) => void;
    let reject!: (reason: unknown) => void;
    const promise = new Promise<Result>((onResolve, onReject) => {
        resolve = onResolve;
        reject = onReject;
    });
    return { promise, resolve, reject };
}

let scope: EffectScope;

beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchChecks).mockResolvedValue([]);
    vi.mocked(fetchChanges).mockResolvedValue({
        live_version: null,
        changes: null,
    });
    scope = effectScope();
});

afterEach(() => {
    scope.stop();
});

describe("usePublishing", () => {
    it("ignores versions that arrive for a service no longer shown", async () => {
        const first = pending<PublishedVersion[]>();
        const second = pending<PublishedVersion[]>();
        vi.mocked(fetchVersions)
            .mockReturnValueOnce(first.promise)
            .mockReturnValueOnce(second.promise);
        const serviceId = ref("service-1");
        const publishing = scope.run(() => usePublishing(serviceId))!;

        serviceId.value = "service-2";
        await flushPromises();
        first.resolve([makeVersion(9)]);
        await flushPromises();

        expect(publishing.versions.value).toEqual([]);
        expect(publishing.isLoading.value).toBe(true);

        second.resolve([makeVersion(2)]);
        await flushPromises();

        expect(publishing.versions.value).toEqual([makeVersion(2)]);
        expect(publishing.isLoading.value).toBe(false);
    });

    it("ignores a failure for a service no longer shown", async () => {
        const first = pending<PublishedVersion[]>();
        vi.mocked(fetchVersions)
            .mockReturnValueOnce(first.promise)
            .mockResolvedValueOnce([]);
        const serviceId = ref("service-1");
        const publishing = scope.run(() => usePublishing(serviceId))!;

        serviceId.value = "service-2";
        await flushPromises();
        first.reject(new Error("Gone"));
        await flushPromises();

        expect(publishing.error.value).toBeNull();
    });

    it("puts a new version first", async () => {
        vi.mocked(fetchVersions).mockResolvedValue([makeVersion(1)]);
        vi.mocked(publishService).mockResolvedValue(makeVersion(2));
        const publishing = scope.run(() => usePublishing(ref("service-1")))!;
        await flushPromises();

        const version = await publishing.publish();

        expect(version).toEqual(makeVersion(2));
        expect(publishing.versions.value.map((v) => v.number)).toEqual([2, 1]);
        expect(publishing.isPublishing.value).toBe(false);
    });
});

describe("usePublishing after publishing", () => {
    it("loads the changes again", async () => {
        vi.mocked(fetchVersions).mockResolvedValue([]);
        vi.mocked(publishService).mockResolvedValue(makeVersion(1));
        const publishing = scope.run(() => usePublishing(ref("service-1")))!;
        await flushPromises();
        vi.mocked(fetchChanges).mockResolvedValue({
            live_version: 1,
            changes: [],
        });

        await publishing.publish();
        await flushPromises();

        expect(publishing.changes.value).toEqual({
            live_version: 1,
            changes: [],
        });
        expect(publishing.isLoadingChanges.value).toBe(false);
    });
});

describe("usePublishing restore", () => {
    it("puts the restored version first and loads the changes again", async () => {
        vi.mocked(fetchVersions).mockResolvedValue([
            makeVersion(2),
            makeVersion(1),
        ]);
        vi.mocked(restoreVersion).mockResolvedValue(makeVersion(3));
        const publishing = scope.run(() => usePublishing(ref("service-1")))!;
        await flushPromises();
        vi.mocked(fetchChanges).mockClear();

        const version = await publishing.restore(1);
        await flushPromises();

        expect(vi.mocked(restoreVersion)).toHaveBeenCalledWith("service-1", 1);
        expect(version?.number).toBe(3);
        expect(publishing.versions.value.map((v) => v.number)).toEqual([
            3, 2, 1,
        ]);
        expect(vi.mocked(fetchChanges)).toHaveBeenCalledWith("service-1");
    });

    it("says why restoring failed", async () => {
        vi.mocked(restoreVersion).mockRejectedValue(new Error("Offline"));
        const publishing = scope.run(() => usePublishing(ref("service-1")))!;
        await flushPromises();

        const version = await publishing.restore(1);

        expect(version).toBeNull();
        expect(publishing.error.value).toBe("Offline");
        expect(publishing.isPublishing.value).toBe(false);
    });
});

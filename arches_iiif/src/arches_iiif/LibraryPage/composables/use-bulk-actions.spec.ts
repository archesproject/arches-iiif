import { nextTick, ref } from "vue";
import { flushPromises } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { checkBulkSelection, runBulkAction } from "@/arches_iiif/api.ts";
import {
    useBulkRun,
    useBulkSummary,
} from "@/arches_iiif/LibraryPage/composables/use-bulk-actions.ts";

import type {
    BulkBatchResult,
    BulkSelection,
    BulkSummary,
} from "@/arches_iiif/types.ts";

vi.mock("@/arches_iiif/api.ts", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/arches_iiif/api.ts")>()),
    checkBulkSelection: vi.fn(),
    runBulkAction: vi.fn(),
}));

const checkMock = vi.mocked(checkBulkSelection);
const runMock = vi.mocked(runBulkAction);

function summaryOf(count: number): BulkSummary {
    return {
        count,
        publish: { ids: [], skipped: {} },
        delete: {
            ids: [],
            drafts: count,
            published: 0,
            linked: 0,
            skipped: { annotated: 0 },
        },
    };
}

function ids(count: number): string[] {
    return Array.from({ length: count }, (_, index) => `s${index}`);
}

// Each batch done, but for the ids given, which fail.
function doneBut(...failing: string[]) {
    return async (
        _action: string,
        batch: string[],
    ): Promise<BulkBatchResult> => ({
        done: batch.filter((serviceId) => !failing.includes(serviceId)),
        failed: batch
            .filter((serviceId) => failing.includes(serviceId))
            .map((serviceId) => ({
                id: serviceId,
                label: { en: ["Ledger"] },
                reason: "No images.",
            })),
    });
}

beforeEach(() => {
    checkMock.mockReset();
    runMock.mockReset();
});

afterEach(() => {
    vi.useRealTimers();
});

describe("useBulkSummary", () => {
    it("asks once the selection stops changing", async () => {
        vi.useFakeTimers();
        checkMock.mockResolvedValue(summaryOf(2));
        const selection = ref<BulkSelection | null>(null);
        const state = useBulkSummary(selection);

        selection.value = { ids: ["a"] };
        await nextTick();
        selection.value = { ids: ["a", "b"] };
        await nextTick();
        expect(state.isChecking.value).toBe(true);
        vi.advanceTimersByTime(250);
        await flushPromises();

        expect(checkMock).toHaveBeenCalledTimes(1);
        expect(checkMock).toHaveBeenCalledWith({ ids: ["a", "b"] });
        expect(state.summary.value?.count).toBe(2);
        expect(state.isChecking.value).toBe(false);
    });

    it("forgets the summary when nothing is selected", async () => {
        vi.useFakeTimers();
        checkMock.mockResolvedValue(summaryOf(1));
        const selection = ref<BulkSelection | null>({ ids: ["a"] });
        const state = useBulkSummary(selection);
        selection.value = { ids: ["b"] };
        await nextTick();
        vi.advanceTimersByTime(250);
        await flushPromises();

        selection.value = null;
        await nextTick();

        expect(state.summary.value).toBeNull();
        expect(state.isChecking.value).toBe(false);
    });

    it("keeps only the newest answer", async () => {
        vi.useFakeTimers();
        let answerFirst: (summary: BulkSummary) => void = () => {};
        checkMock
            .mockImplementationOnce(
                () => new Promise((resolve) => (answerFirst = resolve)),
            )
            .mockResolvedValueOnce(summaryOf(2));
        const selection = ref<BulkSelection | null>(null);
        const state = useBulkSummary(selection);

        selection.value = { ids: ["a"] };
        await nextTick();
        vi.advanceTimersByTime(250);
        selection.value = { ids: ["a", "b"] };
        await nextTick();
        vi.advanceTimersByTime(250);
        await flushPromises();
        answerFirst(summaryOf(1));
        await flushPromises();

        expect(state.summary.value?.count).toBe(2);
    });

    it("says why the selection couldn't be checked", async () => {
        vi.useFakeTimers();
        checkMock.mockRejectedValueOnce(new Error("offline"));
        checkMock.mockRejectedValueOnce("plain");
        const selection = ref<BulkSelection | null>(null);
        const state = useBulkSummary(selection);

        selection.value = { ids: ["a"] };
        await nextTick();
        vi.advanceTimersByTime(250);
        await flushPromises();
        expect(state.error.value).toBe("offline");
        expect(state.isChecking.value).toBe(false);

        selection.value = { ids: ["b"] };
        await nextTick();
        vi.advanceTimersByTime(250);
        await flushPromises();
        expect(state.error.value).toBe("plain");
    });

    it("drops an old failure once the selection has changed", async () => {
        vi.useFakeTimers();
        let failFirst: (error: Error) => void = () => {};
        checkMock
            .mockImplementationOnce(
                () => new Promise((_, reject) => (failFirst = reject)),
            )
            .mockResolvedValueOnce(summaryOf(2));
        const selection = ref<BulkSelection | null>(null);
        const state = useBulkSummary(selection);

        selection.value = { ids: ["a"] };
        await nextTick();
        vi.advanceTimersByTime(250);
        selection.value = { ids: ["a", "b"] };
        await nextTick();
        vi.advanceTimersByTime(250);
        await flushPromises();
        failFirst(new Error("late"));
        await flushPromises();

        expect(state.error.value).toBeNull();
        expect(state.summary.value?.count).toBe(2);
    });
});

describe("useBulkRun", () => {
    it("acts on the services a batch at a time", async () => {
        runMock.mockImplementation(doneBut());
        const finished = vi.fn();
        const run = useBulkRun(finished);

        const running = run.start("publish", ids(30));
        expect(run.progress.value).toMatchObject({ total: 30, done: 0 });
        expect(run.stateOf("s0")).toBe("busy");
        expect(run.stateOf("s29")).toBe("queued");
        expect(run.stateOf("other")).toBeNull();
        await running;

        expect(runMock.mock.calls.map((call) => call[1].length)).toEqual([
            25, 5,
        ]);
        expect(run.progress.value).toBeNull();
        expect(run.stateOf("s0")).toBeNull();
        expect(run.outcome.value).toEqual({
            action: "publish",
            total: 30,
            done: 30,
            failed: [],
            remaining: [],
            error: null,
        });
        expect(finished).toHaveBeenCalledWith(run.outcome.value);
    });

    it("marks each batch done as it finishes", async () => {
        let finishFirst: (result: BulkBatchResult) => void = () => {};
        runMock
            .mockImplementationOnce(
                () => new Promise((resolve) => (finishFirst = resolve)),
            )
            .mockImplementation(doneBut());
        const run = useBulkRun(vi.fn());

        const running = run.start("delete", ids(30));
        finishFirst({ done: ids(25), failed: [] });
        await flushPromises();
        await running;

        expect(run.outcome.value?.done).toBe(30);
    });

    it("reports the services that failed", async () => {
        runMock.mockImplementation(doneBut("s1"));
        const run = useBulkRun(vi.fn());

        await run.start("publish", ids(3));

        expect(run.outcome.value?.done).toBe(2);
        expect(run.outcome.value?.failed.map((failure) => failure.id)).toEqual([
            "s1",
        ]);
    });

    it("stops after the batch under way", async () => {
        let finishFirst: (result: BulkBatchResult) => void = () => {};
        runMock.mockImplementationOnce(
            () => new Promise((resolve) => (finishFirst = resolve)),
        );
        const run = useBulkRun(vi.fn());

        const running = run.start("delete", ids(60));
        run.stop();
        expect(run.progress.value?.isStopping).toBe(true);
        finishFirst({ done: ids(25), failed: [] });
        await running;

        expect(runMock).toHaveBeenCalledTimes(1);
        expect(run.outcome.value?.done).toBe(25);
        expect(run.outcome.value?.remaining).toEqual(ids(60).slice(25));
    });

    it("stops at a request that fails, keeping what's left", async () => {
        runMock
            .mockImplementationOnce(doneBut())
            .mockRejectedValueOnce(new Error("Server error"));
        const run = useBulkRun(vi.fn());

        await run.start("publish", ids(30));

        expect(run.outcome.value?.error).toBe("Server error");
        expect(run.outcome.value?.remaining).toEqual(ids(30).slice(25));
    });

    it("says what stopped it when the failure isn't an error", async () => {
        runMock.mockRejectedValueOnce("offline");
        const run = useBulkRun(vi.fn());

        await run.start("publish", ids(2));

        expect(run.outcome.value?.error).toBe("offline");
    });

    it("forgets the outcome when dismissed, and ignores stop between runs", () => {
        const run = useBulkRun(vi.fn());
        run.outcome.value = {
            action: "delete",
            total: 1,
            done: 0,
            failed: [],
            remaining: ["s0"],
            error: null,
        };

        run.stop();
        run.dismiss();

        expect(run.outcome.value).toBeNull();
        expect(run.progress.value).toBeNull();
    });
});

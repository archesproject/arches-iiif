import { ref, watch } from "vue";

import {
    BULK_BATCH_SIZE,
    checkBulkSelection,
    runBulkAction,
} from "@/arches_iiif/api.ts";

import type { Ref } from "vue";
import type {
    BulkAction,
    BulkFailure,
    BulkSelection,
    BulkSummary,
} from "@/arches_iiif/types.ts";

const CHECK_DELAY_MS = 250;

// A service's part in a run, as its card shows it.
export type BulkItemState = "done" | "busy" | "queued";

export interface BulkProgress {
    action: BulkAction;
    total: number;
    done: number;
    isStopping: boolean;
}

// How a run ended. remaining: the services it didn't reach, because it
// was stopped or a request failed (error).
export interface BulkOutcome {
    action: BulkAction;
    total: number;
    done: number;
    failed: BulkFailure[];
    remaining: string[];
    error: string | null;
}

export interface BulkSummaryState {
    summary: Ref<BulkSummary | null>;
    isChecking: Ref<boolean>;
    error: Ref<string | null>;
}

// What each action would do to the selection, asked again shortly after it
// stops changing. A slower, older answer never replaces a newer one.
export function useBulkSummary(
    selection: Ref<BulkSelection | null>,
): BulkSummaryState {
    const summary = ref<BulkSummary | null>(null);
    const isChecking = ref(false);
    const error = ref<string | null>(null);
    let latestRequest = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function check(asked: BulkSelection, request: number): Promise<void> {
        try {
            const answer = await checkBulkSelection(asked);
            if (request === latestRequest) {
                summary.value = answer;
            }
        } catch (caught) {
            if (request === latestRequest) {
                error.value =
                    caught instanceof Error ? caught.message : String(caught);
            }
        } finally {
            if (request === latestRequest) {
                isChecking.value = false;
            }
        }
    }

    watch(selection, (asked) => {
        clearTimeout(timer);
        const request = ++latestRequest;
        summary.value = null;
        error.value = null;
        isChecking.value = asked !== null;
        if (asked !== null) {
            timer = setTimeout(
                () => void check(asked, request),
                CHECK_DELAY_MS,
            );
        }
    });

    return { summary, isChecking, error };
}

export interface BulkRun {
    progress: Ref<BulkProgress | null>;
    outcome: Ref<BulkOutcome | null>;
    stateOf: (serviceId: string) => BulkItemState | null;
    start: (action: BulkAction, ids: string[]) => Promise<void>;
    stop: () => void;
    dismiss: () => void;
}

// Publishes or deletes services a batch at a time, so the page can show
// progress and stop between batches. finished runs once a run ends.
export function useBulkRun(finished: (outcome: BulkOutcome) => void): BulkRun {
    const progress = ref<BulkProgress | null>(null);
    const outcome = ref<BulkOutcome | null>(null);
    const states = ref(new Map<string, BulkItemState>());

    function stateOf(serviceId: string): BulkItemState | null {
        return states.value.get(serviceId) ?? null;
    }

    function mark(ids: string[], state: BulkItemState): void {
        const next = new Map(states.value);
        for (const serviceId of ids) {
            next.set(serviceId, state);
        }
        states.value = next;
    }

    async function start(action: BulkAction, ids: string[]): Promise<void> {
        outcome.value = null;
        states.value = new Map(ids.map((serviceId) => [serviceId, "queued"]));
        progress.value = {
            action,
            total: ids.length,
            done: 0,
            isStopping: false,
        };
        // The reactive copy, so the bar follows each batch.
        const running = progress.value;
        const failed: BulkFailure[] = [];
        let attempted = 0;
        let error: string | null = null;
        for (let first = 0; first < ids.length; first += BULK_BATCH_SIZE) {
            if (running.isStopping) {
                break;
            }
            const batch = ids.slice(first, first + BULK_BATCH_SIZE);
            mark(batch, "busy");
            try {
                const result = await runBulkAction(action, batch);
                mark(result.done, "done");
                failed.push(...result.failed);
                running.done += result.done.length;
                attempted += batch.length;
            } catch (caught) {
                error =
                    caught instanceof Error ? caught.message : String(caught);
                break;
            }
        }
        states.value = new Map();
        const ended: BulkOutcome = {
            action,
            total: ids.length,
            done: running.done,
            failed,
            remaining: ids.slice(attempted),
            error,
        };
        progress.value = null;
        outcome.value = ended;
        finished(ended);
    }

    // Stops after the batch under way.
    function stop(): void {
        if (progress.value) {
            progress.value.isStopping = true;
        }
    }

    function dismiss(): void {
        outcome.value = null;
    }

    return { progress, outcome, stateOf, start, stop, dismiss };
}

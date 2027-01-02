import { routeNames } from "@/arches_iiif/route-names.ts";

import type {
    LocationQuery,
    LocationQueryRaw,
    RouteLocationRaw,
} from "vue-router";
import type { LibraryLayout } from "@/arches_iiif/LibraryPage/types.ts";
import type {
    ServiceOrder,
    ServiceSource,
    ServiceStatus,
} from "@/arches_iiif/types.ts";

// How recently the library's services were edited: since the start of
// today, or within the past 7 days, 30 days or 12 months.
export type EditedWithin = "day" | "week" | "month" | "year";

// What the library shows, as its address keeps it.
export interface LibraryState {
    search: string;
    source: ServiceSource | null;
    status: ServiceStatus | null;
    // An image server's id.
    server: string | null;
    edited: EditedWithin | null;
    order: ServiceOrder;
    // From 0; the address counts from 1.
    page: number;
    // null: the layout last chosen on this browser.
    layout: LibraryLayout | null;
}

export const DEFAULT_ORDER: ServiceOrder = "edited";

const SOURCES: ServiceSource[] = ["hosted", "remote"];
const STATUSES: ServiceStatus[] = ["draft", "waiting", "current", "linked"];
const EDITED: EditedWithin[] = ["day", "week", "month", "year"];
const ORDERS: ServiceOrder[] = [
    "edited",
    "title",
    "title-desc",
    "newest",
    "oldest",
    "images",
];
const LAYOUTS: LibraryLayout[] = ["gallery", "list"];
const DAY_MS = 24 * 60 * 60 * 1000;
const EDITED_DAYS: Record<"week" | "month", number> = { week: 7, month: 30 };
const REMEMBERED_KEY = "arches-iiif.library-query";

// One value of the address's query; the first when it repeats.
function single(value: LocationQuery[string] | undefined): string {
    const first = Array.isArray(value) ? value[0] : value;
    return first ?? "";
}

function oneOf<Value extends string>(
    value: string,
    allowed: Value[],
): Value | null {
    return allowed.includes(value as Value) ? (value as Value) : null;
}

// The library's state from its address. Anything unknown is left out.
export function libraryStateOf(query: LocationQuery): LibraryState {
    const page = Number.parseInt(single(query.page), 10);
    return {
        search: single(query.search),
        source: oneOf(single(query.source), SOURCES),
        status: oneOf(single(query.status), STATUSES),
        server: single(query.server) || null,
        edited: oneOf(single(query.edited), EDITED),
        order: oneOf(single(query.order), ORDERS) ?? DEFAULT_ORDER,
        page: Number.isNaN(page) || page < 1 ? 0 : page - 1,
        layout: oneOf(single(query.view), LAYOUTS),
    };
}

// The address's query for a state, leaving out what is as it starts.
export function libraryQueryOf(state: LibraryState): LocationQueryRaw {
    const query: LocationQueryRaw = {};
    if (state.search.trim() !== "") {
        query.search = state.search.trim();
    }
    const values: [string, string | null][] = [
        ["source", state.source],
        ["status", state.status],
        ["server", state.server],
        ["edited", state.edited],
        ["order", state.order === DEFAULT_ORDER ? null : state.order],
        ["page", state.page > 0 ? String(state.page + 1) : null],
        ["view", state.layout === "list" ? "list" : null],
    ];
    for (const [key, value] of values) {
        if (value !== null) {
            query[key] = value;
        }
    }
    return query;
}

// The start of the period, as the API takes it.
export function editedSince(edited: EditedWithin, now: Date): string {
    const since = new Date(now);
    if (edited === "day") {
        since.setHours(0, 0, 0, 0);
    } else if (edited === "year") {
        since.setFullYear(since.getFullYear() - 1);
    } else {
        since.setTime(now.getTime() - EDITED_DAYS[edited] * DAY_MS);
    }
    return since.toISOString();
}

// Kept for links back to the library, so they return to what it showed.
export function rememberLibraryQuery(query: LocationQueryRaw): void {
    sessionStorage.setItem(REMEMBERED_KEY, JSON.stringify(query));
}

// The library as it was last shown in this tab.
export function libraryLocation(): RouteLocationRaw {
    let query: LocationQueryRaw = {};
    try {
        query = JSON.parse(sessionStorage.getItem(REMEMBERED_KEY) ?? "{}");
    } catch {
        // Something else wrote it: start afresh.
    }
    return { name: routeNames.library, query };
}

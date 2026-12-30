import { useGettext } from "vue3-gettext";

import { formatShortDate, formatTime } from "@/arches_iiif/utils/dates.ts";

import type { SourceServer } from "@/arches_iiif/types.ts";

export interface SourceWording {
    // Who hosts a partner's service: its image server's owner, or else the
    // server's name. Null if its images are on no known server.
    hostOf: (servers: SourceServer[]) => SourceServer | null;
    hostName: (server: SourceServer) => string;
    // "Today at 11:49", "Dec 19 at 09:02".
    when: (isoDate: string) => string;
    checkedText: (checkedAt: string | null, updatedAt: string | null) => string;
}

// Words about where a partner's service comes from, shared by the note on
// each tab and the Source tab.
export function useSourceWording(): SourceWording {
    const { $gettext, interpolate, current } = useGettext();

    function hostOf(servers: SourceServer[]): SourceServer | null {
        return (
            servers.find((server) => server.kind === "partner") ??
            servers[0] ??
            null
        );
    }

    function hostName(server: SourceServer): string {
        return server.owner || server.name;
    }

    function when(isoDate: string): string {
        return interpolate($gettext("%{day} at %{time}"), {
            day: formatShortDate(isoDate, current, {
                today: $gettext("Today"),
                yesterday: $gettext("Yesterday"),
            }),
            time: formatTime(isoDate, current),
        });
    }

    function checkedText(
        checkedAt: string | null,
        updatedAt: string | null,
    ): string {
        if (!checkedAt) {
            return $gettext("Not checked yet.");
        }
        const checked = when(checkedAt);
        const changed = updatedAt ? when(updatedAt) : checked;
        // Read in when it was checked: saying when it changed adds nothing.
        if (changed === checked) {
            return interpolate($gettext("Last checked %{checked}."), {
                checked,
            });
        }
        return interpolate(
            $gettext("Last checked %{checked}. Last changed %{changed}."),
            { checked, changed },
        );
    }

    return { hostOf, hostName, when, checkedText };
}

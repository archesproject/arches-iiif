import { useGettext } from "vue3-gettext";

import type { BulkSummary, PublishSkipReason } from "@/arches_iiif/types.ts";

export interface BulkWords {
    // Why publishing leaves services out, one phrase a reason, joined as
    // the language lists things ("a, b and c").
    publishSkipReasons: (summary: BulkSummary) => string;
}

export function useBulkWords(): BulkWords {
    const { $ngettext, interpolate, current } = useGettext();

    const skipWords: Record<PublishSkipReason, (count: number) => string> = {
        up_to_date: (count) =>
            $ngettext(
                "%{count} is already up to date",
                "%{count} are already up to date",
                count,
            ),
        no_images: (count) =>
            $ngettext(
                "%{count} has no images",
                "%{count} have no images",
                count,
            ),
        no_title: (count) =>
            $ngettext("%{count} has no title", "%{count} have no title", count),
        linked: (count) =>
            $ngettext(
                "%{count} follows a partner’s manifest",
                "%{count} follow a partner’s manifest",
                count,
            ),
    };

    function publishSkipReasons(summary: BulkSummary): string {
        const reasons = (
            Object.entries(summary.publish.skipped) as [
                PublishSkipReason,
                number,
            ][]
        ).map(([reason, count]) =>
            interpolate(skipWords[reason](count), { count }),
        );
        return new Intl.ListFormat(current, {
            style: "long",
            type: "conjunction",
        }).format(reasons);
    }

    return { publishSkipReasons };
}

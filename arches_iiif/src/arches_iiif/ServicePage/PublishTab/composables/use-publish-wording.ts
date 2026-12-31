import { useGettext } from "vue3-gettext";

import { OUTSIDE_SECTIONS_QUERY } from "@/arches_iiif/route-names.ts";
import { formatShortDate, formatTime } from "@/arches_iiif/utils/dates.ts";

import type { ImageFilters } from "@/arches_iiif/ServicePage/types.ts";
import type {
    PublishChange,
    PublishCheck,
    PublishedVersion,
} from "@/arches_iiif/types.ts";

// Where a check's fix button goes: a tab, and for the Images tab the images
// to show.
export interface CheckFix {
    label: string;
    tab: "images" | "sections" | "details";
    filters?: Partial<ImageFilters>;
    query?: Record<string, string>;
}

export interface PublishWording {
    checkText: (check: PublishCheck) => string;
    checkFix: (check: PublishCheck) => CheckFix | null;
    changeText: (change: PublishChange) => string;
    // "Version 3"
    versionTitle: (version: PublishedVersion) => string;
    // When it was published, and who by.
    versionDetail: (version: PublishedVersion) => string;
    // "Restores version 1", or "" if it wasn't a restore.
    versionOrigin: (version: PublishedVersion) => string;
}

// Words the checks and changes the API sends as codes (arches_iiif/checks.py).
export function usePublishWording(): PublishWording {
    const { $gettext, $ngettext, interpolate, current } = useGettext();

    function counted(singular: string, plural: string, count: number): string {
        return interpolate($ngettext(singular, plural, count), { count });
    }

    function checkText(check: PublishCheck): string {
        const count = check.count ?? 0;
        switch (check.code) {
            case "no_images":
                return $gettext(
                    "There are no images. A manifest needs at least one.",
                );
            case "no_label":
                return $gettext("The service has no title.");
            case "images_respond":
                return counted(
                    "The image responds from its image server",
                    "All %{count} images respond from their image servers",
                    count,
                );
            case "images_not_responding":
                return interpolate(
                    $ngettext(
                        "%{count} of %{total} images doesn't respond from its image server. Viewers won't be able to show it.",
                        "%{count} of %{total} images don't respond from their image server. Viewers won't be able to show them.",
                        count,
                    ),
                    { count, total: check.total ?? count },
                );
            case "images_labelled":
                return $gettext("Every image has a label");
            case "images_without_label":
                return counted(
                    "%{count} image has no label. Viewers will show its number.",
                    "%{count} images have no label. Viewers will show their numbers.",
                    count,
                );
            case "images_with_rights":
                return $gettext("Every image has rights");
            case "images_without_rights":
                return check.service_has_rights
                    ? counted(
                          "%{count} image has no rights statement. It will use the service's rights.",
                          "%{count} images have no rights statement. They will use the service's rights.",
                          count,
                      )
                    : counted(
                          "%{count} image has no rights statement, and neither has the service.",
                          "%{count} images have no rights statement, and neither has the service.",
                          count,
                      );
            case "images_without_summary":
                return counted(
                    "%{count} image has no summary",
                    "%{count} images have no summary",
                    count,
                );
            case "images_not_in_section":
                return counted(
                    "%{count} image isn't in any section, so it won't appear in the table of contents",
                    "%{count} images aren't in any section, so they won't appear in the table of contents",
                    count,
                );
            case "no_sections":
                return $gettext(
                    "No sections. Large services are easier to browse with a table of contents.",
                );
            default:
                return check.code;
        }
    }

    function missingFix(key: string): CheckFix {
        return {
            label: $gettext("Fix on Images tab"),
            tab: "images",
            filters: { missingKey: key },
        };
    }

    function checkFix(check: PublishCheck): CheckFix | null {
        switch (check.code) {
            case "no_images":
                return { label: $gettext("Add images"), tab: "images" };
            case "no_label":
                return { label: $gettext("Add a title"), tab: "details" };
            case "images_not_responding":
                return {
                    label: $gettext("Show them"),
                    tab: "images",
                    filters: {
                        onlyIds: new Set(check.image_ids ?? []),
                        onlyReason: "not-responding",
                    },
                };
            case "images_without_label":
                return missingFix("label");
            case "images_without_rights":
                return missingFix("rights");
            case "images_without_summary":
                return missingFix("summary");
            case "images_not_in_section":
                return {
                    label: $gettext("Show them"),
                    tab: "sections",
                    query: { [OUTSIDE_SECTIONS_QUERY]: "1" },
                };
            case "no_sections":
                return { label: $gettext("Add sections"), tab: "sections" };
            default:
                return null;
        }
    }

    // The service's manifest properties, as the Details tab names them.
    function propertyName(property: string): string {
        const names: Record<string, string> = {
            label: $gettext("title"),
            summary: $gettext("summary"),
            metadata: $gettext("other fields"),
            requiredStatement: $gettext("required statement"),
            rights: $gettext("rights"),
            navDate: $gettext("date"),
            behavior: $gettext("how viewers show it"),
            viewingDirection: $gettext("reading direction"),
            provider: $gettext("provider"),
            thumbnail: $gettext("cover image"),
            start: $gettext("the image it opens at"),
        };
        return names[property] ?? property;
    }

    function changeText(change: PublishChange): string {
        const count = change.count ?? 0;
        switch (change.code) {
            case "service_changed":
                return interpolate($gettext("Service changed: %{names}"), {
                    names: (change.properties ?? [])
                        .map(propertyName)
                        .join(", "),
                });
            case "images_added":
                return counted(
                    "%{count} image added",
                    "%{count} images added",
                    count,
                );
            case "images_removed":
                return counted(
                    "%{count} image removed",
                    "%{count} images removed",
                    count,
                );
            case "images_changed":
                return counted(
                    "%{count} image changed",
                    "%{count} images changed",
                    count,
                );
            case "images_reordered":
                return $gettext("Images reordered");
            case "sections_added":
                return counted(
                    "%{count} section added",
                    "%{count} sections added",
                    count,
                );
            case "sections_removed":
                return counted(
                    "%{count} section removed",
                    "%{count} sections removed",
                    count,
                );
            case "sections_changed":
                return counted(
                    "%{count} section changed",
                    "%{count} sections changed",
                    count,
                );
            default:
                return change.code;
        }
    }

    function versionTitle(version: PublishedVersion): string {
        return interpolate($gettext("Version %{number}"), {
            number: version.number,
        });
    }

    function versionDetail(version: PublishedVersion): string {
        const when = interpolate($gettext("%{date}, %{time}"), {
            date: formatShortDate(version.published_at, current, {
                today: $gettext("Today"),
                yesterday: $gettext("Yesterday"),
            }),
            time: formatTime(version.published_at, current),
        });
        return version.published_by
            ? interpolate($gettext("%{when} · %{name}"), {
                  when,
                  name: version.published_by,
              })
            : when;
    }

    function versionOrigin(version: PublishedVersion): string {
        return version.restored_from === null
            ? ""
            : interpolate($gettext("Restores version %{number}"), {
                  number: version.restored_from,
              });
    }

    return {
        checkText,
        checkFix,
        changeText,
        versionTitle,
        versionDetail,
        versionOrigin,
    };
}

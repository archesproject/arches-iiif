import { useGettext } from "vue3-gettext";

import { useRightsOptions } from "@/arches_iiif/composables/use-rights-options.ts";
import { textIn } from "@/arches_iiif/utils/language-map.ts";

import type { CheckItem } from "@/arches_iiif/components/CheckList.vue";
import type {
    PartnerPreview,
    PartnerPreviewServer,
} from "@/arches_iiif/types.ts";

export interface PartnerChecks {
    checksOf: (preview: PartnerPreview) => CheckItem[];
    serverChecks: (server: PartnerPreviewServer) => CheckItem[];
    hostOf: (address: string) => string;
}

// Words what checking a partner's manifest found, as a list of checks:
// the manifest, the servers its images are on, its rights, what wasn't
// read, and services already made from it.
export function usePartnerChecks(): PartnerChecks {
    const { $gettext, $ngettext, interpolate, current } = useGettext();
    const rightsOptions = useRightsOptions();

    function hostOf(address: string): string {
        try {
            return new URL(address).host;
        } catch {
            return address;
        }
    }

    function manifestCheck(preview: PartnerPreview): CheckItem {
        const images = interpolate(
            $ngettext("%{count} image", "%{count} images", preview.image_count),
            { count: preview.image_count },
        );
        const text =
            preview.section_count > 0
                ? interpolate(
                      $ngettext(
                          "Valid IIIF Presentation %{version} manifest · %{images} · %{count} section",
                          "Valid IIIF Presentation %{version} manifest · %{images} · %{count} sections",
                          preview.section_count,
                      ),
                      {
                          version: preview.presentation_version,
                          images,
                          count: preview.section_count,
                      },
                  )
                : interpolate(
                      $gettext(
                          "Valid IIIF Presentation %{version} manifest · %{images}",
                      ),
                      { version: preview.presentation_version, images },
                  );
        return { key: "manifest", level: "passed", text };
    }

    function serverChecks(server: PartnerPreviewServer): CheckItem[] {
        const host = hostOf(server.base_url);
        const checks: CheckItem[] = [];
        if (server.answers === false) {
            checks.push({
                key: `server-${server.base_url}`,
                level: "warning",
                text: interpolate(
                    $gettext(
                        "Images come from %{host}, which didn't answer when asked for one. Viewers may not show them.",
                    ),
                    { host },
                ),
            });
        } else if (server.server_id === null) {
            checks.push({
                key: `server-${server.base_url}`,
                level: "passed",
                text: interpolate(
                    $gettext(
                        "Images come from %{host}, which will be added as a partner image server (read only)",
                    ),
                    { host },
                ),
            });
        } else {
            checks.push({
                key: `server-${server.base_url}`,
                level: "passed",
                text: interpolate(
                    $gettext(
                        "Images come from %{host}, an image server Arches already knows",
                    ),
                    { host },
                ),
            });
        }
        if (server.cors_allowed === false) {
            checks.push({
                key: `cors-${server.base_url}`,
                level: "warning",
                text: interpolate(
                    $gettext(
                        "%{host} doesn’t allow browsers on this site to load its images yet (CORS), so viewers here can’t show them",
                    ),
                    { host },
                ),
            });
        }
        return checks;
    }

    function rightsCheck(rights: string): CheckItem[] {
        if (!rights) {
            return [];
        }
        // The options offer a statement Arches doesn't know as its URI.
        const label = rightsOptions(rights).find(
            (option) => option.value === rights,
        )!.label;
        return [
            {
                key: "rights",
                level: "passed",
                text: interpolate($gettext("Rights: %{label}"), { label }),
            },
        ];
    }

    function existingChecks(preview: PartnerPreview): CheckItem[] {
        return preview.existing.map((existing) => ({
            key: `existing-${existing.id}`,
            level: "warning",
            text: interpolate(
                existing.is_linked
                    ? $gettext("Already in your library, linked: “%{title}”")
                    : $gettext(
                          "Already in your library, as an editable copy: “%{title}”",
                      ),
                {
                    title:
                        textIn(existing.label, current) ||
                        $gettext("Untitled image service"),
                },
            ),
        }));
    }

    function checksOf(preview: PartnerPreview): CheckItem[] {
        return [
            manifestCheck(preview),
            ...preview.servers.flatMap(serverChecks),
            ...rightsCheck(preview.rights),
            ...preview.warnings.map((warning, index): CheckItem => ({
                key: `warning-${index}`,
                level: "warning",
                text: warning,
            })),
            ...existingChecks(preview),
        ];
    }

    return { checksOf, serverChecks, hostOf };
}

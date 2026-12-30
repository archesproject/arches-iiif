import { useGettext } from "vue3-gettext";

import type { ImageServerStatus, ServerCheck } from "@/arches_iiif/types.ts";

// A server's status, or "checking" while a test runs.
export type ServerStatusShown = ImageServerStatus | "checking";

// What a server test's checks are about: the address tested and this site.
export interface CheckContext {
    url: string;
    host: string;
    // All the test's checks: "reachable" says info.json only if an image
    // was asked for.
    checks: ServerCheck[];
}

export interface ServerWording {
    checkText: (check: ServerCheck, context: CheckContext) => string;
    statusText: (status: ServerStatusShown) => string;
}

// Words the checks the API sends as codes (arches_iiif/server_checks.py).
export function useServerWording(): ServerWording {
    const { $gettext, interpolate } = useGettext();

    function unreachableText(check: ServerCheck, url: string): string {
        switch (check.reason) {
            case "timeout":
                return interpolate(
                    $gettext(
                        "No answer from %{url} (timed out after %{seconds} s)",
                    ),
                    { url, seconds: check.seconds ?? 0 },
                );
            case "status":
                return interpolate(
                    $gettext("%{url} answered with an error (%{status})"),
                    { url, status: check.status ?? "" },
                );
            case "private":
                return interpolate(
                    $gettext(
                        "%{url} is on a private network. Partner servers must be public.",
                    ),
                    { url },
                );
            default:
                return interpolate($gettext("No answer from %{url}"), { url });
        }
    }

    function checkText(check: ServerCheck, context: CheckContext): string {
        switch (check.code) {
            case "reachable":
                return context.checks.some(
                    (other) => other.code === "image_api",
                )
                    ? interpolate(
                          $gettext("Reachable · info.json in %{ms} ms"),
                          {
                              ms: check.ms ?? 0,
                          },
                      )
                    : interpolate(
                          $gettext("Reachable · answered in %{ms} ms"),
                          {
                              ms: check.ms ?? 0,
                          },
                      );
            case "unreachable":
                return unreachableText(check, context.url);
            case "image_api":
                return check.compliance
                    ? interpolate(
                          $gettext(
                              "Image API %{version}, compliance level %{level}",
                          ),
                          {
                              version: check.version ?? "",
                              level: check.compliance,
                          },
                      )
                    : interpolate($gettext("Image API %{version}"), {
                          version: check.version ?? "",
                      });
            case "image_api_unknown":
                return $gettext(
                    "Image API version unknown until it has an image to ask about",
                );
            case "login_needed":
                return $gettext(
                    "Asks for a login, so viewers will ask people to sign in",
                );
            case "no_login":
                return $gettext("No login needed");
            case "cors_allowed":
                return interpolate(
                    $gettext(
                        "Allows browsers on %{host} to load its images (CORS)",
                    ),
                    { host: context.host },
                );
            case "cors_blocked":
                return interpolate(
                    $gettext(
                        "Doesn’t yet allow browsers on %{host} (CORS). Viewers will fail until the partner adds your site.",
                    ),
                    { host: context.host },
                );
            case "folder_writable":
                return $gettext("Arches can write to its image folder");
            case "folder_missing":
                return $gettext(
                    "Its image folder doesn’t exist, so uploads will fail",
                );
            case "folder_not_writable":
                return $gettext(
                    "Arches can’t write to its image folder, so uploads will fail",
                );
            default:
                return check.code;
        }
    }

    function statusText(status: ServerStatusShown): string {
        switch (status) {
            case "online":
                return $gettext("Online");
            case "offline":
                return $gettext("Not reachable");
            case "checking":
                return $gettext("Checking…");
            default:
                return $gettext("Not tested");
        }
    }

    return { checkText, statusText };
}

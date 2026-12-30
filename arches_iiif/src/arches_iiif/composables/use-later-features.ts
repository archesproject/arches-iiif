import { useGettext } from "vue3-gettext";

// Why a control is disabled, for controls a later release switches on.
// docs/PLAN.md says which release.
export interface LaterFeatures {
    partnerLogin: string;
    scheduledChecks: string;
    partnerUpdates: string;
    corsProxy: string;
    askAdministrator: string;
    statusFilter: string;
    access: string;
    packageExport: string;
    changeFeed: string;
    openInViewer: string;
    resourceLinks: string;
    upload: string;
    manifestPreview: string;
    provider: string;
    contentState: string;
    viewLinks: string;
    languages: string;
    otherSources: string;
    sectionPlacement: string;
    summaryFormatting: string;
}

export function useLaterFeatures(): LaterFeatures {
    const { $gettext } = useGettext();
    return {
        partnerLogin: $gettext(
            "Signing in to a partner's server is coming in a later release.",
        ),
        scheduledChecks: $gettext(
            "Checking servers on a schedule is coming in a later release. Until then, use Test connection.",
        ),
        partnerUpdates: $gettext(
            "Checking a partner's manifest on a schedule, and updating from it automatically, are coming in a later release. Until then, use Check now.",
        ),
        corsProxy: $gettext(
            "Routing a partner's images through Arches is coming in a later release.",
        ),
        askAdministrator: $gettext(
            "Asking an administrator from here is coming in a later release.",
        ),
        statusFilter: $gettext(
            "Filtering by publishing status is coming in a later release.",
        ),
        access: $gettext(
            "Limiting who can see a service is coming in a later release. Until then a published service is public.",
        ),
        packageExport: $gettext(
            "Including image services in Arches package exports is coming in a later release.",
        ),
        changeFeed: $gettext(
            "The IIIF Change Discovery feed is coming in a later release.",
        ),
        openInViewer: $gettext(
            "Opening the manifest in Mirador or Universal Viewer is coming in a later release.",
        ),
        resourceLinks: $gettext(
            "Linking image services to resources is coming in a later release.",
        ),
        upload: $gettext("Uploading images is coming soon."),
        manifestPreview: $gettext(
            "Previewing the manifest is coming in a later release.",
        ),
        contentState: $gettext(
            "Opening images in another IIIF viewer is coming in a later release.",
        ),
        viewLinks: $gettext(
            "Copying a link to what is on screen is coming in a later release.",
        ),
        otherSources: $gettext(
            "Adding images from a IIIF manifest or from image URLs is coming in a later release.",
        ),
        sectionPlacement: $gettext(
            "Placing new images in a section comes with the Sections tab, in a later release.",
        ),
        languages: $gettext(
            "Editing text in more than one language is coming in a later release.",
        ),
        summaryFormatting: $gettext(
            "Bold, italic and links in summaries are coming in a later release.",
        ),
        provider: $gettext(
            "Setting the provider is coming in a later release.",
        ),
    };
}

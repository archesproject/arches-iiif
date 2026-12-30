import { useGettext } from "vue3-gettext";

// Why a control is disabled, for controls a later release switches on.
// docs/PLAN.md says which release.
export interface LaterFeatures {
    partnerServices: string;
    imageServers: string;
    publishing: string;
    resourceLinks: string;
    upload: string;
    sectionsTab: string;
    detailsTab: string;
    manifestPreview: string;
    saving: string;
    contentState: string;
    viewLinks: string;
    coverAndStart: string;
    languages: string;
    otherSources: string;
    sectionPlacement: string;
    summaryFormatting: string;
}

export function useLaterFeatures(): LaterFeatures {
    const { $gettext } = useGettext();
    return {
        partnerServices: $gettext(
            "Adding a partner's service is coming in a later release.",
        ),
        imageServers: $gettext(
            "Managing image servers is coming in a later release.",
        ),
        publishing: $gettext(
            "Publishing is coming in a later release. Until then every service is a draft.",
        ),
        resourceLinks: $gettext(
            "Linking image services to resources is coming in a later release.",
        ),
        upload: $gettext("Uploading images is coming soon."),
        sectionsTab: $gettext("The Sections tab is coming in a later release."),
        detailsTab: $gettext("The Details tab is coming in a later release."),
        manifestPreview: $gettext(
            "Previewing the manifest is coming in a later release.",
        ),
        contentState: $gettext(
            "Opening images in another IIIF viewer comes with publishing, in a later release.",
        ),
        viewLinks: $gettext(
            "Copying a link to what is on screen comes with publishing, in a later release.",
        ),
        coverAndStart: $gettext(
            "Choosing the cover image and the image a service opens at is coming in a later release.",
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
        saving: $gettext(
            "Saving comes with the tabs that edit a service, in a later release.",
        ),
    };
}

import { useGettext } from "vue3-gettext";

// Why a control is disabled, for controls a later release switches on.
// docs/PLAN.md says which release.
export interface LaterFeatures {
    partnerServices: string;
    imageServers: string;
    publishing: string;
    resourceLinks: string;
    upload: string;
    sectionsFromFields: string;
    outsideSectionsFilter: string;
    sectionDetails: string;
    detailsTab: string;
    manifestPreview: string;
    saving: string;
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
        sectionsFromFields: $gettext(
            "Creating sections from labels or fields is coming in a later release.",
        ),
        outsideSectionsFilter: $gettext(
            "Showing the images outside every section is coming in a later release.",
        ),
        sectionDetails: $gettext(
            "A section's images, Other fields and linked resource are coming in a later release.",
        ),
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

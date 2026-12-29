import { useGettext } from "vue3-gettext";

// Why a control is disabled, for controls a later release switches on.
// docs/PLAN.md says which release.
export interface LaterFeatures {
    partnerServices: string;
    imageServers: string;
    publishing: string;
    resourceLinks: string;
    upload: string;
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
    };
}

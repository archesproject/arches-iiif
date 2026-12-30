import { useGettext } from "vue3-gettext";

export interface RightsOption {
    // The rights statement's URI, as IIIF "rights" holds it; blank for none.
    value: string;
    label: string;
}

// The Creative Commons licenses and RightsStatements.org statements the
// editors offer. A value outside the list (from an import) is offered too,
// as its URI.
export function useRightsOptions(): (current: string) => RightsOption[] {
    const { $gettext } = useGettext();
    const statements: RightsOption[] = [
        { value: "", label: $gettext("Not set") },
        {
            value: "http://creativecommons.org/publicdomain/mark/1.0/",
            label: $gettext("Public Domain Mark 1.0"),
        },
        {
            value: "http://creativecommons.org/publicdomain/zero/1.0/",
            label: $gettext("CC0 1.0 (no rights reserved)"),
        },
        {
            value: "http://creativecommons.org/licenses/by/4.0/",
            label: $gettext("CC BY 4.0"),
        },
        {
            value: "http://creativecommons.org/licenses/by-sa/4.0/",
            label: $gettext("CC BY-SA 4.0"),
        },
        {
            value: "http://creativecommons.org/licenses/by-nc/4.0/",
            label: $gettext("CC BY-NC 4.0"),
        },
        {
            value: "http://rightsstatements.org/vocab/NoC-US/1.0/",
            label: $gettext("No Copyright – United States"),
        },
        {
            value: "http://rightsstatements.org/vocab/InC/1.0/",
            label: $gettext("In Copyright"),
        },
        {
            value: "http://rightsstatements.org/vocab/InC-EDU/1.0/",
            label: $gettext("In Copyright – Educational Use Permitted"),
        },
        {
            value: "http://rightsstatements.org/vocab/CNE/1.0/",
            label: $gettext("Copyright Not Evaluated"),
        },
    ];
    return (current: string): RightsOption[] =>
        statements.some((statement) => statement.value === current)
            ? statements
            : [...statements, { value: current, label: current }];
}

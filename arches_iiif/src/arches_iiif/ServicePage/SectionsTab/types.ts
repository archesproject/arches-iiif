// One of a section's Other fields, as text in the language shown.
export interface SectionFieldRow {
    fieldId: string;
    label: string;
    value: string;
}

// Something to make sections from: a value for each image, in order.
export interface GroupingColumn {
    id: string;
    label: string;
    values: string[];
}

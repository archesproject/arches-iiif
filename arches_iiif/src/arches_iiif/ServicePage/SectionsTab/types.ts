// What an open section's own fields hold that isn't saved yet; null for
// a field that is as saved.
export interface SectionEdits {
    label: string | null;
    range: { first: number; last: number } | null;
}

// One of a section's Other fields, as text in the language shown.
export interface SectionFieldRow {
    fieldId: string;
    label: string;
    value: string;
}

// What an open section's own fields hold that isn't saved yet; null for
// a field that is as saved.
export interface SectionEdits {
    label: string | null;
    range: { first: number; last: number } | null;
    // Why the range can't be saved, such as an inner section starting
    // before its parent; blank when it can.
    rangeWarning: string;
}

// One of a section's Other fields, as text in the language shown.
export interface SectionFieldRow {
    fieldId: string;
    label: string;
    value: string;
}

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import Dialog from "openvue/dialog";
import Select from "openvue/select";

import {
    levelCounts,
    plannedSections,
} from "@/arches_iiif/ServicePage/SectionsTab/section-grouping.ts";

import type { PlannedSection } from "@/arches_iiif/ServicePage/SectionsTab/section-grouping.ts";
import type { GroupingColumn } from "@/arches_iiif/ServicePage/SectionsTab/types.ts";

const CREATED_EVENT = "created" as const;
const LEVEL_COUNT = 3;
const PREVIEW_COUNT = 6;
// The value of "Nothing", for the levels below the top. Not empty, which
// the select would show as nothing chosen.
const NOTHING = "nothing";

interface CreatedEvent {
    planned: PlannedSection[];
}

interface LevelRow {
    number: number;
    label: string;
    options: { value: string; label: string }[];
    count: string;
    warning: string;
}

interface PreviewRow {
    key: string;
    label: string;
    range: string;
    inside: string;
}

// Plans sections from the images' fields, up to three levels deep, and
// shows what they would be before they replace the sections there are.
const props = defineProps<{
    // What each level can be made from: the label up to its first comma,
    // then the images' Other fields.
    columns: GroupingColumn[];
    imageCount: number;
    // The sections there are now, which the new ones replace.
    sectionCount: number;
}>();

const emit = defineEmits<{
    (event: typeof CREATED_EVENT, payload: CreatedEvent): void;
}>();

const visible = defineModel<boolean>("visible", { required: true });

const { $gettext, $ngettext, interpolate } = useGettext();

// The column picked for each level; NOTHING leaves a level out.
const picked = ref<string[]>([]);

// The levels picked, in order, as columns.
const levels = computed((): GroupingColumn[] =>
    picked.value.flatMap(
        (id) => props.columns.find((column) => column.id === id) ?? [],
    ),
);

const planned = computed((): PlannedSection[] =>
    plannedSections(
        levels.value.map(
            (column) => (position: number) => column.values[position - 1],
        ),
        props.imageCount,
    ),
);

const rows = computed((): LevelRow[] => {
    const counts = levelCounts(planned.value, levels.value.length);
    let depth = 0;
    return picked.value.map((id, index) => {
        const options = props.columns.map((column) => ({
            value: column.id,
            label: column.label,
        }));
        const levelCount = id === NOTHING ? null : counts[depth++];
        return {
            number: index + 1,
            label:
                index === 0
                    ? $gettext("Top level")
                    : $gettext("Inside each of those"),
            options:
                index === 0
                    ? options
                    : [
                          { value: NOTHING, label: $gettext("Nothing") },
                          ...options,
                      ],
            count: levelCount
                ? interpolate(
                      $ngettext(
                          "%{count} section",
                          "%{count} sections",
                          levelCount.count,
                      ),
                      { count: levelCount.count },
                  )
                : "",
            warning:
                levelCount &&
                levelCount.count > 1 &&
                levelCount.singles / levelCount.count > 0.5
                    ? $gettext("Most would hold a single image")
                    : "",
        };
    });
});

const topLevel = computed((): PlannedSection[] =>
    planned.value.filter((section) => section.parent === null),
);

const preview = computed((): PreviewRow[] =>
    topLevel.value.slice(0, PREVIEW_COUNT).map((section) => {
        const insideCount = planned.value.filter(
            (each) => each.parent === section.key,
        ).length;
        return {
            key: section.key,
            label: section.label,
            range: interpolate($gettext("Images %{first}–%{last}"), {
                first: section.first,
                last: section.last,
            }),
            inside: insideCount
                ? interpolate($gettext("%{count} inside"), {
                      count: insideCount,
                  })
                : "",
        };
    }),
);

const moreText = computed((): string => {
    const more = topLevel.value.length - PREVIEW_COUNT;
    return more > 0
        ? interpolate($gettext("… and %{count} more"), { count: more })
        : "";
});

const summary = computed((): string => {
    const made = interpolate($gettext("%{sections} in %{levels}"), {
        sections: interpolate(
            $ngettext(
                "%{count} section",
                "%{count} sections",
                planned.value.length,
            ),
            { count: planned.value.length },
        ),
        levels: interpolate(
            $ngettext("%{count} level", "%{count} levels", levels.value.length),
            { count: levels.value.length },
        ),
    });
    return props.sectionCount > 0
        ? interpolate(
              $ngettext(
                  "%{made}. They replace the %{count} section you have now (Undo afterwards).",
                  "%{made}. They replace the %{count} sections you have now (Undo afterwards).",
                  props.sectionCount,
              ),
              { made, count: props.sectionCount },
          )
        : interpolate($gettext("%{made}."), { made });
});

watch(
    visible,
    (isVisible) => {
        if (isVisible) {
            // The first Other field, as the boards do, or else the label.
            const first = props.columns[1] ?? props.columns[0];
            picked.value = [
                first.id,
                ...Array.from({ length: LEVEL_COUNT - 1 }, () => NOTHING),
            ];
        }
    },
    { immediate: true },
);

function create(): void {
    visible.value = false;
    emit(CREATED_EVENT, { planned: planned.value });
}
</script>

<template>
    <Dialog
        v-model:visible="visible"
        class="create-from-fields-dialog"
        :modal="true"
        :header="$gettext('Create sections from fields')"
    >
        <div class="fields-form">
            <p class="muted">
                {{
                    $gettext(
                        "Each run of images with the same value becomes a section. Pick a field for each level; images with an empty value are left out.",
                    )
                }}
            </p>
            <div
                v-for="(row, index) in rows"
                :key="row.number"
                class="level"
            >
                <span class="number">{{ row.number }}</span>
                <span
                    :id="`create-from-fields-level-${row.number}`"
                    class="level-name"
                >
                    {{ row.label }}
                </span>
                <Select
                    v-model="picked[index]"
                    option-label="label"
                    option-value="value"
                    :aria-labelledby="`create-from-fields-level-${row.number}`"
                    :options="row.options"
                />
                <span class="level-count">
                    <span>{{ row.count }}</span>
                    <span
                        v-if="row.warning"
                        class="warning"
                    >
                        {{ row.warning }}
                    </span>
                </span>
            </div>
            <div class="preview">
                <strong>{{ $gettext("Preview") }}</strong>
                <div
                    v-for="section in preview"
                    :key="section.key"
                    class="preview-row"
                >
                    <span class="preview-label">{{ section.label }}</span>
                    <span class="muted">{{ section.range }}</span>
                    <span class="muted preview-inside">
                        {{ section.inside }}
                    </span>
                </div>
                <span
                    v-if="moreText"
                    class="muted"
                >
                    {{ moreText }}
                </span>
            </div>
            <span class="muted summary">{{ summary }}</span>
            <div class="actions">
                <Button
                    variant="outlined"
                    :label="$gettext('Cancel')"
                    @click="visible = false"
                />
                <Button
                    :label="$gettext('Create sections')"
                    :disabled="planned.length === 0"
                    @click="create"
                />
            </div>
        </div>
    </Dialog>
</template>

<style scoped>
.fields-form {
    display: flex;
    flex-direction: column;
    gap: 1.4rem;
    inline-size: 57rem;
    max-inline-size: 100%;
    font-size: 1.3rem;
}

.fields-form .muted {
    color: var(--p-text-muted-color);
}

.fields-form .level {
    display: grid;
    grid-template-columns: 2.4rem 17rem 1fr 15rem;
    align-items: center;
    gap: 1rem;
}

.fields-form .number {
    display: flex;
    align-items: center;
    justify-content: center;
    inline-size: 2.2rem;
    block-size: 2.2rem;
    border-radius: 50%;
    background: var(--p-highlight-background);
    color: var(--p-highlight-color);
    font-size: 1.2rem;
    font-weight: 700;
}

.fields-form .level-name {
    font-weight: 600;
}

.fields-form .level-count {
    display: flex;
    flex-direction: column;
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}

.fields-form .level-count .warning {
    color: var(--iiif-tag-warn-color);
}

.fields-form .preview {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    padding: 1rem 1.2rem;
    border: 0.1rem solid var(--p-content-border-color);
    border-radius: 0.4rem;
}

.fields-form .preview strong {
    color: var(--iiif-subdued-title);
    font-size: 1.2rem;
}

.fields-form .preview-row {
    display: flex;
    gap: 1rem;
}

.fields-form .preview-label {
    flex: 1;
    font-weight: 600;
}

.fields-form .preview-inside {
    inline-size: 9rem;
    text-align: end;
}

.fields-form .summary {
    font-size: 1.2rem;
}

.fields-form .actions {
    display: flex;
    justify-content: flex-end;
    gap: 0.8rem;
}
</style>

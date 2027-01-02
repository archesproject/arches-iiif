<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import Checkbox from "openvue/checkbox";
import Dialog from "openvue/dialog";

import { useBulkWords } from "@/arches_iiif/LibraryPage/composables/use-bulk-words.ts";

import type { BulkAction, BulkSummary } from "@/arches_iiif/types.ts";

const CONFIRMED_EVENT = "confirmed" as const;
const CANCELLED_EVENT = "cancelled" as const;
const ACKNOWLEDGE_ID = "bulk-delete-acknowledge";

// Asks before publishing or deleting the selected services, and says what
// happens to each kind. action null: closed.
const props = defineProps<{
    action: BulkAction | null;
    summary: BulkSummary;
}>();

const emit = defineEmits<{
    (event: typeof CONFIRMED_EVENT): void;
    (event: typeof CANCELLED_EVENT): void;
}>();

const { $gettext, $ngettext, interpolate } = useGettext();
const bulkWords = useBulkWords();

const acknowledged = ref(false);

const visible = computed((): boolean => props.action !== null);

const publishCount = computed((): number => props.summary.publish.ids.length);
const deleteCount = computed((): number => props.summary.delete.ids.length);

const header = computed((): string => {
    if (props.action === "publish") {
        return interpolate(
            $ngettext(
                "Publish %{count} image service?",
                "Publish %{count} image services?",
                publishCount.value,
            ),
            { count: publishCount.value },
        );
    }
    return interpolate(
        $ngettext(
            "Delete %{count} image service?",
            "Delete %{count} image services?",
            deleteCount.value,
        ),
        { count: deleteCount.value },
    );
});

const publishSkipped = computed((): string => {
    const left = props.summary.count - publishCount.value;
    if (left === 0) {
        return "";
    }
    return interpolate(
        $ngettext(
            "%{count} of those selected is left out: %{reasons}.",
            "%{count} of those selected are left out: %{reasons}.",
            left,
        ),
        { count: left, reasons: bulkWords.publishSkipReasons(props.summary) },
    );
});

// One line for each kind of service deleted, and for those skipped.
const deleteLines = computed((): { key: string; text: string }[] => {
    const { drafts, published, linked, skipped } = props.summary.delete;
    const lines = [
        {
            key: "drafts",
            count: drafts,
            text: $ngettext(
                "%{count} draft: never published, so nothing outside this app uses it.",
                "%{count} drafts: never published, so nothing outside this app uses them.",
                drafts,
            ),
        },
        {
            key: "published",
            count: published,
            text: $ngettext(
                "%{count} published: its manifest link stops working for anyone who uses it, and Arches' copy is removed.",
                "%{count} published: their manifest links stop working for anyone who uses them, and Arches' copies are removed.",
                published,
            ),
        },
        {
            key: "linked",
            count: linked,
            text: $ngettext(
                "%{count} linked to a partner: only the link goes; the partner's manifest stays.",
                "%{count} linked to a partner: only the links go; the partners' manifests stay.",
                linked,
            ),
        },
        {
            key: "annotated",
            count: skipped.annotated,
            text: $ngettext(
                "%{count} skipped: its images are annotated in Arches. Remove the annotations first.",
                "%{count} skipped: their images are annotated in Arches. Remove the annotations first.",
                skipped.annotated,
            ),
        },
    ];
    return lines
        .filter((line) => line.count > 0)
        .map((line) => ({
            key: line.key,
            text: interpolate(line.text, { count: line.count }),
        }));
});

const needsAcknowledging = computed(
    (): boolean =>
        props.action === "delete" && props.summary.delete.published > 0,
);

const acknowledgeText = computed((): string =>
    interpolate(
        $ngettext(
            "I understand %{count} published manifest will stop working",
            "I understand %{count} published manifests will stop working",
            props.summary.delete.published,
        ),
        { count: props.summary.delete.published },
    ),
);

const confirmLabel = computed((): string => {
    if (props.action === "publish") {
        return interpolate(
            $ngettext(
                "Publish %{count} image service",
                "Publish %{count} image services",
                publishCount.value,
            ),
            { count: publishCount.value },
        );
    }
    return interpolate(
        $ngettext(
            "Delete %{count} image service",
            "Delete %{count} image services",
            deleteCount.value,
        ),
        { count: deleteCount.value },
    );
});

watch(
    () => props.action,
    () => {
        acknowledged.value = false;
    },
);

// The dialog's own close (× or Escape) cancels.
function close(): void {
    emit(CANCELLED_EVENT);
}
</script>

<template>
    <Dialog
        class="bulk-confirm-dialog"
        role="alertdialog"
        :visible="visible"
        :modal="true"
        :header="header"
        @update:visible="close"
    >
        <div class="confirm-body">
            <template v-if="props.action === 'publish'">
                <p>
                    {{
                        $gettext(
                            "Each is published as its next version, live at once for viewers and linked resources.",
                        )
                    }}
                </p>
                <p
                    v-if="publishSkipped"
                    class="skipped"
                >
                    {{ publishSkipped }}
                </p>
            </template>
            <template v-else>
                <ul>
                    <li
                        v-for="line in deleteLines"
                        :key="line.key"
                    >
                        {{ line.text }}
                    </li>
                </ul>
                <p>
                    {{
                        $gettext(
                            "Their image files stay on their image servers.",
                        )
                    }}
                    <strong class="warning">{{
                        $gettext("This can't be undone.")
                    }}</strong>
                </p>
                <span
                    v-if="needsAcknowledging"
                    class="acknowledge"
                >
                    <Checkbox
                        v-model="acknowledged"
                        :input-id="ACKNOWLEDGE_ID"
                        :binary="true"
                    />
                    <label :for="ACKNOWLEDGE_ID">{{ acknowledgeText }}</label>
                </span>
            </template>
            <div class="actions">
                <Button
                    class="cancel"
                    severity="secondary"
                    variant="outlined"
                    :label="$gettext('Cancel')"
                    @click="emit(CANCELLED_EVENT)"
                />
                <Button
                    class="confirm"
                    :severity="props.action === 'delete' ? 'danger' : undefined"
                    :label="confirmLabel"
                    :disabled="needsAcknowledging && !acknowledged"
                    @click="emit(CONFIRMED_EVENT)"
                />
            </div>
        </div>
    </Dialog>
</template>

<style scoped>
.confirm-body {
    display: flex;
    flex-direction: column;
    gap: 1.4rem;
    inline-size: 50rem;
    max-inline-size: 100%;
    font-size: 1.3rem;
    line-height: 1.5;
}

.confirm-body ul {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    margin: 0;
    padding-inline-start: 1.8rem;
}

.confirm-body .skipped {
    color: var(--p-text-muted-color);
}

.confirm-body .warning {
    color: var(--iiif-danger-color);
}

.confirm-body .acknowledge {
    display: flex;
    align-items: center;
    gap: 1rem;
}

.confirm-body .actions {
    display: flex;
    justify-content: flex-end;
    gap: 0.8rem;
}
</style>

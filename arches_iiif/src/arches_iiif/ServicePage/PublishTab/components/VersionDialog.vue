<script setup lang="ts">
import { computed, ref, watchEffect } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import Dialog from "openvue/dialog";
import Message from "openvue/message";
import SelectButton from "openvue/selectbutton";
import Skeleton from "openvue/skeleton";

import { fetchVersion } from "@/arches_iiif/api.ts";
import { usePublishWording } from "@/arches_iiif/ServicePage/PublishTab/composables/use-publish-wording.ts";

import type { PublishedVersionDetail } from "@/arches_iiif/types.ts";

type IiifVersion = "3" | "2";

interface VersionOption {
    label: string;
    value: IiifVersion;
}

interface RestoreRequestedEvent {
    number: number;
}

// What the dialog shows of a loaded version.
interface VersionView {
    detail: string;
    origin: string;
    note: string;
    isLive: boolean;
    changeLines: string[];
    json: string;
}

const RESTORE_REQUESTED_EVENT = "restore-requested" as const;
const JSON_INDENT = 2;

// One published version: what restoring it would change for viewers, and its
// manifests as they were published.
const props = defineProps<{
    serviceId: string;
    number: number;
    // While a publish or restore is under way.
    isPublishing: boolean;
}>();

const emit = defineEmits<{
    (
        event: typeof RESTORE_REQUESTED_EVENT,
        payload: RestoreRequestedEvent,
    ): void;
}>();

const visible = defineModel<boolean>("visible", { required: true });

const { $gettext, interpolate } = useGettext();
const { changeText, versionDetail, versionOrigin } = usePublishWording();

const version = ref<PublishedVersionDetail | null>(null);
const error = ref<string | null>(null);
const iiifVersion = ref<IiifVersion>("3");

const versionOptions = computed((): VersionOption[] => [
    { label: $gettext("Version 3"), value: "3" },
    { label: $gettext("Version 2"), value: "2" },
]);

const header = computed((): string =>
    interpolate($gettext("Version %{number}"), { number: props.number }),
);

const restoreLabel = computed((): string =>
    interpolate($gettext("Restore Version %{number}"), {
        number: props.number,
    }),
);

const view = computed((): VersionView | null => {
    const shown = version.value;
    if (!shown) {
        return null;
    }
    return {
        detail: versionDetail(shown),
        origin: versionOrigin(shown),
        note: shown.note,
        isLive: shown.changes_from_live === null,
        changeLines: (shown.changes_from_live ?? []).map(changeText),
        json: JSON.stringify(
            iiifVersion.value === "3" ? shown.manifest_v3 : shown.manifest_v2,
            null,
            JSON_INDENT,
        ),
    };
});

watchEffect(() => {
    if (visible.value) {
        void load(props.serviceId, props.number);
    }
});

// Loads the version, and drops an answer that arrives after another version
// was asked for.
async function load(serviceId: string, number: number): Promise<void> {
    error.value = null;
    version.value = null;
    iiifVersion.value = "3";
    let loaded: PublishedVersionDetail | null = null;
    let message: string | null = null;
    try {
        loaded = await fetchVersion(serviceId, number);
    } catch (caught) {
        message = (caught as Error).message;
    }
    if (number === props.number) {
        version.value = loaded;
        error.value = message;
    }
}

function requestRestore(): void {
    visible.value = false;
    emit(RESTORE_REQUESTED_EVENT, { number: props.number });
}
</script>

<template>
    <Dialog
        v-model:visible="visible"
        class="version-dialog"
        :modal="true"
        :header="header"
    >
        <div class="version-view">
            <Message
                v-if="error"
                severity="error"
            >
                {{ error }}
            </Message>
            <template v-else-if="view">
                <div class="about">
                    <span class="muted">{{ view.detail }}</span>
                    <span
                        v-if="view.origin"
                        class="muted"
                    >
                        {{ view.origin }}
                    </span>
                    <span
                        v-if="view.note"
                        class="version-note"
                    >
                        {{ view.note }}
                    </span>
                </div>
                <section
                    class="compared"
                    :aria-label="$gettext('Compared with the live version')"
                >
                    <h3>{{ $gettext("Compared with the live version") }}</h3>
                    <span
                        v-if="view.isLive"
                        class="muted"
                    >
                        {{
                            $gettext(
                                "This is the live version: viewers see it now.",
                            )
                        }}
                    </span>
                    <span
                        v-else-if="view.changeLines.length === 0"
                        class="muted"
                    >
                        {{
                            $gettext(
                                "The same as the live version. Restoring it would change nothing viewers see.",
                            )
                        }}
                    </span>
                    <template v-else>
                        <span class="muted">
                            {{
                                $gettext(
                                    "Restoring it would make these changes for viewers:",
                                )
                            }}
                        </span>
                        <ul>
                            <li
                                v-for="line in view.changeLines"
                                :key="line"
                            >
                                {{ line }}
                            </li>
                        </ul>
                    </template>
                </section>
                <section
                    class="manifest"
                    :aria-label="$gettext('Manifest')"
                >
                    <div class="manifest-heading">
                        <h3>{{ $gettext("Manifest") }}</h3>
                        <SelectButton
                            v-model="iiifVersion"
                            size="small"
                            option-label="label"
                            option-value="value"
                            :options="versionOptions"
                            :allow-empty="false"
                            :aria-label="$gettext('IIIF version')"
                        />
                    </div>
                    <pre>{{ view.json }}</pre>
                </section>
            </template>
            <Skeleton
                v-else
                height="12rem"
            />
            <div class="actions">
                <Button
                    variant="outlined"
                    :label="$gettext('Close')"
                    @click="visible = false"
                />
                <Button
                    v-if="view && !view.isLive"
                    :label="restoreLabel"
                    :disabled="props.isPublishing"
                    @click="requestRestore"
                />
            </div>
        </div>
    </Dialog>
</template>

<style scoped>
.version-view {
    display: flex;
    flex-direction: column;
    gap: 1.6rem;
    inline-size: 64rem;
    max-inline-size: 100%;
    font-size: 1.3rem;
}

.version-view .muted {
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}

.version-view .about,
.version-view .compared,
.version-view .manifest {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    min-inline-size: 0;
}

.version-view .compared,
.version-view .manifest {
    gap: 0.8rem;
}

.version-view h3 {
    margin: 0;
    font-size: 1.4rem;
    font-weight: 600;
}

.version-view .version-note {
    overflow-wrap: anywhere;
}

.version-view ul {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    margin: 0;
    padding-inline-start: 1.8rem;
}

.version-view .manifest-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.8rem;
}

.version-view pre {
    max-block-size: 40vh;
    margin: 0;
    padding: 1.2rem;
    border: 0;
    border-radius: 0.4rem;
    background: var(--iiif-viewer-background);
    color: var(--iiif-viewer-text);
    font-size: 1.1rem;
    line-height: 1.5;
    white-space: pre;
    overflow: auto;
}

.version-view .actions {
    display: flex;
    justify-content: flex-end;
    gap: 0.8rem;
}
</style>

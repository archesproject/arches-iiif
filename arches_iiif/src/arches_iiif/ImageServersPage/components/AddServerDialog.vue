<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import Checkbox from "openvue/checkbox";
import Dialog from "openvue/dialog";
import InputText from "openvue/inputtext";
import Message from "openvue/message";

import CheckList from "@/arches_iiif/components/CheckList.vue";
import LaterFeature from "@/arches_iiif/components/LaterFeature.vue";

import { checkImageServer } from "@/arches_iiif/api.ts";
import { useLaterFeatures } from "@/arches_iiif/composables/use-later-features.ts";
import { useServerWording } from "@/arches_iiif/ImageServersPage/composables/use-server-wording.ts";

import type { CheckItem } from "@/arches_iiif/components/CheckList.vue";
import type {
    ImageServerChanges,
    ImageServerKind,
    ServerCheckResult,
} from "@/arches_iiif/types.ts";

interface KindOption {
    kind: ImageServerKind;
    title: string;
    text: string;
}

const ADD_REQUESTED_EVENT = "add-requested" as const;

// Adds an image server after checking it: a server Arches manages, or a
// partner's, read only.
const props = defineProps<{
    // Preselected: "local" until there is one.
    initialKind: ImageServerKind;
    // Whether a default server exists; the first local one becomes it.
    hasDefault: boolean;
    // The site's host, for the CORS check's wording.
    host: string;
    isAdding: boolean;
    // Why adding failed.
    error: string | null;
}>();

const emit = defineEmits<{
    (event: typeof ADD_REQUESTED_EVENT, changes: ImageServerChanges): void;
}>();

const visible = defineModel<boolean>("visible", { required: true });

const { $gettext } = useGettext();
const laterFeatures = useLaterFeatures();
const { checkText } = useServerWording();

const kind = ref<ImageServerKind>(props.initialKind);
const url = ref("");
const result = ref<ServerCheckResult | null>(null);
const isChecking = ref(false);
const checkError = ref<string | null>(null);
const name = ref("");
const owner = ref("");
const contact = ref("");
const publicUrl = ref("");
const uploadDirectory = ref("");
const isDefault = ref(false);

const kindOptions = computed((): KindOption[] => [
    {
        kind: "local",
        title: $gettext("A server Arches manages"),
        text: $gettext(
            "Your own Cantaloupe, IIPImage or similar. Arches uploads images there.",
        ),
    },
    {
        kind: "partner",
        title: $gettext("A partner’s server"),
        text: $gettext(
            "Another organization’s IIIF Image API. Read only: you can use its images but not change them.",
        ),
    },
]);

const isPartner = computed((): boolean => kind.value === "partner");

const urlLabel = computed((): string =>
    isPartner.value
        ? $gettext(
              "Address of the partner’s IIIF Image API, or of any one of their images",
          )
        : $gettext(
              "Address of its IIIF Image API, as Arches reaches it, or of any one of its images",
          ),
);

// Shown once there is a result.
const checks = computed((): CheckItem[] => {
    const found = (result.value as ServerCheckResult).checks;
    const context = { url: url.value.trim(), host: props.host, checks: found };
    return found.map((check) => ({
        key: check.code,
        level: check.level,
        text: checkText(check, context),
    }));
});

const note = computed((): string =>
    isPartner.value
        ? $gettext(
              "This adds a source of images. To show a partner’s whole manifest instead, use Import a manifest by URL on the New image service page.",
          )
        : $gettext("Arches will upload new images to this server."),
);

const canAdd = computed(
    (): boolean =>
        !!result.value?.can_add &&
        name.value.trim() !== "" &&
        (isPartner.value || publicUrl.value.trim() !== ""),
);

// What the server would be added as.
const changes = computed((): ImageServerChanges => {
    const checked = result.value as ServerCheckResult;
    const apiVersion = checked.api_version ?? "3";
    if (isPartner.value) {
        return {
            kind: "partner",
            name: name.value.trim(),
            base_url: checked.base_url,
            api_version: apiVersion,
            sample_image: checked.sample_image,
            owner: owner.value.trim(),
            contact: contact.value.trim(),
        };
    }
    const base = publicUrl.value.trim();
    return {
        kind: "local",
        name: name.value.trim(),
        base_url: base,
        internal_url: base === checked.base_url ? "" : checked.base_url,
        api_version: apiVersion,
        sample_image: checked.sample_image,
        upload_directory: uploadDirectory.value.trim(),
        is_default: isDefault.value,
    };
});

// Another kind or address needs another check.
watch([kind, url], () => {
    result.value = null;
    checkError.value = null;
});

watch(visible, (isVisible) => {
    if (isVisible) {
        kind.value = props.initialKind;
        url.value = "";
        result.value = null;
        checkError.value = null;
    }
});

function hostOf(address: string): string {
    try {
        return new URL(address).host;
    } catch {
        return address;
    }
}

async function check(): Promise<void> {
    isChecking.value = true;
    checkError.value = null;
    result.value = null;
    try {
        const checked = await checkImageServer({
            kind: kind.value,
            url: url.value.trim(),
        });
        result.value = checked;
        name.value = hostOf(checked.base_url);
        owner.value = "";
        contact.value = "";
        publicUrl.value = checked.base_url;
        uploadDirectory.value = "";
        isDefault.value = !props.hasDefault;
    } catch (caught) {
        checkError.value =
            caught instanceof Error ? caught.message : String(caught);
    } finally {
        isChecking.value = false;
    }
}
</script>

<template>
    <Dialog
        v-model:visible="visible"
        class="add-server-dialog"
        :modal="true"
        :header="$gettext('Add image server')"
    >
        <div class="add-server">
            <div
                class="kinds"
                role="radiogroup"
                :aria-label="$gettext('Kind of server')"
            >
                <button
                    v-for="option in kindOptions"
                    :key="option.kind"
                    class="kind"
                    type="button"
                    role="radio"
                    :class="{ chosen: kind === option.kind }"
                    :aria-checked="kind === option.kind"
                    @click="kind = option.kind"
                >
                    <strong>{{ option.title }}</strong>
                    <span class="muted">{{ option.text }}</span>
                </button>
            </div>
            <label class="field">
                <span>{{ urlLabel }}</span>
                <span class="url-row">
                    <InputText
                        v-model="url"
                        class="mono"
                        type="url"
                        placeholder="https://"
                    />
                    <Button
                        variant="outlined"
                        :label="$gettext('Check')"
                        :loading="isChecking"
                        :disabled="url.trim() === ''"
                        @click="check"
                    />
                </span>
            </label>
            <Message
                v-if="checkError"
                severity="error"
            >
                {{ checkError }}
            </Message>
            <template v-if="result">
                <div class="results">
                    <CheckList :checks="checks" />
                </div>
                <div
                    v-if="result.can_add"
                    class="fields"
                >
                    <label class="field">
                        <span>{{
                            isPartner
                                ? $gettext("Name in Arches")
                                : $gettext("Name")
                        }}</span>
                        <InputText v-model="name" />
                    </label>
                    <template v-if="isPartner">
                        <label class="field">
                            <span>{{ $gettext("Owner") }}</span>
                            <InputText v-model="owner" />
                        </label>
                        <label class="field">
                            <span>{{ $gettext("Contact") }}</span>
                            <InputText
                                v-model="contact"
                                :placeholder="
                                    $gettext('Who to ask about changes')
                                "
                            />
                        </label>
                        <div class="field">
                            <span>{{
                                $gettext("Route through Arches proxy")
                            }}</span>
                            <LaterFeature :message="laterFeatures.corsProxy">
                                <InputText
                                    :model-value="$gettext('No')"
                                    :disabled="true"
                                    :aria-label="
                                        $gettext('Route through Arches proxy')
                                    "
                                />
                            </LaterFeature>
                        </div>
                    </template>
                    <template v-else>
                        <label class="field">
                            <span>{{ $gettext("Images are stored in") }}</span>
                            <InputText
                                v-model="uploadDirectory"
                                class="mono"
                                :placeholder="
                                    $gettext(
                                        'Leave empty if it takes no uploads',
                                    )
                                "
                            />
                        </label>
                        <label class="field">
                            <span>{{ $gettext("Public URL") }}</span>
                            <InputText
                                v-model="publicUrl"
                                class="mono"
                            />
                        </label>
                        <div class="field">
                            <span>{{
                                $gettext("Default for new services")
                            }}</span>
                            <span class="checkbox-row">
                                <Checkbox
                                    v-model="isDefault"
                                    input-id="new-server-default"
                                    :binary="true"
                                />
                                <label for="new-server-default">
                                    {{
                                        $gettext(
                                            "New uploads go here when none is chosen",
                                        )
                                    }}
                                </label>
                            </span>
                        </div>
                    </template>
                </div>
            </template>
            <Message
                v-if="props.error"
                severity="error"
            >
                {{ props.error }}
            </Message>
            <p class="muted">{{ note }}</p>
            <div class="actions">
                <Button
                    variant="outlined"
                    :label="$gettext('Cancel')"
                    @click="visible = false"
                />
                <Button
                    :label="$gettext('Add server')"
                    :loading="props.isAdding"
                    :disabled="!canAdd"
                    @click="emit(ADD_REQUESTED_EVENT, changes)"
                />
            </div>
        </div>
    </Dialog>
</template>

<style scoped>
.add-server {
    display: flex;
    flex-direction: column;
    gap: 1.4rem;
    inline-size: 66rem;
    max-inline-size: 100%;
    font-size: 1.3rem;
}

.add-server .kinds {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 1rem;
}

.add-server .kind {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    padding: 1.2rem 1.4rem;
    border: 0.1rem solid var(--p-content-border-color);
    border-radius: 0.4rem;
    background: transparent;
    color: var(--p-text-color);
    font: inherit;
    text-align: start;
    cursor: pointer;
}

.add-server .kind.chosen {
    border: 0.2rem solid var(--p-primary-color);
    background: var(--p-highlight-background);
}

.add-server .muted {
    margin: 0;
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}

.add-server .field {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    font-size: 1.2rem;
    font-weight: 600;
}

.add-server .field :deep(.later-feature),
.add-server .field :deep(.later-feature .p-inputtext) {
    inline-size: 100%;
}

.add-server .url-row {
    display: flex;
    gap: 0.8rem;
}

.add-server .url-row .p-inputtext {
    flex: 1;
}

.add-server .mono {
    font-family: ui-monospace, Menlo, monospace;
    font-size: 1.2rem;
}

.add-server .results {
    padding: 1rem 1.2rem;
    border: 0.1rem solid var(--p-content-border-color);
    border-radius: 0.4rem;
}

.add-server .fields {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 1.2rem;
}

.add-server .checkbox-row {
    display: flex;
    align-items: center;
    gap: 0.8rem;
    min-block-size: var(--iiif-control-height);
}

.add-server .checkbox-row label {
    font-weight: 400;
}

.add-server .actions {
    display: flex;
    justify-content: flex-end;
    gap: 0.8rem;
}
</style>

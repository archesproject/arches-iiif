<script setup lang="ts">
import { computed, ref } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import Message from "openvue/message";
import Tag from "openvue/tag";

import CheckList from "@/arches_iiif/components/CheckList.vue";

import { checkImageServer } from "@/arches_iiif/api.ts";
import { useServerWording } from "@/arches_iiif/ImageServersPage/composables/use-server-wording.ts";

import type { CheckItem } from "@/arches_iiif/components/CheckList.vue";
import type {
    ImageServerChanges,
    ServerCheckResult,
    SuggestedServer,
} from "@/arches_iiif/types.ts";

// Core's settings the suggestion comes from.
const ENDPOINT_SETTING = "CANTALOUPE_HTTP_ENDPOINT";
const FOLDER_SETTING = "CANTALOUPE_DIR";
const ADD_REQUESTED_EVENT = "add-requested" as const;
const OTHER_REQUESTED_EVENT = "other-requested" as const;

// The server Arches' settings name, offered on first run: Test and add
// checks it, and asks to add it only if it answers.
const props = defineProps<{
    suggested: SuggestedServer;
    canAdd: boolean;
    // The site's host, for the checks' wording.
    host: string;
    isAdding: boolean;
    // Why adding failed.
    error: string | null;
}>();

const emit = defineEmits<{
    (event: typeof ADD_REQUESTED_EVENT, changes: ImageServerChanges): void;
    (event: typeof OTHER_REQUESTED_EVENT): void;
}>();

const { $gettext, interpolate } = useGettext();
const { checkText } = useServerWording();

const result = ref<ServerCheckResult | null>(null);
const isChecking = ref(false);
const checkError = ref<string | null>(null);

const failed = computed((): boolean => result.value?.can_add === false);

const checks = computed((): CheckItem[] => {
    const found = (result.value as ServerCheckResult).checks;
    const context = {
        url: props.suggested.internal_url,
        host: props.host,
        checks: found,
    };
    const items = found.map((check) => ({
        key: check.code,
        level: check.level,
        text: checkText(check, context),
    }));
    if (failed.value) {
        items.push({
            key: "cannot-add",
            level: "problem",
            text: $gettext(
                "Arches can’t add a server it can’t reach. Start or install the server, or use a different one.",
            ),
        });
    }
    return items;
});

const endpointSource = computed((): string =>
    interpolate($gettext("from %{setting}"), { setting: ENDPOINT_SETTING }),
);

const folderSource = computed((): string =>
    interpolate($gettext("from %{setting}"), { setting: FOLDER_SETTING }),
);

const note = computed((): string =>
    props.suggested.is_arches_default
        ? $gettext(
              "This address is Arches’ default, so it may point at a server that was never installed. Adding it runs a test first.",
          )
        : $gettext("Adding it runs a test first."),
);

async function testAndAdd(): Promise<void> {
    isChecking.value = true;
    checkError.value = null;
    result.value = null;
    try {
        const checked = await checkImageServer({
            kind: props.suggested.kind,
            url: props.suggested.base_url,
            internal_url: props.suggested.internal_url,
            upload_directory: props.suggested.upload_directory,
        });
        result.value = checked;
        if (checked.can_add) {
            emit(ADD_REQUESTED_EVENT, {
                kind: props.suggested.kind,
                name: props.suggested.name,
                base_url: props.suggested.base_url,
                internal_url: props.suggested.internal_url,
                upload_directory: props.suggested.upload_directory,
                api_version: checked.api_version ?? props.suggested.api_version,
                sample_image: checked.sample_image,
                is_default: true,
            });
        }
    } catch (caught) {
        checkError.value =
            caught instanceof Error ? caught.message : String(caught);
    } finally {
        isChecking.value = false;
    }
}

function clearResult(): void {
    result.value = null;
}
</script>

<template>
    <section
        class="suggested-server"
        :aria-label="$gettext('Found in your settings')"
    >
        <div class="heading">
            <h2>{{ $gettext("Found in your Arches settings") }}</h2>
            <Tag
                v-if="props.suggested.is_arches_default"
                severity="secondary"
                :value="$gettext('Arches’ default value')"
            />
        </div>
        <dl>
            <dt>{{ $gettext("Server address") }}</dt>
            <dd>
                <code>{{ props.suggested.internal_url }}</code>
                <span class="source">{{ endpointSource }}</span>
            </dd>
            <template v-if="props.suggested.upload_directory">
                <dt>{{ $gettext("Image folder") }}</dt>
                <dd>
                    <code>{{ props.suggested.upload_directory }}</code>
                    <span class="source">{{ folderSource }}</span>
                </dd>
            </template>
            <dt>{{ $gettext("Public address") }}</dt>
            <dd>
                <code>{{ props.suggested.base_url }}</code>
                <span class="source">{{
                    $gettext("through the Arches proxy")
                }}</span>
            </dd>
        </dl>
        <p class="note">{{ note }}</p>
        <CheckList
            v-if="result"
            :checks="checks"
        />
        <Message
            v-if="checkError || props.error"
            severity="error"
        >
            {{ checkError || props.error }}
        </Message>
        <div
            v-if="props.canAdd"
            class="actions"
        >
            <Button
                :label="$gettext('Test and add')"
                :loading="isChecking || props.isAdding"
                @click="testAndAdd"
            />
            <Button
                v-if="failed"
                variant="outlined"
                :label="$gettext('Try again')"
                @click="clearResult"
            />
            <Button
                class="other"
                variant="link"
                :label="$gettext('Use a different server')"
                @click="emit(OTHER_REQUESTED_EVENT)"
            />
        </div>
    </section>
</template>

<style scoped>
.suggested-server {
    display: flex;
    flex-direction: column;
    gap: 1.2rem;
    padding: 1.8rem 2.2rem;
    border: 0.1rem solid var(--iiif-card-border);
    border-inline-start: 0.4rem solid var(--p-primary-color);
    border-radius: var(--p-content-border-radius);
    background: var(--p-content-background);
}

.suggested-server .heading {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 1rem;
}

.suggested-server .heading h2 {
    flex: 1;
    font-size: 1.6rem;
}

.suggested-server dl {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: 0.6rem 1.6rem;
    margin: 0;
}

.suggested-server dt {
    color: var(--p-text-muted-color);
    font-weight: 400;
}

.suggested-server dd {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.6rem;
    overflow-wrap: anywhere;
}

.suggested-server code {
    padding: 0;
    background: transparent;
    color: var(--p-text-color);
    font-family: ui-monospace, Menlo, monospace;
    font-size: 1.2rem;
}

.suggested-server .source,
.suggested-server .note {
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}

.suggested-server .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 1rem;
}
</style>

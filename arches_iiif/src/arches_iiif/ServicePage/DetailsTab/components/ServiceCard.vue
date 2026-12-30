<script setup lang="ts">
import { computed, ref } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import InputText from "openvue/inputtext";
import Select from "openvue/select";
import Textarea from "openvue/textarea";

import LaterFeature from "@/arches_iiif/components/LaterFeature.vue";
import PanelField from "@/arches_iiif/ServicePage/components/PanelField.vue";
import ProviderDialog from "@/arches_iiif/ServicePage/DetailsTab/components/ProviderDialog.vue";

import { useLaterFeatures } from "@/arches_iiif/composables/use-later-features.ts";
import { useRightsOptions } from "@/arches_iiif/composables/use-rights-options.ts";
import {
    providerText,
    providerWith,
} from "@/arches_iiif/ServicePage/DetailsTab/provider.ts";
import { thumbnailUrl } from "@/arches_iiif/utils/iiif-image.ts";
import { textIn } from "@/arches_iiif/utils/language-map.ts";

import type { ProviderText } from "@/arches_iiif/ServicePage/DetailsTab/provider.ts";
import type {
    Layout,
    ServiceDraft,
} from "@/arches_iiif/ServicePage/DetailsTab/service-draft.ts";
import type {
    ImageServer,
    ProviderAgent,
    ServiceImage,
    ViewingDirection,
} from "@/arches_iiif/types.ts";

interface Option<Value> {
    value: Value;
    label: string;
}

const ID_PREFIX = "service-details";
const COVER_SIZE = 88;
// The Open at choice for the first image: the Select treats an empty or
// null value as none chosen.
const FIRST_IMAGE = "first";

// The service's own fields, as a draft the header's Save saves.
const props = defineProps<{
    // The language being edited, by name.
    languageLabel: string;
    // The local image servers, and the one the service uses if it isn't
    // one of them.
    imageServers: ImageServer[];
    images: ServiceImage[];
    coverImageId: string | null;
    // The provider a service without its own gets, or null.
    siteProvider: ProviderAgent[] | null;
    // Messages for fields the server refused, by API field name.
    errors: Record<string, string>;
    // A partner's service: its fields show but can't be changed.
    readOnly: boolean;
    // For a partner's service, the partner server its images are on, shown
    // in place of an image server of its own.
    partnerServerId: string | null;
}>();

const draft = defineModel<ServiceDraft>("draft", { required: true });

const { $gettext, interpolate, current } = useGettext();
const laterFeatures = useLaterFeatures();
const rightsOptions = useRightsOptions();

const isProviderDialogOpen = ref(false);

const layoutOptions = computed((): Option<Layout>[] => [
    { value: "individuals", label: $gettext("Separate images") },
    { value: "paged", label: $gettext("Pages of a book") },
    { value: "continuous", label: $gettext("One continuous strip") },
]);

const directionOptions = computed((): Option<ViewingDirection>[] => [
    { value: "left-to-right", label: $gettext("Left to right") },
    { value: "right-to-left", label: $gettext("Right to left") },
    { value: "top-to-bottom", label: $gettext("Top to bottom") },
    { value: "bottom-to-top", label: $gettext("Bottom to top") },
]);

const serverOptions = computed((): Option<string>[] =>
    props.imageServers.map((server) => ({
        value: server.id,
        label: `${server.name} · ${hostOf(server.base_url)}`,
    })),
);

const startOptions = computed((): Option<string>[] => [
    { value: FIRST_IMAGE, label: $gettext("The first image") },
    ...props.images.map((image) => ({
        value: image.id,
        label: imageName(image),
    })),
]);

const cover = computed(
    (): ServiceImage | undefined =>
        props.images.find((image) => image.id === props.coverImageId) ??
        props.images[0],
);

const coverNote = computed((): string => {
    if (!cover.value) {
        return $gettext("The first image, once the service has images.");
    }
    if (props.readOnly) {
        return interpolate(
            $gettext("Image %{position} · from the partner’s manifest"),
            { position: cover.value.position },
        );
    }
    return props.coverImageId
        ? interpolate(
              $gettext(
                  "Image %{position} · use “Use as cover image” in the Viewer to change it",
              ),
              { position: cover.value.position },
          )
        : $gettext(
              "The first image, until you pick one with “Use as cover image” in the Viewer",
          );
});

const noProviderText = computed((): string =>
    props.readOnly
        ? $gettext("The partner’s manifest names no provider.")
        : $gettext("Not set. Viewers show who provides the images when it is."),
);

// A partner's service shows only the partner's provider: the site's
// default is for services made here.
const isSiteDefault = computed(
    (): boolean =>
        !draft.value.provider && !props.readOnly && props.siteProvider !== null,
);

const providerShown = computed((): ProviderText | null =>
    providerText(
        isSiteDefault.value ? props.siteProvider : draft.value.provider,
        current,
    ),
);

const providerNote = computed((): string => {
    if (props.readOnly) {
        return providerShown.value
            ? $gettext("From the partner’s manifest.")
            : "";
    }
    return isSiteDefault.value
        ? $gettext(
              "Site default, from this site’s settings. Change it here for this service.",
          )
        : "";
});

function hostOf(url: string): string {
    try {
        return new URL(url).host;
    } catch {
        return url;
    }
}

function imageName(image: ServiceImage): string {
    return interpolate($gettext("#%{position} %{name}"), {
        position: image.position,
        name: textIn(image.label, current) || image.file_name,
    });
}

function coverUrl(image: ServiceImage): string {
    return thumbnailUrl(
        image.image_service_url,
        COVER_SIZE,
        Math.max(image.width, image.height),
    );
}

function controlId(name: string): string {
    return `${ID_PREFIX}-${name}`;
}

function errorId(name: string): string | undefined {
    return props.errors[name] ? `${controlId(name)}-error` : undefined;
}

function set<Key extends keyof ServiceDraft>(
    key: Key,
    value: ServiceDraft[Key],
): void {
    draft.value = { ...draft.value, [key]: value };
}

function applyProvider(text: ProviderText): void {
    set("provider", providerWith(draft.value.provider, current, text));
}
</script>

<template>
    <section
        class="service-card"
        :aria-label="$gettext('Service')"
    >
        <div class="card-title">
            <h2>{{ $gettext("Service") }}</h2>
            <span class="language-tag">{{ props.languageLabel }}</span>
            <LaterFeature :message="laterFeatures.languages">
                <button
                    class="add-language"
                    type="button"
                    :disabled="true"
                >
                    {{ $gettext("+ Language") }}
                </button>
            </LaterFeature>
        </div>
        <div class="fields">
            <PanelField
                :label="$gettext('Title')"
                :control-id="controlId('label')"
                :help="
                    $gettext(
                        'IIIF “label”: the name viewers show as the window title and in lists. Short, plain text.',
                    )
                "
                :error="props.errors.label"
            >
                <InputText
                    :id="controlId('label')"
                    :model-value="draft.title"
                    :invalid="Boolean(props.errors.label)"
                    :aria-describedby="errorId('label')"
                    :readonly="props.readOnly"
                    @update:model-value="set('title', $event ?? '')"
                />
            </PanelField>
            <PanelField
                :label="$gettext('Image server')"
                :control-id="controlId('image-server')"
                :help="
                    props.readOnly
                        ? $gettext('Where the partner’s images are.')
                        : $gettext('Where images uploaded to this service go.')
                "
                :error="props.errors.image_server"
            >
                <Select
                    :label-id="controlId('image-server')"
                    :aria-labelledby="`${controlId('image-server')}-label`"
                    option-label="label"
                    option-value="value"
                    :options="serverOptions"
                    :model-value="
                        props.readOnly
                            ? props.partnerServerId
                            : draft.imageServer
                    "
                    :placeholder="$gettext('Not set')"
                    :disabled="props.readOnly"
                    @update:model-value="set('imageServer', $event)"
                />
            </PanelField>
            <PanelField
                class="wide"
                :label="$gettext('Summary')"
                :control-id="controlId('summary')"
                :help="
                    $gettext(
                        'IIIF “summary”: a sentence or two for the viewer’s information panel. Put dates, numbers and other facts in Other fields.',
                    )
                "
                :error="props.errors.summary"
            >
                <template #tools>
                    <LaterFeature :message="laterFeatures.summaryFormatting">
                        <span
                            class="formatting"
                            role="group"
                            :aria-label="$gettext('Formatting')"
                        >
                            <button
                                class="bold"
                                type="button"
                                :disabled="true"
                                :aria-label="$gettext('Bold')"
                            >
                                <span aria-hidden="true">B</span>
                            </button>
                            <button
                                class="italic"
                                type="button"
                                :disabled="true"
                                :aria-label="$gettext('Italic')"
                            >
                                <span aria-hidden="true">I</span>
                            </button>
                            <button
                                class="link-format"
                                type="button"
                                :disabled="true"
                                :aria-label="$gettext('Link')"
                            >
                                <span aria-hidden="true">a</span>
                            </button>
                        </span>
                    </LaterFeature>
                </template>
                <Textarea
                    :id="controlId('summary')"
                    rows="2"
                    :model-value="draft.summary"
                    :aria-describedby="errorId('summary')"
                    :readonly="props.readOnly"
                    @update:model-value="set('summary', $event ?? '')"
                />
            </PanelField>
            <PanelField
                :label="$gettext('Rights')"
                :control-id="controlId('rights')"
                :hint="draft.rights"
                :error="props.errors.rights"
            >
                <Select
                    :label-id="controlId('rights')"
                    :aria-labelledby="`${controlId('rights')}-label`"
                    option-label="label"
                    option-value="value"
                    :options="rightsOptions(draft.rights)"
                    :model-value="draft.rights"
                    :placeholder="$gettext('Not set')"
                    :disabled="props.readOnly"
                    @update:model-value="set('rights', $event ?? '')"
                />
            </PanelField>
            <PanelField
                :label="$gettext('Required statement')"
                :control-id="controlId('statement-label')"
                :help="
                    $gettext('Shown by every viewer, such as a credit line.')
                "
                :error="props.errors.required_statement"
            >
                <span class="statement">
                    <InputText
                        :id="controlId('statement-label')"
                        :model-value="draft.statementLabel"
                        :placeholder="$gettext('Attribution')"
                        :aria-describedby="errorId('required_statement')"
                        :readonly="props.readOnly"
                        @update:model-value="
                            set('statementLabel', $event ?? '')
                        "
                    />
                    <InputText
                        :model-value="draft.statementValue"
                        :placeholder="$gettext('Courtesy of…')"
                        :aria-label="$gettext('Required statement text')"
                        :readonly="props.readOnly"
                        @update:model-value="
                            set('statementValue', $event ?? '')
                        "
                    />
                </span>
            </PanelField>
            <PanelField
                :label="$gettext('How viewers show it')"
                :control-id="controlId('layout')"
                :error="props.errors.behavior"
            >
                <Select
                    :label-id="controlId('layout')"
                    :aria-labelledby="`${controlId('layout')}-label`"
                    option-label="label"
                    option-value="value"
                    :options="layoutOptions"
                    :model-value="draft.layout"
                    :disabled="props.readOnly"
                    @update:model-value="set('layout', $event)"
                />
            </PanelField>
            <PanelField
                :label="$gettext('Reading direction')"
                :control-id="controlId('direction')"
                :error="props.errors.viewing_direction"
            >
                <Select
                    :label-id="controlId('direction')"
                    :aria-labelledby="`${controlId('direction')}-label`"
                    option-label="label"
                    option-value="value"
                    :options="directionOptions"
                    :model-value="draft.direction"
                    :disabled="props.readOnly"
                    @update:model-value="set('direction', $event)"
                />
            </PanelField>
            <div class="cover">
                <span class="cover-title">{{ $gettext("Cover image") }}</span>
                <span class="cover-image">
                    <img
                        v-if="cover"
                        :src="coverUrl(cover)"
                        alt=""
                    />
                    <span
                        v-else
                        class="no-cover"
                    />
                    <span class="cover-text">
                        <span
                            v-if="cover"
                            class="cover-name"
                        >
                            {{ imageName(cover) }}
                        </span>
                        <span class="cover-note">{{ coverNote }}</span>
                    </span>
                </span>
            </div>
            <PanelField
                :label="$gettext('Open at')"
                :control-id="controlId('start')"
                :error="props.errors.start_image"
            >
                <Select
                    :label-id="controlId('start')"
                    :aria-labelledby="`${controlId('start')}-label`"
                    option-label="label"
                    option-value="value"
                    :filter="props.images.length > 12"
                    :options="startOptions"
                    :model-value="draft.startImage ?? FIRST_IMAGE"
                    :disabled="props.readOnly"
                    @update:model-value="
                        set(
                            'startImage',
                            $event === FIRST_IMAGE ? null : $event,
                        )
                    "
                />
            </PanelField>
            <div class="provider">
                <span class="provider-title">{{ $gettext("Provider") }}</span>
                <span class="provider-box">
                    <span
                        class="provider-mark"
                        aria-hidden="true"
                    />
                    <span
                        v-if="providerShown"
                        class="provider-text"
                    >
                        <strong>{{ providerShown.name }}</strong>
                        <span class="provider-home">
                            {{ providerShown.homepage }}
                        </span>
                    </span>
                    <span
                        v-else
                        class="provider-text muted"
                    >
                        {{ noProviderText }}
                    </span>
                    <span
                        v-if="providerNote"
                        class="provider-note muted"
                    >
                        {{ providerNote }}
                    </span>
                    <Button
                        v-if="!props.readOnly"
                        size="small"
                        variant="outlined"
                        :label="$gettext('Change')"
                        @click="isProviderDialogOpen = true"
                    />
                </span>
            </div>
            <ProviderDialog
                v-model:visible="isProviderDialogOpen"
                :name="providerShown?.name ?? ''"
                :homepage="providerShown?.homepage ?? ''"
                :has-own="draft.provider !== null"
                :has-site-default="props.siteProvider !== null"
                @applied="applyProvider"
                @cleared="set('provider', null)"
            />
        </div>
    </section>
</template>

<style scoped>
.service-card {
    display: flex;
    flex-direction: column;
    gap: 1.4rem;
    padding: 1.6rem 2rem;
    border: 0.1rem solid var(--iiif-card-border);
    border-radius: 0.4rem;
    background: var(--p-content-background);
}

.service-card .card-title {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 1rem;
}

.service-card .card-title h2 {
    flex: 1;
    font-size: 1.5rem;
}

.service-card .language-tag,
.service-card .add-language {
    padding: 0.3rem 0.8rem;
    border-radius: 10rem;
    font-size: 1.2rem;
    font-weight: 600;
}

.service-card .language-tag {
    background: var(--p-highlight-background);
    color: var(--p-highlight-color);
}

.service-card .add-language {
    border: 0;
    background: transparent;
    color: var(--p-primary-color);
}

.service-card .fields {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 1.4rem;
}

.service-card .wide,
.service-card .provider {
    grid-column: 1 / -1;
}

.service-card .formatting {
    display: inline-flex;
    gap: 0.2rem;
}

.service-card .formatting button {
    inline-size: 2.2rem;
    block-size: 2rem;
    padding: 0;
    border: 0;
    background: none;
    color: var(--p-text-muted-color);
    font-size: 1.1rem;
}

.service-card .formatting .bold {
    font-weight: 700;
}

.service-card .formatting .italic {
    font-style: italic;
}

.service-card .formatting .link-format {
    text-decoration: underline;
}

.service-card .statement {
    display: grid;
    grid-template-columns: 12rem 1fr;
    gap: 0.6rem;
}

.service-card .cover,
.service-card .provider {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
}

.service-card .cover-title,
.service-card .provider-title {
    color: var(--iiif-subdued-title);
    font-size: 1.2rem;
    font-weight: 600;
}

.service-card .cover-image {
    display: flex;
    align-items: center;
    gap: 1rem;
}

.service-card .cover-image img,
.service-card .no-cover {
    flex: none;
    inline-size: 4.4rem;
    block-size: 3.4rem;
    border: 0.1rem solid var(--p-content-border-color);
    border-radius: 0.2rem;
    object-fit: cover;
}

.service-card .cover-text,
.service-card .provider-text {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    min-inline-size: 0;
}

.service-card .cover-name {
    font-size: 1.3rem;
}

.service-card .cover-note {
    color: var(--p-text-muted-color);
    font-size: 1.1rem;
}

.service-card .provider-box {
    display: flex;
    align-items: center;
    gap: 1.2rem;
    padding: 1rem 1.2rem;
    border: 0.1rem solid var(--p-content-border-color);
    border-radius: 0.4rem;
}

.service-card .provider-mark {
    flex: none;
    inline-size: 3rem;
    block-size: 3rem;
    border-radius: 50%;
    background: var(--p-primary-color);
}

.service-card .provider-text {
    flex: 1;
    font-size: 1.3rem;
}

.service-card .provider-home {
    color: var(--p-primary-color);
    font-size: 1.2rem;
}

.service-card .muted {
    color: var(--p-text-muted-color);
}
</style>

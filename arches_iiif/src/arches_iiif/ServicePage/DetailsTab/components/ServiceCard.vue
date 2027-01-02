<script setup lang="ts">
import { computed, ref } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import InputText from "openvue/inputtext";
import Select from "openvue/select";
import Textarea from "openvue/textarea";

import LanguageTags from "@/arches_iiif/ServicePage/components/LanguageTags.vue";
import PanelField from "@/arches_iiif/ServicePage/components/PanelField.vue";
import SummaryTools from "@/arches_iiif/ServicePage/components/SummaryTools.vue";
import ProviderDialog from "@/arches_iiif/ServicePage/DetailsTab/components/ProviderDialog.vue";

import { useRightsOptions } from "@/arches_iiif/composables/use-rights-options.ts";
import { useService } from "@/arches_iiif/ServicePage/service-context.ts";
import {
    providerText,
    providerWith,
} from "@/arches_iiif/ServicePage/DetailsTab/provider.ts";
import { thumbnailUrl } from "@/arches_iiif/utils/iiif-image.ts";
import { textIn } from "@/arches_iiif/utils/language-map.ts";
import {
    defaultUploadServer,
    takesUploads,
} from "@/arches_iiif/utils/upload-servers.ts";

import type { ProviderText } from "@/arches_iiif/ServicePage/DetailsTab/provider.ts";
import type {
    DraftHints,
    Layout,
    ServiceDraft,
} from "@/arches_iiif/ServicePage/DetailsTab/service-draft.ts";
import type {
    ImageServer,
    LanguageMap,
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
// The Uploads go to choice for the default server, saved as none.
const DEFAULT_SERVER = "default";

// The service's own fields, as a draft the header's Save saves.
const props = defineProps<{
    // The service's text values, for the language tags.
    languageValues: LanguageMap[];
    // What empty text fields show: their text in another language.
    hints: DraftHints;
    // Every image server: the field offers those that take uploads, and
    // names the servers the images are on.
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

const { $gettext, $ngettext, interpolate, current } = useGettext();
const rightsOptions = useRightsOptions();
const { editingLanguage } = useService();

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

const defaultServer = computed((): ImageServer | null =>
    defaultUploadServer(props.imageServers),
);

const serverOptions = computed((): Option<string>[] => {
    if (props.readOnly) {
        return props.imageServers
            .filter((server) => server.id === props.partnerServerId)
            .map((server) => ({
                value: server.id,
                label: `${server.name} · ${hostOf(server.base_url)}`,
            }));
    }
    return [
        { value: DEFAULT_SERVER, label: defaultLabel.value },
        ...props.imageServers
            .filter(
                (server) =>
                    takesUploads(server) ||
                    server.id === draft.value.imageServer,
            )
            .map((server) => ({
                value: server.id,
                label: serverLabel(server),
            })),
    ];
});

const defaultLabel = computed((): string =>
    defaultServer.value
        ? interpolate($gettext("The default (%{server})"), {
              server: defaultServer.value.name,
          })
        : $gettext("The default (no server takes uploads yet)"),
);

const serverValue = computed((): string | null => {
    if (props.readOnly) {
        return props.partnerServerId;
    }
    return draft.value.imageServer ?? DEFAULT_SERVER;
});

// Where the images are, when they are on more than one server, such as
// "30 images on Local Cantaloupe and 2 on Archive Cantaloupe".
const imagesByServerNote = computed((): string => {
    const counts = new Map<string, number>();
    for (const image of props.images) {
        if (image.image_server) {
            counts.set(
                image.image_server,
                (counts.get(image.image_server) ?? 0) + 1,
            );
        }
    }
    if (counts.size < 2) {
        return "";
    }
    const parts = [...counts.entries()]
        .sort(([, first], [, second]) => second - first)
        .map(([serverId, count], index) => {
            const server =
                props.imageServers.find((each) => each.id === serverId)?.name ??
                $gettext("an unknown server");
            return index === 0
                ? interpolate(
                      $ngettext(
                          "%{count} image on %{server}",
                          "%{count} images on %{server}",
                          count,
                      ),
                      { count, server },
                  )
                : interpolate($gettext("%{count} on %{server}"), {
                      count,
                      server,
                  });
        });
    return new Intl.ListFormat(current, { type: "conjunction" }).format(parts);
});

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
        editingLanguage.value,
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

function serverLabel(server: ImageServer): string {
    if (!takesUploads(server)) {
        return interpolate($gettext("%{server} · takes no uploads"), {
            server: server.name,
        });
    }
    return server.id === defaultServer.value?.id
        ? interpolate($gettext("%{server} · default"), { server: server.name })
        : server.name;
}

function chooseServer(value: string | null): void {
    set("imageServer", value === DEFAULT_SERVER ? null : value);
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
    set(
        "provider",
        providerWith(draft.value.provider, editingLanguage.value, text),
    );
}
</script>

<template>
    <section
        class="service-card"
        :aria-label="$gettext('Service')"
    >
        <div class="card-title">
            <h2>{{ $gettext("Service") }}</h2>
            <LanguageTags
                :values="props.languageValues"
                :can-add="!props.readOnly"
            />
            <!-- Save and Cancel, for an editable service. -->
            <slot name="actions" />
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
                    :placeholder="props.hints.title"
                    :invalid="Boolean(props.errors.label)"
                    :aria-describedby="errorId('label')"
                    :readonly="props.readOnly"
                    @update:model-value="set('title', $event ?? '')"
                />
            </PanelField>
            <PanelField
                class="uploads-field"
                :label="
                    props.readOnly
                        ? $gettext('Image server')
                        : $gettext('Uploads go to')
                "
                :control-id="controlId('image-server')"
                :help="
                    props.readOnly
                        ? $gettext('Where the partner’s images are.')
                        : $gettext('Images already added stay where they are.')
                "
                :note="imagesByServerNote"
                :error="props.errors.image_server"
            >
                <Select
                    :label-id="controlId('image-server')"
                    :aria-labelledby="`${controlId('image-server')}-label`"
                    option-label="label"
                    option-value="value"
                    :options="serverOptions"
                    :model-value="serverValue"
                    :placeholder="$gettext('Not set')"
                    :disabled="props.readOnly"
                    @update:model-value="chooseServer"
                />
            </PanelField>
            <PanelField
                class="wide"
                :label="$gettext('Summary')"
                :control-id="controlId('summary')"
                :help="
                    $gettext(
                        'IIIF “summary”: a sentence or two for the viewer’s information panel. Links allowed. Put dates, numbers and other facts in Other fields.',
                    )
                "
                :error="props.errors.summary"
            >
                <template #tools>
                    <SummaryTools
                        :control-id="controlId('summary')"
                        :text="draft.summary"
                        :disabled="props.readOnly"
                        @edited="set('summary', $event.text)"
                    />
                </template>
                <Textarea
                    :id="controlId('summary')"
                    rows="2"
                    :model-value="draft.summary"
                    :placeholder="props.hints.summary"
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
                :note="
                    $gettext(
                        'Text every IIIF viewer must show with these images, such as a credit line or a condition of use the image owner requires.',
                    )
                "
                :error="props.errors.required_statement"
            >
                <span class="statement">
                    <InputText
                        :id="controlId('statement-label')"
                        :model-value="draft.statementLabel"
                        :placeholder="
                            props.hints.statementLabel ||
                            $gettext('Attribution')
                        "
                        :aria-describedby="errorId('required_statement')"
                        :readonly="props.readOnly"
                        @update:model-value="
                            set('statementLabel', $event ?? '')
                        "
                    />
                    <InputText
                        :model-value="draft.statementValue"
                        :placeholder="
                            props.hints.statementValue ||
                            $gettext('Courtesy of…')
                        "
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

.service-card .fields {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 1.4rem;
}

.service-card .wide,
.service-card .provider {
    grid-column: 1 / -1;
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

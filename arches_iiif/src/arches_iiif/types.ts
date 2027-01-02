// Shapes returned by the arches-iiif API (arches_iiif/api/serializers.py).
// Keep these in step with the serializers; the API tests pin the field names.

// IIIF language map: {"en": ["Ledger"], "none": ["MS 42"]}.
export type LanguageMap = Record<string, string[]>;

export interface RequiredStatement {
    label: LanguageMap;
    value: LanguageMap;
}

export type ViewingDirection =
    "left-to-right" | "right-to-left" | "top-to-bottom" | "bottom-to-top";

export interface Page<Item> {
    count: number;
    next: string | null;
    previous: string | null;
    results: Item[];
}

export interface PageRequest {
    limit?: number;
    offset?: number;
}

export type ImageServerKind = "local" | "partner";

// "online" or "offline" by its last test; "unknown" before the first.
export type ImageServerStatus = "online" | "offline" | "unknown";

// One of a server test's checks, as a code the page words
// (arches_iiif/server_checks.py). A problem means it can't be added.
export interface ServerCheck {
    code: string;
    level: CheckLevel;
    // reachable: how long it took.
    ms?: number;
    // unreachable: why, the HTTP status if any, and how long it waited.
    // private: a partner server on a private network, which isn't allowed.
    reason?: "timeout" | "no_answer" | "status" | "private";
    status?: number | null;
    seconds?: number;
    // image_api: the version and compliance level it declares.
    version?: "2" | "3";
    compliance?: string | null;
}

export interface ImageServer {
    id: string;
    name: string;
    kind: ImageServerKind;
    // What viewers and manifests use.
    base_url: string;
    // How Arches reaches it, if not at base_url.
    internal_url: string;
    api_version: "2" | "3";
    upload_directory: string;
    is_default: boolean;
    // An image to test it with until it has images of its own.
    sample_image: string;
    // Partner servers: who runs it, and who to ask.
    owner: string;
    contact: string;
    last_check: ServerCheck[] | null;
    last_checked_at: string | null;
    status: ImageServerStatus;
    service_count: number;
    image_count: number;
}

export interface ImageServerService {
    id: string;
    label: LanguageMap;
    // Its images on this server.
    image_count: number;
    created_at: string;
}

export type ImageServerChanges = Partial<
    Pick<
        ImageServer,
        | "name"
        | "kind"
        | "base_url"
        | "internal_url"
        | "api_version"
        | "upload_directory"
        | "is_default"
        | "sample_image"
        | "owner"
        | "contact"
    >
>;

// A server to test before adding it: its base URL or one of its images.
export interface ServerCheckInput {
    kind: ImageServerKind;
    url: string;
    internal_url?: string;
    upload_directory?: string;
}

export interface ServerCheckResult {
    base_url: string;
    // The image the address named, or "".
    sample_image: string;
    api_version: "2" | "3" | null;
    checks: ServerCheck[];
    can_add: boolean;
}

// A server Arches' settings name, to suggest adding.
export interface SuggestedServer {
    name: string;
    kind: ImageServerKind;
    base_url: string;
    internal_url: string;
    upload_directory: string;
    api_version: "2" | "3";
    // The setting is core's default, so the server may not exist.
    is_arches_default: boolean;
}

export interface ImageServerSetup {
    can_add: boolean;
    can_change: boolean;
    can_delete: boolean;
    // Null once added, or without the setting.
    suggested: SuggestedServer | null;
}

interface DescriptiveFields {
    label: LanguageMap;
    summary: LanguageMap;
    rights: string;
    required_statement: RequiredStatement | null;
    nav_date: string | null;
    behavior: string[];
}

// A IIIF Agent: who provides the images. Kept as given, so an imported
// logo or seeAlso stays.
// A language Arches has set up (core's Language model).
export interface ArchesLanguage {
    code: string;
    name: string;
}

export type ProviderAgent = Record<string, unknown>;

export interface Service extends DescriptiveFields {
    id: string;
    provider: ProviderAgent[] | null;
    // What a service without its own provider gets: the site's default
    // (ARCHES_IIIF_PROVIDER), or null.
    site_provider: ProviderAgent[] | null;
    // How far viewers may zoom, as a multiple of the image's full size: the
    // site's IIIF_MAX_ZOOM, the same for every service.
    max_zoom: number;
    viewing_direction: ViewingDirection;
    image_server: string | null;
    thumbnail_image: string | null;
    start_image: string | null;
    image_count: number;
    // Top-level sections only.
    section_count: number;
    cover_image_service_url: string | null;
    // The live version, the latest published; null until the first publish.
    published_version: number | null;
    published_at: string | null;
    // Whether edits have been saved since the live version was published.
    has_unpublished_changes: boolean;
    // Core annotations on its images. While there are any, the service
    // can't be deleted.
    annotations: ServiceAnnotations;
    // Where viewers load the live version. They work once it is published.
    manifest_url: string;
    manifest_v2_url: string;
    // A partner's manifest it came from ("" if made here). A linked service
    // follows that manifest and can't be edited here.
    source_url: string;
    is_linked: boolean;
    // The partner manifest's IIIF Presentation version; "" if made here.
    source_version: "" | "2" | "3";
    // Who hosts a partner's service's images; empty if made here.
    source_servers: SourceServer[];
    source_checked_at: string | null;
    // When Check now last found the manifest changed.
    source_updated_at: string | null;
    created_at: string;
    updated_at: string;
}

export interface ServiceAnnotations {
    // Its images that annotations point at.
    image_count: number;
    // The resources those annotations are in.
    resource_count: number;
}

// Where a service's manifest comes from: made here, or a partner's
// (linked or copied).
export type ServiceSource = "hosted" | "remote";
// The library's Status filter: a draft, published with edits waiting,
// published and up to date, or following a partner's manifest.
export type ServiceStatus = "draft" | "waiting" | "current" | "linked";

// The orders of the library and of a server's services. "edited" (most
// recently edited first) is the default.
export type ServiceOrder =
    "edited" | "title" | "title-desc" | "newest" | "oldest" | "images";

// What the library's list is limited to; unset or null for any.
export interface ServiceFilters {
    search?: string;
    source?: ServiceSource | null;
    status?: ServiceStatus | null;
    // An image server's id: the services set to it or with images on it.
    server?: string | null;
    // An ISO date and time: services edited since then.
    editedSince?: string | null;
    order?: ServiceOrder;
}

// What the library can do to many services at once.
export type BulkAction = "publish" | "delete";

// Services by id, or every one the library's filters match less those
// unticked. filters are the library list's query parameters.
export type BulkSelection =
    { ids: string[] } | { filters: Record<string, string>; exclude: string[] };

// Why publishing would skip a service.
export type PublishSkipReason =
    "linked" | "up_to_date" | "no_images" | "no_title";

// What each action would do to a selection. Ids are in the library's
// default order.
export interface BulkSummary {
    count: number;
    publish: {
        ids: string[];
        skipped: Partial<Record<PublishSkipReason, number>>;
    };
    delete: {
        ids: string[];
        drafts: number;
        published: number;
        linked: number;
        // Services with annotated images, which can't be deleted.
        skipped: { annotated: number };
    };
}

// A service a batch couldn't act on, and why. label is empty when the
// service was already gone.
export interface BulkFailure {
    id: string;
    label: LanguageMap;
    reason: string;
}

export interface BulkBatchResult {
    done: string[];
    failed: BulkFailure[];
}

// An image server a partner's service's images are on.
export interface SourceServer {
    id: string;
    name: string;
    kind: ImageServerKind;
    // Who runs it, for a partner's server; "" if not known.
    owner: string;
}

// Link: follow the partner's manifest, read-only here. Copy: editable here.
export type PartnerMode = "link" | "copy";

export interface PartnerPreviewImage {
    image_service_url: string;
    label: LanguageMap;
    width: number | null;
    height: number | null;
}

// A server the partner's images are on. server_id is null if adding the
// service would add it as a partner server.
export interface PartnerPreviewServer {
    base_url: string;
    api_version: "2" | "3";
    image_count: number;
    server_id: string | null;
    kind: ImageServerKind;
    // A partner's server: whether it answered for one of its images, and
    // whether it lets browsers on this site load them (CORS). Null for a
    // server Arches manages, or when it didn't answer.
    answers: boolean | null;
    cors_allowed: boolean | null;
}

// What adding a partner's manifest would give. Nothing is saved.
export interface PartnerPreview extends Pick<
    DescriptiveFields,
    "label" | "summary" | "rights" | "required_statement"
> {
    manifest_url: string;
    presentation_version: "2" | "3";
    // Who hosts the images: the manifest's first provider; "" if none.
    provider: string;
    image_count: number;
    section_count: number;
    // The first few images.
    images: PartnerPreviewImage[];
    servers: PartnerPreviewServer[];
    warnings: string[];
    // Services already made from this manifest.
    existing: { id: string; label: LanguageMap; is_linked: boolean }[];
}

// What an image address gives: its image service's size, or why it can't
// be added (error is "" when it can).
export interface ImageAddressCheck {
    // The image service: the address without info.json or an image request.
    address: string;
    width: number | null;
    height: number | null;
    api_version: "2" | "3" | null;
    error: string;
}

export interface ImageAddressesPreview {
    images: ImageAddressCheck[];
    servers: PartnerPreviewServer[];
}

// Images to add by address, and what every one starts with.
export interface ImageAddressesRequest {
    images: { url: string; label?: LanguageMap }[];
    after_position: number | null;
    rights?: string;
    nav_date?: string;
}

export interface ImageAddressesAdded {
    images: ServiceImage[];
    // The partner servers added for them.
    servers_added: string[];
}

// A canvas of another manifest, to add as an image. One without a IIIF
// image service can't be added.
export interface ManifestCanvas {
    // From 1, in the manifest's order.
    number: number;
    label: LanguageMap;
    image_service_url: string | null;
    width: number | null;
    height: number | null;
}

// Another manifest's canvases, for Add images › From a IIIF manifest.
export interface ManifestImagesPreview {
    manifest_url: string;
    presentation_version: "2" | "3";
    label: LanguageMap;
    provider: string;
    canvases: ManifestCanvas[];
    servers: PartnerPreviewServer[];
}

export interface ManifestImagesAdded {
    images: ServiceImage[];
    warnings: string[];
    // The partner servers added for them.
    servers_added: string[];
}

export interface PartnerServiceCreated extends Service {
    warnings: string[];
}

interface SourceCounts {
    images: number;
    sections: number;
}

// Check now's result: unchanged, or read in again.
export type SourceCheckResult =
    | { changed: false }
    | {
          changed: true;
          before: SourceCounts;
          after: SourceCounts;
          warnings: string[];
      };

// A numbered, frozen copy of a service's manifests. The newest is live.
export interface PublishedVersion {
    id: string;
    number: number;
    note: string;
    // The version it published again, if it was a restore.
    restored_from: number | null;
    // The publisher's name, or null if they are no longer a user.
    published_by: string | null;
    published_at: string;
}

// One version with its manifests, and what restoring it would change for
// viewers: null for the live version.
// A service's manifests in IIIF Presentation 3 and 2.1.
export interface ManifestPreview {
    manifest_v3: Record<string, unknown>;
    manifest_v2: Record<string, unknown>;
}

export interface PublishedVersionDetail
    extends PublishedVersion, ManifestPreview {
    changes_from_live: PublishChange[] | null;
}

export type CheckLevel = "problem" | "warning" | "info" | "passed";

// One of the Publish tab's checks, as a code the tab words. Problems stop
// publishing; warnings don't; notes ("info") say something worth knowing
// that isn't wrong. See arches_iiif/checks.py.
export interface PublishCheck {
    code: string;
    level: CheckLevel;
    // How many images (or other things) it is about.
    count?: number;
    // images_not_responding: how many images were checked, and which failed.
    total?: number;
    image_ids?: string[];
    // images_without_rights: whether those images use the service's rights.
    service_has_rights?: boolean;
}

// One kind of change since the live version: images_added (with count),
// service_changed (with the manifest properties that changed), and so on.
export interface PublishChange {
    code: string;
    count?: number;
    properties?: string[];
}

export interface PublishChanges {
    live_version: number | null;
    // Null for a service never published: everything is new.
    changes: PublishChange[] | null;
}

export interface ServiceBrief {
    id: string;
    label: LanguageMap;
}

// Where a service is in the library's order. Previous and next wrap around,
// and are null when it is the only service.
export interface ServiceNeighbours {
    position: number;
    count: number;
    previous: ServiceBrief | null;
    next: ServiceBrief | null;
}

export type ServiceChanges = Partial<
    Omit<
        Service,
        | "id"
        | "image_count"
        | "cover_image_service_url"
        | "published_version"
        | "published_at"
        | "has_unpublished_changes"
        | "manifest_url"
        | "manifest_v2_url"
        | "site_provider"
        | "max_zoom"
        | "created_at"
        | "updated_at"
    >
>;

export interface ServiceImage extends DescriptiveFields {
    id: string;
    position: number;
    canvas_id: string;
    image_service_url: string;
    image_server: string | null;
    file_name: string;
    width: number;
    height: number;
    created_at: string;
    updated_at: string;
}

export type NewServiceImage = Pick<
    ServiceImage,
    "image_service_url" | "width" | "height"
> &
    Partial<
        Omit<ServiceImage, "id" | "canvas_id" | "created_at" | "updated_at">
    >;

// What an upload starts with. Omit position to add at the end, and
// image_server to use the default image server.
export interface ImageUpload {
    position?: number;
    image_server?: string;
    label?: LanguageMap;
    rights?: string;
    nav_date?: string | null;
}

export type ServiceImageChanges = Partial<
    Omit<
        ServiceImage,
        "id" | "canvas_id" | "image_service_url" | "created_at" | "updated_at"
    >
>;

export interface Section extends DescriptiveFields {
    id: string;
    parent: string | null;
    first_image: string;
    last_image: string;
    first_position: number;
    last_position: number;
    range_id: string;
    linked_resource: string | null;
    // IIIF properties kept from an import, read only.
    extra_properties: Record<string, unknown>;
    created_at: string;
    updated_at: string;
}

export type NewSection = Pick<Section, "first_image" | "last_image"> &
    Partial<Pick<Section, "parent" | "linked_resource">> &
    Partial<DescriptiveFields>;

export type SectionChanges = Partial<NewSection>;

// One section of a tree that replaces all of a service's sections. key
// names it for the sections inside it (their parent); id brings back a
// section with that id, as Undo does.
export interface SectionTreeEntry
    extends
        Partial<DescriptiveFields>,
        Partial<
            Pick<Section, "range_id" | "linked_resource" | "extra_properties">
        > {
    key: string;
    parent: string | null;
    id?: string;
    first_image: string;
    last_image: string;
    field_values?: { definition: string; value: LanguageMap }[];
}

// What happens to the sections inside a deleted section.
export type DeleteSectionChildren = "keep" | "delete";

export interface IndentResult {
    section: Section;
    // True when the section above had to grow to hold this one.
    parent_grew: boolean;
}

export type FieldLevel = "service" | "section" | "image";

export interface FieldDefinition {
    id: string;
    level: FieldLevel;
    label: LanguageMap;
    position: number;
    filled_count: number;
    created_at: string;
    updated_at: string;
}

export interface FieldValue {
    id: string;
    definition: string;
    section: string | null;
    image: string | null;
    value: LanguageMap;
}

// The image or section a value belongs to; neither for service-level fields.
export interface FieldValueTarget {
    image?: string;
    section?: string;
}

export interface FieldValueFilter extends FieldValueTarget {
    definition?: string;
}

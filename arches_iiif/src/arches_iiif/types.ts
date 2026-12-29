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

export interface ImageServer {
    id: string;
    name: string;
    kind: "local" | "partner";
    base_url: string;
    api_version: "2" | "3";
    is_default: boolean;
}

interface DescriptiveFields {
    label: LanguageMap;
    summary: LanguageMap;
    rights: string;
    required_statement: RequiredStatement | null;
    nav_date: string | null;
    behavior: string[];
}

export interface Service extends DescriptiveFields {
    id: string;
    provider: Record<string, unknown>[] | null;
    viewing_direction: ViewingDirection;
    image_server: string | null;
    thumbnail_image: string | null;
    start_image: string | null;
    image_count: number;
    cover_image_service_url: string | null;
    created_at: string;
    updated_at: string;
}

export type ServiceChanges = Partial<
    Omit<
        Service,
        | "id"
        | "image_count"
        | "cover_image_service_url"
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

export type ServiceImageChanges = Partial<
    Omit<
        ServiceImage,
        "id" | "canvas_id" | "image_service_url" | "created_at" | "updated_at"
    >
>;

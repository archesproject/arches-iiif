"""Generate IIIF manifests from a service's tables.

build_v3() writes Presentation 3, the version we edit in; build_v2() writes a
Presentation 2.1 copy for older viewers and for core's iiif_manifests table
(docs/decisions/0003-presentation-3-first.md, 0004-coexist-with-core.md).

Both read the database and return plain dicts, so the caller decides where
they go (an API response, a PublishedVersion row, core's table). Both use the
same canvas and range IDs, so annotations and links work with either.

IDs: a canvas or range keeps the ID it was imported with (canvas_id,
range_id); otherwise it gets one under base_url, the service's public root:

    {base_url}/manifest                  Presentation 3 manifest
    {base_url}/manifest/v2               Presentation 2.1 manifest
    {base_url}/canvas/{image id}         canvas
    {base_url}/canvas/{image id}/page    annotation page (3)
    {base_url}/canvas/{image id}/annotation
    {base_url}/range/{section id}        range
"""

from collections import defaultdict
from datetime import timezone

from django.conf import settings

from arches_iiif.models import (
    FieldDefinition,
    FieldValue,
    ServiceImage,
    ViewingDirection,
)
from arches_iiif.providers import provider_of, with_ids

PRESENTATION_3_CONTEXT = "http://iiif.io/api/presentation/3/context.json"
PRESENTATION_2_CONTEXT = "http://iiif.io/api/presentation/2/context.json"
IMAGE_2_CONTEXT = "http://iiif.io/api/image/2/context.json"
IMAGE_3_CONTEXT = "http://iiif.io/api/image/3/context.json"
IMAGE_2_LEVEL_2 = "http://iiif.io/api/image/2/level2.json"

THUMBNAIL_SIZE = "!300,300"
IMAGE_FORMAT = "image/jpeg"

# Presentation 2.1 viewingHint values that have a Presentation 3 behavior of
# the same name. Other behaviors have no 2.1 equivalent and are dropped.
V2_VIEWING_HINTS = ("individuals", "paged", "continuous", "non-paged", "facing-pages")


class ServiceData:
    """Everything one manifest needs, read in a fixed number of queries."""

    def __init__(self, service, base_url):
        self.service = service
        self.base_url = base_url.rstrip("/")
        self.images = list(service.images.select_related("image_server"))
        self.position_index = {
            image.position: index for index, image in enumerate(self.images)
        }

        sections = list(
            service.sections.select_related("first_image", "last_image").order_by(
                "first_image__position", "-last_image__position", "created_at"
            )
        )
        self.children = defaultdict(list)
        for section in sections:
            self.children[section.parent_id].append(section)

        self.metadata = defaultdict(list)
        values = (
            FieldValue.objects.filter(definition__service=service)
            .select_related("definition")
            .order_by("definition__position")
        )
        for value in values:
            level = value.definition.level
            target = {
                FieldDefinition.Level.SERVICE: None,
                FieldDefinition.Level.SECTION: value.section_id,
                FieldDefinition.Level.IMAGE: value.image_id,
            }[level]
            self.metadata[(level, target)].append(value)

    def manifest_id(self, version=3):
        return f"{self.base_url}/manifest" + ("/v2" if version == 2 else "")

    def canvas_id(self, image):
        return image.canvas_id or f"{self.base_url}/canvas/{image.pk}"

    def range_id(self, section):
        return section.range_id or f"{self.base_url}/range/{section.pk}"

    def annotation_id(self, image):
        return f"{self.base_url}/canvas/{image.pk}/annotation"

    def images_in(self, section):
        start = self.position_index[section.first_image.position]
        end = self.position_index[section.last_image.position]
        return self.images[start : end + 1]

    def range_members(self, section):
        """The section's contents in order: child sections and loose images.

        Each child section appears where it starts; images already inside a
        child section that came before them are not repeated.
        """
        children = iter(self.children[section.pk])
        child = next(children, None)
        covered_until = 0
        for image in self.images_in(section):
            while child is not None and child.first_image.position == image.position:
                yield child
                covered_until = max(covered_until, child.last_image.position)
                child = next(children, None)
            if image.position > covered_until:
                yield image

    def field_values(self, level, target=None):
        return self.metadata[(level, target)]

    def cover_image(self):
        if self.service.thumbnail_image_id is not None:
            return self.service.thumbnail_image
        return self.images[0] if self.images else None


def api_version(image):
    """The image's Image API major version: its server's, else read from its URL."""
    if image.image_server is not None:
        return image.image_server.api_version
    return "2" if "/iiif/2/" in image.image_service_url else "3"


def image_url(image, size):
    return f"{image.image_service_url.rstrip('/')}/full/{size}/0/default.jpg"


def full_size(image):
    # "max" is Image API 3's name for the full size; Image API 2 servers
    # are only required to understand "full".
    return "full" if api_version(image) == "2" else "max"


def iso_date(value):
    return value.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


# --- Presentation 3 -------------------------------------------------------


def has_text(value):
    return any(strings for strings in value.values())


def language_map(value, fallback=""):
    """Drop languages with no strings; IIIF wants at least one per language."""
    cleaned = {language: strings for language, strings in value.items() if strings}
    return cleaned or {"none": [fallback]}


def v3_image_service(image):
    if api_version(image) == "2":
        return {
            "@id": image.image_service_url,
            "@type": "ImageService2",
            "profile": "level2",
        }
    return {"id": image.image_service_url, "type": "ImageService3", "profile": "level2"}


def v3_thumbnail(image):
    return [
        {
            "id": image_url(image, THUMBNAIL_SIZE),
            "type": "Image",
            "format": IMAGE_FORMAT,
            "service": [v3_image_service(image)],
        }
    ]


def v3_metadata(values):
    return [
        {
            "label": language_map(value.definition.label),
            "value": language_map(value.value),
        }
        for value in values
        if has_text(value.value)
    ]


def v3_descriptive(described, metadata):
    """The descriptive properties services, sections and images share."""
    properties = {}
    if has_text(described.summary):
        properties["summary"] = language_map(described.summary)
    if metadata:
        properties["metadata"] = metadata
    if described.required_statement:
        properties["requiredStatement"] = {
            "label": language_map(described.required_statement["label"]),
            "value": language_map(described.required_statement["value"]),
        }
    if described.rights:
        properties["rights"] = described.rights
    if described.nav_date:
        properties["navDate"] = iso_date(described.nav_date)
    if described.behavior:
        properties["behavior"] = described.behavior
    return properties


def with_extra(properties, described):
    """Add imported properties we don't model, after ours. Ours win on a clash."""
    extra = described.extra_properties
    return {**properties, **{key: extra[key] for key in extra if key not in properties}}


def v3_canvas(image, data):
    canvas_id = data.canvas_id(image)
    canvas = {
        "id": canvas_id,
        "type": "Canvas",
        "label": language_map(image.label, fallback=str(image.position)),
        "width": image.width,
        "height": image.height,
        **v3_descriptive(
            image,
            v3_metadata(data.field_values(FieldDefinition.Level.IMAGE, image.pk)),
        ),
        "thumbnail": v3_thumbnail(image),
        "items": [
            {
                "id": f"{data.base_url}/canvas/{image.pk}/page",
                "type": "AnnotationPage",
                "items": [
                    {
                        "id": data.annotation_id(image),
                        "type": "Annotation",
                        "motivation": "painting",
                        "body": {
                            "id": image_url(image, full_size(image)),
                            "type": "Image",
                            "format": IMAGE_FORMAT,
                            "width": image.width,
                            "height": image.height,
                            "service": [v3_image_service(image)],
                        },
                        "target": canvas_id,
                    }
                ],
            }
        ],
    }
    return with_extra(canvas, image)


def v3_range(section, data):
    items = []
    for member in data.range_members(section):
        if isinstance(member, ServiceImage):
            items.append({"id": data.canvas_id(member), "type": "Canvas"})
        else:
            items.append(v3_range(member, data))
    properties = {
        "id": data.range_id(section),
        "type": "Range",
        "label": language_map(section.label),
        **v3_descriptive(
            section,
            v3_metadata(data.field_values(FieldDefinition.Level.SECTION, section.pk)),
        ),
        "items": items,
    }
    return with_extra(properties, section)


def build_v3(service, base_url):
    """The service as a IIIF Presentation 3 manifest."""
    data = ServiceData(service, base_url)
    manifest = {
        "@context": PRESENTATION_3_CONTEXT,
        "id": data.manifest_id(),
        "type": "Manifest",
        "label": language_map(service.label),
        **v3_descriptive(
            service, v3_metadata(data.field_values(FieldDefinition.Level.SERVICE))
        ),
    }
    if service.viewing_direction != ViewingDirection.LEFT_TO_RIGHT:
        manifest["viewingDirection"] = service.viewing_direction
    provider = provider_of(service)
    if provider:
        manifest["provider"] = with_ids(provider, base_url)
    cover = data.cover_image()
    if cover is not None:
        manifest["thumbnail"] = v3_thumbnail(cover)
    if service.start_image_id is not None:
        manifest["start"] = {
            "id": data.canvas_id(service.start_image),
            "type": "Canvas",
        }
    manifest["items"] = [v3_canvas(image, data) for image in data.images]
    structures = [v3_range(section, data) for section in data.children[None]]
    if structures:
        manifest["structures"] = structures
    return with_extra(manifest, service)


# --- Presentation 2.1 -----------------------------------------------------


def plain(value, language):
    """One string from a language map, for Presentation 2.1.

    Uses the requested language, then "none" (no language), then the first
    language present. Several strings in that language are joined with "; ".
    """
    cleaned = {key: strings for key, strings in value.items() if strings}
    for key in (language, "none"):
        if key in cleaned:
            return "; ".join(cleaned[key])
    return "; ".join(next(iter(cleaned.values()), []))


def v2_image_service(image):
    if api_version(image) == "2":
        return {
            "@context": IMAGE_2_CONTEXT,
            "@id": image.image_service_url,
            "profile": IMAGE_2_LEVEL_2,
        }
    return {
        "@context": IMAGE_3_CONTEXT,
        "@id": image.image_service_url,
        "profile": "level2",
    }


def v2_thumbnail(image):
    return {
        "@id": image_url(image, THUMBNAIL_SIZE),
        "service": v2_image_service(image),
    }


def v2_descriptive(described, values, language):
    properties = {}
    if plain(described.summary, language):
        properties["description"] = plain(described.summary, language)
    metadata = [
        {
            "label": plain(value.definition.label, language),
            "value": plain(value.value, language),
        }
        for value in values
        if plain(value.value, language)
    ]
    if metadata:
        properties["metadata"] = metadata
    if described.required_statement:
        properties["attribution"] = plain(
            described.required_statement["value"], language
        )
    if described.rights:
        properties["license"] = described.rights
    if described.nav_date:
        properties["navDate"] = iso_date(described.nav_date)
    hints = [hint for hint in described.behavior if hint in V2_VIEWING_HINTS]
    if hints:
        properties["viewingHint"] = hints[0]
    return properties


def v2_canvas(image, data, language):
    canvas_id = data.canvas_id(image)
    return {
        "@id": canvas_id,
        "@type": "sc:Canvas",
        "label": plain(image.label, language) or str(image.position),
        "width": image.width,
        "height": image.height,
        **v2_descriptive(
            image, data.field_values(FieldDefinition.Level.IMAGE, image.pk), language
        ),
        "thumbnail": v2_thumbnail(image),
        "images": [
            {
                "@id": data.annotation_id(image),
                "@type": "oa:Annotation",
                "motivation": "sc:painting",
                "on": canvas_id,
                # Core's annotations find an image by resource.service["@id"].
                "resource": {
                    "@id": image_url(image, full_size(image)),
                    "@type": "dctypes:Image",
                    "format": IMAGE_FORMAT,
                    "width": image.width,
                    "height": image.height,
                    "service": v2_image_service(image),
                },
            }
        ],
    }


def v2_ranges(section, data, language):
    """The section and every section inside it, as a flat list of 2.1 ranges."""
    children = data.children[section.pk]
    entry = {
        "@id": data.range_id(section),
        "@type": "sc:Range",
        "label": plain(section.label, language),
        **v2_descriptive(
            section,
            data.field_values(FieldDefinition.Level.SECTION, section.pk),
            language,
        ),
    }
    if children:
        entry["ranges"] = [data.range_id(child) for child in children]
    entry["canvases"] = [data.canvas_id(image) for image in data.images_in(section)]
    ranges = [entry]
    for child in children:
        ranges.extend(v2_ranges(child, data, language))
    return ranges


def build_v2(service, base_url, language=None):
    """The service as a IIIF Presentation 2.1 manifest, in one language.

    Presentation 2.1 labels are plain strings, so each language map gives
    up one string (see plain()). language defaults to the site's language.
    """
    language = language or settings.LANGUAGE_CODE
    data = ServiceData(service, base_url)
    manifest = {
        "@context": PRESENTATION_2_CONTEXT,
        "@id": data.manifest_id(2),
        "@type": "sc:Manifest",
        "label": plain(service.label, language),
        **v2_descriptive(
            service, data.field_values(FieldDefinition.Level.SERVICE), language
        ),
    }
    if service.viewing_direction != ViewingDirection.LEFT_TO_RIGHT:
        manifest["viewingDirection"] = service.viewing_direction
    cover = data.cover_image()
    if cover is not None:
        manifest["thumbnail"] = v2_thumbnail(cover)
    sequence = {
        "@id": f"{data.base_url}/sequence/normal",
        "@type": "sc:Sequence",
        "canvases": [v2_canvas(image, data, language) for image in data.images],
    }
    if service.start_image_id is not None:
        sequence["startCanvas"] = data.canvas_id(service.start_image)
    manifest["sequences"] = [sequence]
    structures = [
        entry
        for section in data.children[None]
        for entry in v2_ranges(section, data, language)
    ]
    if structures:
        manifest["structures"] = structures
    return manifest

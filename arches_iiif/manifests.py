"""Generate IIIF manifests from a service's tables.

build_v3() writes Presentation 3, the version we edit in
(docs/decisions/0003-presentation-3-first.md).

It reads the database and returns a plain dict, so the caller decides where
it goes (an API response, a PublishedVersion row).

IDs: a canvas or range keeps the ID it was imported with (canvas_id,
range_id); otherwise it gets one under base_url, the service's public root:

    {base_url}/manifest                  Presentation 3 manifest
    {base_url}/canvas/{image id}         canvas
    {base_url}/canvas/{image id}/page    annotation page (3)
    {base_url}/canvas/{image id}/annotation
    {base_url}/range/{section id}        range
"""

from collections import defaultdict
from datetime import timezone

from arches_iiif.models import (
    FieldDefinition,
    FieldValue,
    ServiceImage,
    ViewingDirection,
)

PRESENTATION_3_CONTEXT = "http://iiif.io/api/presentation/3/context.json"

THUMBNAIL_SIZE = "!300,300"
IMAGE_FORMAT = "image/jpeg"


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

    def manifest_id(self):
        return f"{self.base_url}/manifest"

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
    if service.provider:
        manifest["provider"] = service.provider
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

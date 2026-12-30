"""Read a IIIF Presentation 3 manifest into a service.

The Presentation 2.1 reader (importer.ManifestReader) does the writing; this
reads 3's names for the same things. Properties we don't model are kept in
extra_properties, so the manifests we build give them back.
"""

from datetime import timezone as datetime_timezone

from django.conf import settings
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from django.utils.translation import gettext as _

from arches_iiif.importer import ManifestReader, as_list, image_service_of
from arches_iiif.models import FieldDefinition
from arches_iiif.validators import KNOWN_BEHAVIORS

# What we read from a manifest and a canvas; anything else is kept as it is.
MANIFEST_PROPERTIES = {
    "@context",
    "id",
    "type",
    "label",
    "summary",
    "metadata",
    "requiredStatement",
    "rights",
    "navDate",
    "behavior",
    "viewingDirection",
    "provider",
    "thumbnail",
    "start",
    "items",
    "structures",
}
CANVAS_PROPERTIES = {
    "id",
    "type",
    "label",
    "summary",
    "metadata",
    "requiredStatement",
    "rights",
    "navDate",
    "behavior",
    "width",
    "height",
    "duration",
    "thumbnail",
    "items",
}


def language_map(value):
    """A Presentation 3 language map, keeping only text.

    Some manifests use a plain string where a map belongs; it has no language.
    """
    if isinstance(value, str):
        return {"none": [value]} if value else {}
    if not isinstance(value, dict):
        return {}
    result = {}
    for language, strings in value.items():
        texts = [
            str(text)
            for text in as_list(strings)
            if isinstance(text, (str, int, float)) and str(text) != ""
        ]
        if isinstance(language, str) and language and texts:
            result[language] = texts
    return result


def reference_id(value):
    """The ID a reference points at: a resource, or a SpecificResource's source."""
    if isinstance(value, str):
        return value
    if isinstance(value, dict):
        if value.get("type") == "SpecificResource":
            return reference_id(value.get("source"))
        return value.get("id")
    return None


def first(value):
    found = as_list(value)
    return found[0] if found else None


class V3Reader(ManifestReader):
    ID_KEY = "id"

    def text(self, value):
        return language_map(value)

    def canvases(self):
        return [
            item
            for item in as_list(self.manifest.get("items"))
            if isinstance(item, dict) and item.get("type") == "Canvas"
        ]

    def image_services(self):
        return [self.canvas_service(canvas)[:2] for canvas in self.canvases()]

    def canvas_service(self, canvas):
        """(URL, Image API version, number of images) for a canvas."""
        paintings = [
            annotation
            for page in as_list(canvas.get("items"))
            if isinstance(page, dict)
            for annotation in as_list(page.get("items"))
            if isinstance(annotation, dict)
            and annotation.get("motivation", "painting") == "painting"
        ]
        if not paintings:
            return None, None, 0
        body = first(paintings[0].get("body")) or {}
        if body.get("type") == "Choice":
            # Alternative images (such as infrared): the first is the default.
            body = first(body.get("items")) or {}
        url, version = image_service_of(body.get("service"))
        return url, version, len(paintings)

    def behaviors(self, names):
        known = [name for name in as_list(names) if name in KNOWN_BEHAVIORS]
        for name in as_list(names):
            if name not in KNOWN_BEHAVIORS:
                self.warn(
                    _("The behavior %(name)s isn't one Arches knows; dropped.")
                    % {"name": name}
                )
        return known

    def required_statement(self, value):
        if not isinstance(value, dict):
            return None
        statement = self.text(value.get("value"))
        if not statement:
            return None
        return {"label": self.text(value.get("label")), "value": statement}

    def nav_date(self, value, where):
        if not value:
            return None
        parsed = parse_datetime(str(value)) if isinstance(value, str) else None
        if parsed is None:
            self.warn(
                _("%(where)s has a navDate that isn't a date; it was not imported.")
                % {"where": where}
            )
            return None
        if settings.USE_TZ and timezone.is_naive(parsed):
            return timezone.make_aware(parsed, datetime_timezone.utc)
        if not settings.USE_TZ and timezone.is_aware(parsed):
            return timezone.make_naive(parsed, datetime_timezone.utc)
        return parsed

    def extra(self, resource, read):
        return {key: value for key, value in resource.items() if key not in read}

    def describe_service(self, service):
        manifest = self.manifest
        where = _("The manifest")
        service.label = self.text(manifest.get("label")) or self.text(
            self.fallback_label
        )
        service.summary = self.text(manifest.get("summary"))
        service.required_statement = self.required_statement(
            manifest.get("requiredStatement")
        )
        service.rights = self.rights(manifest.get("rights"), where)
        if manifest.get("viewingDirection"):
            service.viewing_direction = manifest["viewingDirection"]
        service.behavior = self.behaviors(manifest.get("behavior"))
        service.nav_date = self.nav_date(manifest.get("navDate"), where)
        service.provider = manifest.get("provider") or None
        service.extra_properties = self.extra(manifest, MANIFEST_PROPERTIES)

    def image_fields(self, canvas, number):
        where = _("Canvas %(number)s") % {"number": number}
        return {
            "label": self.text(canvas.get("label")),
            "summary": self.text(canvas.get("summary")),
            "required_statement": self.required_statement(
                canvas.get("requiredStatement")
            ),
            "rights": self.rights(canvas.get("rights"), where),
            "nav_date": self.nav_date(canvas.get("navDate"), where),
            "behavior": self.behaviors(canvas.get("behavior")),
            "extra_properties": self.extra(canvas, CANVAS_PROPERTIES),
        }

    def add_contents(self, service):
        manifest = self.manifest
        self.add_metadata(FieldDefinition.Level.SERVICE, manifest.get("metadata"))
        self.add_images(service, self.canvases())
        self.add_sections(service, self.ranges())
        service.start_image = self.images_by_canvas.get(
            reference_id(manifest.get("start"))
        )
        service.thumbnail_image = self.cover()
        service.save(update_fields=["start_image", "thumbnail_image"])

    def cover(self):
        """The image the manifest's thumbnail comes from, if it is one of ours."""
        thumbnail = first(self.manifest.get("thumbnail"))
        if not isinstance(thumbnail, dict):
            return None
        url, _version = image_service_of(thumbnail.get("service"))
        for image in self.images_by_canvas.values():
            if url and image.image_service_url == url:
                return image
        return None

    def ranges(self):
        """The structures as Presentation 2.1 ranges, for add_sections.

        A range's items are canvases (or parts of them) and ranges. A range
        may be given in full once and referred to by ID elsewhere.
        """
        found = {}

        def visit(entry):
            if not isinstance(entry, dict) or entry.get("type") != "Range":
                return
            range_id = entry.get("id")
            if not range_id:
                return
            items = [
                item for item in as_list(entry.get("items")) if isinstance(item, dict)
            ]
            children = [item for item in items if item.get("type") == "Range"]
            if "items" in entry or range_id not in found:
                found[range_id] = {
                    "@id": range_id,
                    "label": entry.get("label"),
                    "description": entry.get("summary"),
                    "metadata": entry.get("metadata"),
                    "canvases": [
                        reference_id(item)
                        for item in items
                        if item.get("type") in ("Canvas", "SpecificResource")
                        and reference_id(item)
                    ],
                    "ranges": [child["id"] for child in children if child.get("id")],
                }
            for child in children:
                visit(child)

        for entry in as_list(self.manifest.get("structures")):
            visit(entry)
        return list(found.values())

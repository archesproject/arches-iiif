"""Copy core's manifests (iiif_manifests) into arches-iiif's tables.

See docs/decisions/0004-coexist-with-core.md and docs/importer.md. Each row
becomes a Service with the same ID as the row's globalid, linked to the row.
Canvas IDs, image service IDs and range IDs are kept, so core's annotations
(which find an image by its image service ID) keep matching.

A service remembers a hash of the manifest it was imported from. Running the
import again skips rows that haven't changed, reports rows changed in core
since, and replaces those only when asked to (update=True).
"""

import hashlib
import json
from dataclasses import dataclass, field

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils.translation import gettext as _

from arches.app.models.models import IIIFManifest

from arches_iiif.models import (
    FieldDefinition,
    FieldValue,
    ImageServer,
    Section,
    Service,
    ServiceImage,
)
from arches_iiif.validators import KNOWN_BEHAVIORS


class Status:
    NEW = "new"
    UNCHANGED = "unchanged"
    CHANGED = "changed in core"
    UPDATED = "updated"
    SKIPPED = "skipped"


@dataclass
class RowReport:
    """What happened (or would happen) to one iiif_manifests row."""

    core_id: str
    label: str
    status: str = ""
    images: int = 0
    sections: int = 0
    warnings: list = field(default_factory=list)


class NotImportable(Exception):
    pass


def manifest_hash(manifest):
    return hashlib.sha256(
        json.dumps(manifest, sort_keys=True).encode("utf-8")
    ).hexdigest()


def as_list(value):
    if value is None:
        return []
    return value if isinstance(value, list) else [value]


def language_map(value, language):
    """A Presentation 2.1 value as a IIIF language map.

    2.1 values are plain strings, {"@value", "@language"} objects or lists
    of either. Plain strings are taken to be in the site's language.
    """
    result = {}
    for item in as_list(value):
        if isinstance(item, dict):
            text, key = item.get("@value", ""), item.get("@language") or language
        else:
            text, key = str(item), language
        if text != "":
            result.setdefault(key, []).append(text)
    return result


def image_service_of(service):
    """The ID and Image API version of an image service, as either version
    writes it: a dict or a list of them, with id or @id."""
    for entry in as_list(service):
        if not isinstance(entry, dict):
            continue
        url = entry.get("id") or entry.get("@id")
        if not url:
            continue
        kind = str(entry.get("type") or entry.get("@type") or "")
        context = str(entry.get("@context") or "")
        version = "3" if kind == "ImageService3" or "image/3" in context else "2"
        return url, version
    return None, None


class ManifestReader:
    """Builds a service's contents from a Presentation 2.1 manifest. Writes as
    it goes, so callers wrap it in a transaction. Used for core's rows and
    for partners' 2.1 manifests; V3Reader reads Presentation 3."""

    # The key resources' IDs are under.
    ID_KEY = "@id"

    def __init__(self, manifest, report, language, fallback_label=None):
        self.manifest = manifest
        self.report = report
        self.language = language
        self.fallback_label = fallback_label
        self.load_servers()
        self.images_by_canvas = {}
        self.definitions = {}
        self.service_id = None

    def load_servers(self):
        """The servers images are matched to, longest base URL first."""
        self.servers = sorted(
            ImageServer.objects.all(), key=lambda server: -len(server.base_url)
        )

    def warn(self, message):
        self.report.warnings.append(message)

    def text(self, value):
        return language_map(value, self.language)

    def run(self, service):
        self.service_id = service.pk
        self.describe_service(service)
        service.full_clean(exclude=["thumbnail_image", "start_image"])
        service.save()
        self.add_contents(service)

    def canvases(self):
        return [
            canvas
            for canvas in as_list(self.manifest["sequences"][0].get("canvases"))
            if isinstance(canvas, dict)
        ]

    def image_services(self):
        """The image service URL and Image API version of each canvas."""
        return [self.canvas_service(canvas)[:2] for canvas in self.canvases()]

    def canvas_service(self, canvas):
        """(URL, Image API version, number of images) for a 2.1 canvas."""
        images = canvas.get("images") or []
        if not images:
            return None, None, 0
        url, version = image_service_of(images[0].get("resource", {}).get("service"))
        return url, version, len(images)

    def describe_service(self, service):
        manifest = self.manifest
        service.label = self.text(manifest.get("label")) or self.text(
            self.fallback_label
        )
        service.summary = self.text(manifest.get("description"))
        attribution = self.text(manifest.get("attribution"))
        service.required_statement = (
            {"label": self.text(_("Attribution")), "value": attribution}
            if attribution
            else None
        )
        service.rights = self.rights(manifest.get("license"), _("The manifest"))
        if manifest.get("viewingDirection"):
            service.viewing_direction = manifest["viewingDirection"]
        service.behavior = self.behaviors(manifest.get("viewingHint"))
        if manifest.get("logo"):
            self.warn(_("The manifest's logo was not imported."))

    def add_contents(self, service):
        manifest = self.manifest
        self.add_metadata(FieldDefinition.Level.SERVICE, manifest.get("metadata"))
        sequence = manifest["sequences"][0]
        self.add_images(service, self.canvases())
        self.add_sections(service, manifest.get("structures", []))

        start = self.images_by_canvas.get(sequence.get("startCanvas"))
        service.start_image = start
        service.save(update_fields=["start_image"])

    def behaviors(self, hints):
        known = [hint for hint in as_list(hints) if hint in KNOWN_BEHAVIORS]
        for hint in as_list(hints):
            if hint not in KNOWN_BEHAVIORS:
                self.warn(
                    _("The viewing hint %(hint)s has no IIIF 3 behavior; dropped.")
                    % {"hint": hint}
                )
        return known

    def rights(self, license, where):
        values = [value for value in as_list(license) if value not in ("", "TBD")]
        if not values:
            return ""
        try:
            ServiceImage._meta.get_field("rights").run_validators(values[0])
        except ValidationError:
            self.warn(
                _("%(where)s has a license that isn't a URL; it was not imported.")
                % {"where": where}
            )
            return ""
        return values[0]

    def server_for(self, url):
        for server in self.servers:
            if url.startswith(server.base_url):
                return server, url[len(server.base_url) :].lstrip("/")
        return None, ""

    def add_images(self, service, canvases):
        position = 0
        for number, canvas in enumerate(canvases, start=1):
            if self.add_image(service, canvas, number, position + 1):
                position += 1
        self.report.images = position

    def add_image(self, service, canvas, number, position, keep_canvas_id=True):
        """The canvas as an image at the position; None (with a warning) if
        it has no image service. A canvas added to another manifest's
        service gets a new ID there (keep_canvas_id False)."""
        service_url, _version, image_count = self.canvas_service(canvas)
        if not service_url:
            self.warn(
                _("Canvas %(number)s has no IIIF image service; not imported.")
                % {"number": number}
            )
            return None
        if image_count > 1:
            self.warn(
                _("Canvas %(number)s has more than one image; kept the first.")
                % {"number": number}
            )
        server, file_name = self.server_for(service_url)
        image = ServiceImage.objects.create(
            service=service,
            position=position,
            canvas_id=canvas.get(self.ID_KEY, "") if keep_canvas_id else "",
            image_service_url=service_url,
            image_server=server,
            file_name=file_name,
            width=canvas["width"],
            height=canvas["height"],
            **self.image_fields(canvas, number),
        )
        if keep_canvas_id:
            self.images_by_canvas[image.canvas_id] = image
        self.add_metadata(
            FieldDefinition.Level.IMAGE, canvas.get("metadata"), image=image
        )
        return image

    def image_fields(self, canvas, number):
        """A canvas's descriptive fields."""
        return {
            "label": self.text(canvas.get("label")),
            "summary": self.text(canvas.get("description")),
            "rights": self.rights(
                canvas.get("license"), _("Canvas %(number)s") % {"number": number}
            ),
        }

    def add_metadata(self, level, metadata, section=None, image=None):
        for entry in as_list(metadata):
            label = self.text(entry.get("label"))
            value = self.text(entry.get("value"))
            if not label or not value:
                continue
            key = (level, json.dumps(label, sort_keys=True))
            if key not in self.definitions:
                self.definitions[key] = FieldDefinition.objects.create(
                    service_id=self.service_id,
                    level=level,
                    label=label,
                    position=self.next_field_position(level),
                )
            FieldValue.objects.update_or_create(
                definition=self.definitions[key],
                section=section,
                image=image,
                defaults={"value": value},
            )

    def next_field_position(self, level):
        return (
            max(
                (
                    definition.position
                    for key, definition in self.definitions.items()
                    if key[0] == level
                ),
                default=0,
            )
            + 1
        )

    def add_sections(self, service, ranges):
        """Ranges become sections running from their first to their last canvas.

        A range's children come from its "ranges" and "members" lists or from
        the children's "within"; a range listed by two parents goes in the
        first. A range covers its own canvases and its
        children's, so a child always fits inside its parent.
        """
        ranges = [entry for entry in ranges if entry.get("@id")]
        by_id = {entry["@id"]: entry for entry in ranges}
        parent_of = {}
        for entry in ranges:
            for member in as_list(entry.get("members")):
                if member.get("@type") == "sc:Range":
                    parent_of.setdefault(member["@id"], entry["@id"])
            for child_id in as_list(entry.get("ranges")):
                parent_of.setdefault(child_id, entry["@id"])
        for entry in ranges:
            for within in as_list(entry.get("within")):
                if within in by_id:
                    parent_of.setdefault(entry["@id"], within)

        children = {}
        for child_id, parent_id in parent_of.items():
            if child_id in by_id and parent_id in by_id:
                children.setdefault(parent_id, []).append(child_id)

        # Each range has at most one parent, so walking down from a top-level
        # range can't loop; ranges in a loop are never reached (warned below).
        def positions(range_id):
            entry = by_id[range_id]
            canvas_ids = as_list(entry.get("canvases")) + [
                member["@id"]
                for member in as_list(entry.get("members"))
                if member.get("@type") == "sc:Canvas"
            ]
            found = {
                self.images_by_canvas[canvas_id].position
                for canvas_id in canvas_ids
                if canvas_id in self.images_by_canvas
            }
            for child_id in children.get(range_id, []):
                found |= positions(child_id)
            return found

        images_by_position = {
            image.position: image for image in self.images_by_canvas.values()
        }
        created = {}
        reached = set()

        def create(range_id, parent):
            reached.add(range_id)
            entry = by_id[range_id]
            covered = positions(range_id)
            label = self.text(entry.get("label"))
            if not covered:
                self.warn(
                    _("Range %(id)s has no imported canvases; not imported.")
                    % {"id": range_id}
                )
                # Its children are empty too (they're part of its span).
                for child_id in children.get(range_id, []):
                    create(child_id, None)
                return
            first, last = min(covered), max(covered)
            if len(covered) != last - first + 1:
                self.warn(
                    _(
                        "Range %(id)s skips some canvases; imported as one run "
                        "from image %(first)s to %(last)s."
                    )
                    % {"id": range_id, "first": first, "last": last}
                )
            section = Section.objects.create(
                service=service,
                parent=parent,
                label=label,
                summary=self.text(entry.get("description")),
                first_image=images_by_position[first],
                last_image=images_by_position[last],
                range_id=range_id,
            )
            created[range_id] = section
            self.add_metadata(
                FieldDefinition.Level.SECTION, entry.get("metadata"), section=section
            )
            for child_id in children.get(range_id, []):
                create(child_id, section)

        for range_id in by_id:
            if range_id not in parent_of:
                create(range_id, None)
        for range_id in by_id:
            if range_id not in reached:
                # Not reachable from a top-level range: a loop of "within"/"ranges".
                self.warn(
                    _("Range %(id)s is inside itself; not imported.") % {"id": range_id}
                )
        self.report.sections = len(created)


class RowImporter(ManifestReader):
    """Builds one service from one of core's iiif_manifests rows."""

    def __init__(self, row, report, language):
        super().__init__(row.manifest, report, language, fallback_label=row.label)
        self.row = row

    def describe_service(self, service):
        super().describe_service(service)
        service.core_manifest = self.row
        service.core_manifest_hash = manifest_hash(self.manifest)


def check_importable(manifest):
    if not isinstance(manifest, dict):
        raise NotImportable(_("The row has no manifest."))
    if "sequences" not in manifest:
        raise NotImportable(_("Not a IIIF Presentation 2 manifest."))
    if not manifest["sequences"]:
        raise NotImportable(_("The manifest has no sequence."))


def import_row(row, update=False, language=None):
    """Import one row. Writes; wrap in a transaction to try it out."""
    report = RowReport(core_id=str(row.globalid), label=row.label)
    try:
        check_importable(row.manifest)
    except NotImportable as reason:
        report.status = Status.SKIPPED
        report.warnings.append(str(reason))
        return report

    existing = Service.objects.filter(pk=row.globalid).first()
    if existing is not None:
        report.images = existing.images.count()
        report.sections = existing.sections.count()
        if existing.core_manifest_hash == manifest_hash(row.manifest):
            report.status = Status.UNCHANGED
            return report
        if not update:
            report.status = Status.CHANGED
            report.warnings.append(
                _(
                    "Changed in core since it was imported. Import with update "
                    "to replace the service; edits made in arches-iiif are lost."
                )
            )
            return report
        report.status = Status.UPDATED
        service = existing
    else:
        report.status = Status.NEW
        service = Service(pk=row.globalid)

    try:
        with transaction.atomic():
            if report.status == Status.UPDATED:
                replace_contents(service)
            RowImporter(row, report, language or settings.LANGUAGE_CODE).run(service)
    except (KeyError, TypeError, AttributeError, ValidationError) as error:
        report.status = Status.SKIPPED
        report.images = report.sections = 0
        report.warnings.append(
            _("Could not be read: %(error)s") % {"error": describe(error)}
        )
    return report


def describe(error):
    if isinstance(error, KeyError):
        return _("missing %(key)s") % {"key": error.args[0]}
    if isinstance(error, ValidationError):
        return "; ".join(error.messages)
    return str(error)


def replace_contents(service):
    """Remove what a re-import will recreate. Sections first: they hold images."""
    service.thumbnail_image = service.start_image = None
    service.save(update_fields=["thumbnail_image", "start_image"])
    service.sections.all().delete()
    service.field_definitions.all().delete()
    service.images.all().delete()


class DryRun(Exception):
    pass


def import_manifests(rows=None, commit=False, update=False, language=None):
    """Import rows (default: all of iiif_manifests); returns one report per row.

    Without commit, everything is done and then rolled back, so the reports
    show exactly what a real import would do.
    """
    rows = IIIFManifest.objects.order_by("label", "globalid") if rows is None else rows
    reports = []
    try:
        with transaction.atomic():
            for row in rows:
                reports.append(import_row(row, update=update, language=language))
            if not commit:
                raise DryRun
    except DryRun:
        pass
    return reports

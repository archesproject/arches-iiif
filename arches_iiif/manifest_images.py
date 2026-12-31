"""Add images to a service from another IIIF manifest (Add images › From a
IIIF manifest).

The chosen canvases become images of the service, with their labels, rights,
metadata and other descriptive fields; the manifest's own title, fields and
sections aren't read. The images stay on the partner's image server, which is
added as a partner server if Arches doesn't know it. Each new image gets a
canvas ID under this service, so the same canvas can be added twice. See
docs/partner-services.md.
"""

import json

from django.core.exceptions import ValidationError
from django.db import transaction
from django.db.models import F
from django.utils.translation import gettext as _

from arches_iiif import ordering, partners
from arches_iiif.importer import describe
from arches_iiif.models import FieldDefinition, ServiceImage
from arches_iiif.partners import SourceError


def read(text):
    """(manifest address, manifest, reader, version, report)."""
    url, manifest = partners.fetch(text)
    report = partners.ReadReport()
    reader, version = partners.make_reader(manifest, report)
    return url, manifest, reader, version, report


def check(text, origin=None):
    """The manifest's canvases, to choose from. Nothing is saved.

    Every canvas is listed, numbered from 1; one without a IIIF image service
    has a null image_service_url and can't be added. Each partner server is
    asked for one image, as when adding a partner's service.
    """
    url, manifest, reader, version, report = read(text)
    canvases = []
    for number, canvas in enumerate(reader.canvases(), start=1):
        service_url, _api_version, _count = reader.canvas_service(canvas)
        canvases.append(
            {
                "number": number,
                "label": reader.text(canvas.get("label")),
                "image_service_url": service_url,
                "width": canvas.get("width"),
                "height": canvas.get("height"),
            }
        )
    servers = partners.servers_used(reader)
    for entry in servers:
        entry["added"] = False
    return {
        "manifest_url": url,
        "presentation_version": version,
        "label": reader.text(manifest.get("label")),
        "provider": partners.owner_of(manifest),
        "canvases": canvases,
        "servers": [partners.describe_server(entry, origin) for entry in servers],
    }


def chosen_canvases(reader, numbers):
    """[(number, canvas)] for the chosen numbers that have an image."""
    canvases = reader.canvases()
    chosen = [
        (number, canvases[number - 1])
        for number in sorted(set(numbers))
        if 1 <= number <= len(canvases)
    ]
    usable = [
        (number, canvas)
        for number, canvas in chosen
        if reader.canvas_service(canvas)[0]
    ]
    if not usable:
        raise SourceError(
            _("None of the chosen canvases has a IIIF image service to add.")
        )
    return usable


def add(service, text, numbers, after_position=None):
    """Add the chosen canvases (numbers from 1) after the image at
    after_position, or at the end. Returns (images, warnings, servers added).
    """
    _url, manifest, reader, _version, report = read(text)
    usable = chosen_canvases(reader, numbers)
    servers = partners.servers_for(
        reader.canvas_service(canvas)[:2] for _number, canvas in usable
    )
    for entry in servers:
        entry["added"] = False
    try:
        with transaction.atomic():
            partners.add_partner_servers(servers, manifest)
            reader.load_servers()
            locked = ordering.lock_service(service.pk)
            last_position = ordering.image_count(locked)
            start = (
                last_position
                if after_position is None or after_position > last_position
                else after_position
            )
            ServiceImage.objects.filter(service=locked, position__gt=start).update(
                position=F("position") + len(usable)
            )
            reader.service_id = locked.pk
            reader.definitions = {
                (definition.level, json.dumps(definition.label, sort_keys=True)): (
                    definition
                )
                for definition in FieldDefinition.objects.filter(
                    service=locked, level=FieldDefinition.Level.IMAGE
                )
            }
            images = [
                reader.add_image(
                    locked, canvas, number, start + offset, keep_canvas_id=False
                )
                for offset, (number, canvas) in enumerate(usable, start=1)
            ]
    except (KeyError, TypeError, AttributeError, ValidationError) as error:
        raise SourceError(
            _("The manifest couldn't be read: %(error)s") % {"error": describe(error)}
        )
    added = [entry["server"] for entry in servers if entry["added"]]
    return images, report.warnings, added

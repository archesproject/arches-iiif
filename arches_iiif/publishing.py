"""Publish a service: freeze its manifests as a new version, and copy core's.

Publishing builds both manifests (see manifests.py) under the service's
public root, /iiif/services/<id>, and keeps them as a numbered
PublishedVersion. The public manifest addresses serve the latest version, so
edits reach viewers only when they are published.

It also writes the Presentation 2.1 manifest into core's iiif_manifests
table, so core's viewer, annotations and /manifest/<id> keep working (ADR
0004), and remembers that copy's hash, so a re-import doesn't see it as
changed in core.
"""

from django.conf import settings
from django.db import transaction
from django.db.models import Max
from django.urls import reverse
from django.utils import translation
from django.utils.translation import gettext_lazy as _

from arches.app.models.models import IIIFManifest

from arches_iiif import checks, ordering
from arches_iiif.importer import manifest_hash
from arches_iiif.manifests import build_v2, build_v3
from arches_iiif.models import PublishedVersion, Service


class NotPublishable(Exception):
    pass


# What a 409 says for the first problem found (see checks.problems).
PROBLEM_MESSAGES = {
    "no_images": _("Add images before publishing."),
    "no_label": _("Give the service a title before publishing."),
}


def manifest_path(service_id, version=3):
    """The manifest's path, in the site's language so IDs don't change."""
    name = "iiif_manifest_v2" if version == 2 else "iiif_manifest"
    with translation.override(settings.LANGUAGE_CODE):
        return reverse(name, kwargs={"pk": service_id})


def manifest_url(request, service_id, version=3):
    return request.build_absolute_uri(manifest_path(service_id, version))


def public_root(request, service_id):
    """The base_url canvas, range and manifest IDs are built under."""
    return manifest_url(request, service_id).removesuffix("/manifest")


def write_core_copy(service, manifest_v2):
    """Create or update the iiif_manifests row linked to the service."""
    row = service.core_manifest
    if row is None:
        row = IIIFManifest.objects.filter(globalid=service.pk).first()
    if row is None:
        row = IIIFManifest(globalid=service.pk, url=f"/manifest/{service.pk}")
    row.label = manifest_v2.get("label", "")
    row.description = manifest_v2.get("description", "")
    row.manifest = manifest_v2
    row.save()
    service.core_manifest = row
    service.core_manifest_hash = manifest_hash(manifest_v2)
    # Not updated_at: publishing isn't an edit, and the library's order
    # follows edits.
    service.save(update_fields=["core_manifest", "core_manifest_hash"])


@transaction.atomic
def publish(service, user, base_url, note=""):
    """Publish the service's current state as its next version."""
    service = ordering.lock_service(service.pk)
    found = checks.problems(service)
    if found:
        raise NotPublishable(str(PROBLEM_MESSAGES[found[0]["code"]]))
    manifest_v3 = build_v3(service, base_url)
    manifest_v2 = build_v2(service, base_url)
    last = service.published_versions.aggregate(number=Max("number"))["number"]
    version = PublishedVersion.objects.create(
        service=service,
        number=(last or 0) + 1,
        manifest_v3=manifest_v3,
        manifest_v2=manifest_v2,
        note=note,
        published_by=user if user.is_authenticated else None,
    )
    write_core_copy(service, manifest_v2)
    set_unpublished_changes(service, False)
    return version


@transaction.atomic
def restore(service, number, user, note=""):
    """Publish version `number`'s manifests again, as the next version.

    The service's tables aren't touched: edits made since stay, and show as
    changes waiting to be published.
    """
    service = ordering.lock_service(service.pk)
    versions = service.published_versions
    old = versions.get(number=number)
    last = versions.aggregate(number=Max("number"))["number"]
    if old.number == last:
        raise NotPublishable(
            str(_("Version %(number)s is already live.") % {"number": number})
        )
    version = PublishedVersion.objects.create(
        service=service,
        number=last + 1,
        manifest_v3=old.manifest_v3,
        manifest_v2=old.manifest_v2,
        note=note,
        restored_from=old.number,
        published_by=user if user.is_authenticated else None,
    )
    write_core_copy(service, old.manifest_v2)
    # The tables now differ from what is live, unless they match the old
    # version; the Publish tab's comparison settles which.
    set_unpublished_changes(service, True)
    return version


def set_unpublished_changes(service, has_changes):
    """Set the library's "Unpublished changes" mark (see signals.py)."""
    Service.objects.filter(pk=service.pk).update(has_unpublished_changes=has_changes)
    service.has_unpublished_changes = has_changes


def live_version(service_id):
    return (
        PublishedVersion.objects.filter(service_id=service_id)
        .order_by("-number")
        .first()
    )

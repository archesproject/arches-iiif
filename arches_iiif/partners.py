"""Partners' services: read another organization's manifest into a service.

A partner's manifest is read into the normal tables, as a **linked** service
(read only here, and read again by Check now) or as an editable **copy**.
Either way its images stay on the partner's image servers, which are added as
partner servers if Arches doesn't know them yet. See docs/partner-services.md.
"""

import base64
import binascii
import json
from dataclasses import dataclass, field
from urllib.parse import parse_qs, unquote, urlparse

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils import timezone
from django.utils.translation import gettext as _

from arches_iiif import fetching, server_checks
from arches_iiif.importer import (
    ManifestReader,
    as_list,
    describe,
    manifest_hash,
    replace_contents,
)
from arches_iiif.models import ImageServer, Service
from arches_iiif.presentation3 import V3Reader, language_map

# Query parameters viewers put a manifest or a Content State in.
LINK_PARAMETERS = ("iiif-content", "manifest")
# How many of the images a preview names, for thumbnails.
PREVIEW_IMAGES = 6


class SourceError(Exception):
    """Why a partner's manifest can't be read, in words for the user."""


@dataclass
class ReadReport:
    images: int = 0
    sections: int = 0
    warnings: list = field(default_factory=list)


class Mode:
    LINK = "link"
    COPY = "copy"


def manifest_address(text):
    """The manifest address in what was pasted.

    That may be the manifest's address, a viewer link with the manifest or a
    IIIF Content State in its query, a Content State on its own (JSON, or
    base64url-encoded as the Content State API says), or a Content State that
    points at part of a manifest (a canvas or range): then the manifest it is
    part of.
    """
    text = (text or "").strip()
    if text.startswith(("{", "[")):
        return address_in_state(parse_state(text))
    parsed = urlparse(text)
    if parsed.scheme in ("http", "https"):
        query = parse_qs(parsed.query)
        for parameter in LINK_PARAMETERS:
            if parameter in query:
                return manifest_address(query[parameter][0])
        return text
    decoded = decode_state(text)
    if decoded is not None:
        return manifest_address(decoded)
    raise SourceError(
        _("Paste the address of a IIIF manifest, or a IIIF link copied from a viewer.")
    )


def decode_state(text):
    """A base64url Content State, decoded; None if it isn't one."""
    if not text or any(character in text for character in " /:"):
        return None
    try:
        decoded = base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))
        return unquote(decoded.decode("utf-8"))
    except (binascii.Error, UnicodeDecodeError, ValueError):
        return None


def parse_state(text):
    try:
        return json.loads(text)
    except ValueError:
        raise SourceError(_("The IIIF link couldn't be read."))


def address_in_state(state):
    """The manifest a Content State points at."""
    if isinstance(state, list):
        state = state[0] if state else None
    if isinstance(state, str):
        return state
    if not isinstance(state, dict):
        raise SourceError(_("The IIIF link doesn't point at a manifest."))
    if state.get("type") == "Annotation":
        return address_in_state(state.get("target"))
    if state.get("type") == "SpecificResource":
        return address_in_state(state.get("source"))
    if state.get("type") == "Manifest" and state.get("id"):
        return state["id"]
    for parent in as_list(state.get("partOf")):
        if isinstance(parent, dict) and parent.get("type") == "Manifest":
            return parent.get("id")
    raise SourceError(_("The IIIF link doesn't point at a manifest."))


def presentation_version(manifest):
    """ "3" or "2"; refuses anything that isn't a manifest."""
    if not isinstance(manifest, dict):
        raise SourceError(_("This isn't a IIIF manifest."))
    kind = manifest.get("type") or manifest.get("@type")
    if kind in ("Collection", "sc:Collection"):
        raise SourceError(
            _(
                "This is a IIIF collection, which lists manifests. Paste the "
                "address of one of them."
            )
        )
    contexts = " ".join(str(context) for context in as_list(manifest.get("@context")))
    if kind == "Manifest" or "presentation/3" in contexts:
        return "3"
    if kind == "sc:Manifest" or "sequences" in manifest:
        if not manifest.get("sequences"):
            raise SourceError(_("The manifest has no sequence."))
        return "2"
    raise SourceError(_("This isn't a IIIF manifest."))


def make_reader(manifest, report):
    version = presentation_version(manifest)
    reader_class = V3Reader if version == "3" else ManifestReader
    return reader_class(manifest, report, settings.LANGUAGE_CODE), version


def fetch(text):
    """(manifest address, manifest) for what was pasted."""
    try:
        return fetching.get_json(manifest_address(text))
    except fetching.FetchError as error:
        raise SourceError(str(error))


def server_base(image_service_url):
    """A partner server's base URL: the folder its image services are in."""
    return image_service_url.rsplit("/", 1)[0] + "/"


def servers_used(reader):
    """The image servers the manifest's images are on, known to Arches or not.

    [{base_url, api_version, image_count, server}] where server is the
    ImageServer whose base URL the images are under, or None.
    """
    return servers_for(reader.image_services())


def servers_for(image_services):
    """servers_used for some images: [(image service URL, version)]."""
    known = sorted(ImageServer.objects.all(), key=lambda server: -len(server.base_url))
    found = {}
    for url, version in image_services:
        if not url:
            continue
        server = next((each for each in known if url.startswith(each.base_url)), None)
        base = server.base_url if server else server_base(url)
        entry = found.setdefault(
            base,
            {
                "base_url": base,
                "api_version": version,
                "image_count": 0,
                "server": server,
                "sample_image": url,
            },
        )
        entry["image_count"] += 1
    return list(found.values())


def owner_of(manifest):
    """Who hosts the images: the first provider's label (Presentation 3)."""
    for provider in as_list(manifest.get("provider")):
        if isinstance(provider, dict):
            label = language_map(provider.get("label"))
            texts = label.get(settings.LANGUAGE_CODE) or next(iter(label.values()), [])
            if texts:
                return texts[0]
    return ""


def add_partner_servers(servers, manifest):
    """Add the servers Arches doesn't know yet, as partner servers."""
    for entry in servers:
        if entry["server"] is None:
            entry["server"] = ImageServer.objects.create(
                name=urlparse(entry["base_url"]).netloc,
                kind=ImageServer.Kind.PARTNER,
                base_url=entry["base_url"],
                api_version=entry["api_version"],
                sample_image=entry["sample_image"],
                owner=owner_of(manifest),
            )
            entry["added"] = True


def read_into(service, url, manifest):
    """Read the manifest into the service, adding the servers it needs.
    Writes; callers wrap it in a transaction."""
    report = ReadReport()
    reader, version = make_reader(manifest, report)
    servers = servers_used(reader)
    for entry in servers:
        entry["added"] = False
    add_partner_servers(servers, manifest)
    reader.load_servers()
    now = timezone.now()
    service.source_url = url
    service.source_hash = manifest_hash(manifest)
    service.source_version = version
    service.source_checked_at = now
    service.source_updated_at = now
    try:
        reader.run(service)
    except (KeyError, TypeError, AttributeError, ValidationError) as error:
        raise SourceError(
            _("The manifest couldn't be read: %(error)s") % {"error": describe(error)}
        )
    if report.images == 0:
        raise SourceError(
            _(
                "None of the manifest's canvases has a IIIF image service, so "
                "Arches can't show it."
            )
        )
    return report, version, servers


class Rollback(Exception):
    pass


def partner_server_answer(sample_image, origin):
    """Whether a partner's image server answers for one of its images, and
    whether it lets browsers on this site (origin) load them. Viewers here
    need both. (None, None) for a server Arches manages."""
    probe = server_checks.Probe(server_checks.info_url(sample_image), origin, True)
    if not probe.answered:
        return False, None
    if not origin:
        return True, None
    allowed = server_checks.cors_check(probe, origin)["code"] == "cors_allowed"
    return True, allowed


def describe_server(entry, origin):
    """A server the images are on. One that isn't saved, because it was
    added in a rolled-back preview or would be added, has no server_id."""
    server = entry["server"]
    kind = server.kind if server else ImageServer.Kind.PARTNER
    answers, cors_allowed = None, None
    if kind == ImageServer.Kind.PARTNER:
        answers, cors_allowed = partner_server_answer(entry["sample_image"], origin)
    return {
        "base_url": entry["base_url"],
        "api_version": entry["api_version"],
        "image_count": entry["image_count"],
        "server_id": None if server is None or entry["added"] else server.pk,
        "kind": kind,
        "answers": answers,
        "cors_allowed": cors_allowed,
    }


def preview(text, origin=None):
    """What adding the pasted manifest would give, without adding it.

    The manifest is read into a service and the transaction rolled back, so
    the counts and warnings are exactly what adding would give. Each partner
    server is asked for one image, with this site's origin for the CORS
    check.
    """
    url, manifest = fetch(text)
    result = {}
    servers = []
    try:
        with transaction.atomic():
            service = Service(is_linked=True)
            report, version, servers = read_into(service, url, manifest)
            images = list(service.images.order_by("position"))
            result = {
                "manifest_url": url,
                "presentation_version": version,
                "label": service.label,
                "summary": service.summary,
                "provider": owner_of(manifest),
                "required_statement": service.required_statement,
                "rights": service.rights,
                "image_count": report.images,
                "section_count": report.sections,
                "images": [
                    {
                        "image_service_url": image.image_service_url,
                        "label": image.label,
                        "width": image.width,
                        "height": image.height,
                    }
                    for image in images[:PREVIEW_IMAGES]
                ],
                "warnings": report.warnings,
            }
            raise Rollback
    except Rollback:
        pass
    # After the rollback: no transaction waits on the partners' servers.
    result["servers"] = [describe_server(entry, origin) for entry in servers]
    result["existing"] = [
        {"id": existing.pk, "label": existing.label, "is_linked": existing.is_linked}
        for existing in Service.objects.filter(source_url=url).order_by("created_at")
    ]
    return result


def add(text, mode, user):
    """Add the pasted manifest as a linked service or an editable copy."""
    url, manifest = fetch(text)
    service = Service(is_linked=mode == Mode.LINK, created_by=user)
    with transaction.atomic():
        report, _version, _servers = read_into(service, url, manifest)
    return service, report


def counts(service):
    return {"images": service.images.count(), "sections": service.sections.count()}


def check_now(service):
    """Fetch a linked service's manifest again; read it in if it changed.

    {"changed": false} if not; else the counts before and after, and what
    reading it reported. Edits can't have been made: linked services are
    read only.
    """
    if not service.is_linked:
        raise SourceError(_("Only a linked service follows its partner's manifest."))
    url, manifest = fetch(service.source_url)
    if manifest_hash(manifest) == service.source_hash:
        service.source_checked_at = timezone.now()
        service.save(update_fields=["source_checked_at"])
        return {"changed": False}
    before = counts(service)
    with transaction.atomic():
        replace_contents(service)
        report, _version, _servers = read_into(service, url, manifest)
    return {
        "changed": True,
        "before": before,
        "after": counts(service),
        "warnings": report.warnings,
    }


def make_copy(service):
    """Stop following the partner: the service becomes editable here. Its
    images stay on the partner's servers."""
    if not service.is_linked:
        raise SourceError(_("This service is already editable."))
    service.is_linked = False
    service.save(update_fields=["is_linked", "updated_at"])

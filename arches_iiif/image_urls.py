"""Add images to a service from IIIF image addresses (Add images › From
image URLs).

Each address is an image service, its info.json, or a request for the image
itself (…/full/max/0/default.jpg); the image's info.json gives its size. The
image is added at the address as given, so one reached through a proxy keeps
the proxied address. An image on a server Arches doesn't know stays there,
and the server is added as a partner server. See docs/partner-services.md.

An image on one of Arches' local servers is read as the server checks read
it: through the server's internal address, and on the site's own network.
Any other address is fetched safely (fetching.py), as partners' manifests
are.
"""

import re
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlparse

from django.db import transaction
from django.db.models import F
from django.utils.translation import gettext as _

from arches_iiif import fetching, ordering, partners, server_checks
from arches_iiif.models import ImageServer, ServiceImage

# How many addresses one check or add may have.
MAX_ADDRESSES = 100
# How many info.json files are fetched at once.
FETCHERS = 8
# The end of an image request: region, size, rotation and quality.format.
IMAGE_REQUEST = re.compile(r"/[^/]+/[^/]+/!?[\d.]+/[a-z]+\.[a-z0-9]+$", re.IGNORECASE)


class AddressError(Exception):
    """Why addresses can't be checked or added, in words for the user."""


def service_address(text):
    """The image service an address names: without info.json or an image
    request at its end."""
    address = server_checks.strip_info(text.strip()).rstrip("/")
    return IMAGE_REQUEST.sub("", address)


def addresses_in(texts):
    """The image services named, once each, in the order given."""
    found = []
    for text in texts:
        address = service_address(text or "")
        if address and address not in found:
            found.append(address)
    if not found:
        raise AddressError(_("Paste at least one image address."))
    if len(found) > MAX_ADDRESSES:
        raise AddressError(
            _("Add at most %(count)s images at a time.") % {"count": MAX_ADDRESSES}
        )
    return found


def local_servers():
    """(base URL, internal URL) of Arches' local servers, longest first."""
    return sorted(
        (
            (server.base_url, server.internal_url)
            for server in ImageServer.objects.filter(kind=ImageServer.Kind.LOCAL)
        ),
        key=lambda pair: -len(pair[0]),
    )


def fetch_info(address, local):
    """An image's info.json, or raise FetchError."""
    for base_url, internal_url in local:
        if address.startswith(base_url):
            url = server_checks.reach(address, base_url, internal_url)
            info = server_checks.Probe(server_checks.info_url(url)).json()
            if info is None:
                # The address as given: the internal one is the site's own.
                raise fetching.FetchError(
                    _("No IIIF image answered at %(url)s.")
                    % {"url": server_checks.info_url(address)}
                )
            return info
    _url, info = fetching.get_json(server_checks.info_url(address))
    return info


def read_image(address, local=()):
    """{address, width, height, api_version, error}: error is "" if the
    image can be added, else why not."""
    result = {"address": address, "width": None, "height": None, "api_version": None}
    if urlparse(address).scheme not in ("http", "https"):
        return {**result, "error": _("This isn't an http or https address.")}
    try:
        info = fetch_info(address, local)
    except fetching.FetchError as error:
        return {**result, "error": str(error)}
    if not isinstance(info, dict):
        info = {}
    version, _level = server_checks.image_api(info)
    width, height = info.get("width"), info.get("height")
    if version is None or not isinstance(width, int) or not isinstance(height, int):
        return {
            **result,
            "error": _("Its info.json doesn't describe a IIIF image."),
        }
    return {
        **result,
        "width": width,
        "height": height,
        "api_version": version,
        "error": "",
    }


def read_images(addresses):
    # Read the servers here: the fetchers' threads don't use the database.
    local = local_servers()
    with ThreadPoolExecutor(max_workers=FETCHERS) as pool:
        return list(pool.map(lambda address: read_image(address, local), addresses))


def servers_of(images):
    return partners.servers_for(
        (image["address"], image["api_version"])
        for image in images
        if not image["error"]
    )


def check(texts, origin=None):
    """What each address gives, and the servers the images are on. Nothing
    is saved."""
    images = read_images(addresses_in(texts))
    servers = servers_of(images)
    for entry in servers:
        entry["added"] = False
    return {
        "images": images,
        "servers": [partners.describe_server(entry, origin) for entry in servers],
    }


def server_for(address, servers):
    """(server, file name) for an image, from servers longest base first.
    Every image has one: its server was added if Arches didn't know it."""
    server = next(each for each in servers if address.startswith(each.base_url))
    return server, address[len(server.base_url) :].lstrip("/")


def add(service, entries, after_position=None, fields=None):
    """Add the images, in the order given, after the image at after_position
    or at the end. entries are [{"url", "label"}]; fields (such as rights)
    are every image's. Returns (images, servers added). If any address can't
    be read, nothing is added."""
    labels = {}
    for entry in entries:
        labels.setdefault(service_address(entry["url"]), entry.get("label") or {})
    images = read_images(addresses_in(entry["url"] for entry in entries))
    failed = [image for image in images if image["error"]]
    if failed:
        raise AddressError(
            _("%(address)s: %(error)s")
            % {"address": failed[0]["address"], "error": failed[0]["error"]}
        )
    servers = servers_of(images)
    for entry in servers:
        entry["added"] = False
    with transaction.atomic():
        partners.add_partner_servers(servers, {})
        known = sorted(
            ImageServer.objects.all(), key=lambda server: -len(server.base_url)
        )
        locked = ordering.lock_service(service.pk)
        last_position = ordering.image_count(locked)
        start = (
            last_position
            if after_position is None or after_position > last_position
            else after_position
        )
        ServiceImage.objects.filter(service=locked, position__gt=start).update(
            position=F("position") + len(images)
        )
        added = []
        for offset, image in enumerate(images, start=1):
            server, file_name = server_for(image["address"], known)
            added.append(
                ServiceImage.objects.create(
                    service=locked,
                    position=start + offset,
                    image_service_url=image["address"],
                    image_server=server,
                    file_name=file_name,
                    width=image["width"],
                    height=image["height"],
                    label=labels[image["address"]],
                    **(fields or {}),
                )
            )
    return added, [entry["server"] for entry in servers if entry["added"]]

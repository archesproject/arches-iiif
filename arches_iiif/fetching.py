"""Fetch addresses people paste, without letting them reach private networks.

Reading a partner's manifest means the Arches server fetches an address a
user typed. So that it can't be pointed at the server's own network
(localhost, 10.x, 192.168.x, cloud metadata endpoints), each address and
each redirect must resolve to public IP addresses only. Development sites and
intranets can allow private addresses with ARCHES_IIIF_ALLOW_PRIVATE_SOURCES,
which is on when DEBUG is.
"""

import ipaddress
import json
import socket
from urllib.parse import urljoin, urlparse

import requests
from django.conf import settings
from django.utils.translation import gettext as _

TIMEOUT = 10
MAX_BYTES = 20 * 1024 * 1024
MAX_REDIRECTS = 3
CHUNK_BYTES = 64 * 1024


class FetchError(Exception):
    """Why an address couldn't be read, in words for the user."""


class PrivateAddress(FetchError):
    """The address is on a private network, which isn't allowed here."""


def allows_private():
    return getattr(settings, "ARCHES_IIIF_ALLOW_PRIVATE_SOURCES", settings.DEBUG)


def check_address(url):
    """Refuse an address that isn't http(s), or that is on a private network."""
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise FetchError(_("Use an address that starts with http:// or https://."))
    if allows_private():
        return
    try:
        found = socket.getaddrinfo(parsed.hostname, parsed.port or 443)
    except (socket.gaierror, UnicodeError):
        raise FetchError(_("%(host)s couldn't be found.") % {"host": parsed.hostname})
    for *_rest, address in found:
        if not ipaddress.ip_address(address[0]).is_global:
            raise PrivateAddress(
                _(
                    "%(host)s is on a private network, and Arches doesn't read "
                    "from private addresses."
                )
                % {"host": parsed.hostname}
            )


def get_json(url):
    """Fetch JSON from a pasted address. Returns (final address, data)."""
    for _redirect in range(MAX_REDIRECTS + 1):
        check_address(url)
        try:
            response = requests.get(
                url,
                timeout=TIMEOUT,
                allow_redirects=False,
                stream=True,
                headers={"Accept": "application/ld+json, application/json"},
            )
        except requests.Timeout:
            raise FetchError(
                _("No answer from %(url)s (timed out after %(seconds)s s).")
                % {"url": url, "seconds": TIMEOUT}
            )
        except requests.RequestException:
            raise FetchError(_("No answer from %(url)s.") % {"url": url})
        with response:
            if response.is_redirect and "Location" in response.headers:
                url = urljoin(url, response.headers["Location"])
                continue
            if not response.ok:
                raise FetchError(
                    _("%(url)s answered with an error (%(status)s).")
                    % {"url": url, "status": response.status_code}
                )
            return url, read_json(response, url)
    raise FetchError(_("%(url)s redirected too many times.") % {"url": url})


def read_json(response, url):
    body = bytearray()
    for chunk in response.iter_content(CHUNK_BYTES):
        body.extend(chunk)
        if len(body) > MAX_BYTES:
            raise FetchError(
                _("%(url)s is larger than %(megabytes)s MB.")
                % {"url": url, "megabytes": MAX_BYTES // (1024 * 1024)}
            )
    try:
        return json.loads(bytes(body))
    except ValueError:
        raise FetchError(_("%(url)s didn't answer with JSON.") % {"url": url})

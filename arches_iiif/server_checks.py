"""Test an image server: can Arches reach it, and what does it offer?

The IIIF Image API has no request for a server as a whole, only for an image
(its info.json), so a test asks for one image: the one given, or one of the
server's images. Without one it can only show that the server answers.

Checks use the same levels and shape as the Publish tab's (checks.py): a
code, a level, and details the page words. A problem means the server can't
be added; warnings mean it can, with a limit worth knowing.
"""

import os
import time

import requests

from arches_iiif import fetching
from arches_iiif.checks import PASSED, PROBLEM, WARNING

# Seconds to wait for the server to answer.
TIMEOUT = 10
INFO = "info.json"


class Probe:
    """One request's answer: the response, or why there wasn't one.

    A guarded probe (a partner's server, whose address anyone using the
    plugin can cause to be added) refuses private addresses and doesn't
    follow redirects; see fetching.py.
    """

    def __init__(self, url, origin=None, guarded=False):
        self.url = url
        self.response = None
        self.failure = None
        headers = {"Origin": origin} if origin else {}
        started = time.monotonic()
        try:
            if guarded:
                fetching.check_address(url)
            self.response = requests.get(
                url, timeout=TIMEOUT, headers=headers, allow_redirects=not guarded
            )
        except fetching.PrivateAddress:
            self.failure = "private"
        except fetching.FetchError:
            self.failure = "no_answer"
        except requests.Timeout:
            self.failure = "timeout"
        except requests.RequestException:
            self.failure = "no_answer"
        self.ms = round((time.monotonic() - started) * 1000)

    @property
    def answered(self):
        return self.response is not None and self.response.status_code < 500

    @property
    def needs_login(self):
        return self.response is not None and self.response.status_code in (401, 403)

    def json(self):
        if self.response is None or not self.response.ok:
            return None
        try:
            body = self.response.json()
        except ValueError:
            return None
        return body if isinstance(body, dict) else None


def info_url(image_url):
    return image_url.rstrip("/") + "/" + INFO


def strip_info(url):
    """An image URL from an info.json URL; other URLs unchanged."""
    trimmed = url.rstrip("/")
    if trimmed.endswith("/" + INFO):
        return trimmed[: -len(INFO) - 1]
    return url


def image_api(info):
    """The Image API version and compliance level an info.json declares."""
    context = info.get("@context", "")
    contexts = context if isinstance(context, list) else [context]
    if info.get("type") == "ImageService3" or any(
        "image/3" in str(item) for item in contexts
    ):
        version = "3"
    elif info.get("protocol") == "http://iiif.io/api/image" or any(
        "image/2" in str(item) for item in contexts
    ):
        version = "2"
    else:
        return None, None
    profile = info.get("profile", "")
    first = profile[0] if isinstance(profile, list) and profile else profile
    level = None
    for candidate in ("0", "1", "2"):
        if f"level{candidate}" in str(first):
            level = candidate
    return version, level


def has_auth_service(info):
    services = info.get("service", [])
    services = services if isinstance(services, list) else [services]
    return any(
        "auth"
        in (str(service.get("profile", "")) + str(service.get("type", ""))).lower()
        for service in services
        if isinstance(service, dict)
    )


def folder_check(upload_directory):
    if not os.path.isdir(upload_directory):
        return {"code": "folder_missing", "level": WARNING}
    if not os.access(upload_directory, os.W_OK):
        return {"code": "folder_not_writable", "level": WARNING}
    return {"code": "folder_writable", "level": PASSED}


def cors_check(probe, origin):
    allowed = probe.response.headers.get("Access-Control-Allow-Origin", "")
    if allowed in ("*", origin):
        return {"code": "cors_allowed", "level": PASSED}
    return {"code": "cors_blocked", "level": WARNING}


def check_server(
    kind,
    url,
    internal_url="",
    upload_directory="",
    sample_image="",
    origin=None,
):
    """Test a server, saved or not.

    url is its base URL, or the URL (or info.json) of one of its images, as
    someone may paste either. internal_url, if given, is where Arches
    reaches it instead. sample_image is one of its images' service URLs, for
    a server whose url is a base URL. origin is this site's, for the CORS
    check, which matters only for partners: a local server is reached
    through Arches.

    Returns {base_url, sample_image, api_version, checks}: base_url is url,
    or the folder of the image it named; sample_image is that image, kept to
    test the server with later.
    """
    base_url = url
    found_image = ""
    probe = None
    guarded = kind == "partner"
    if not sample_image:
        # Someone may have pasted one of its images.
        image = strip_info(url)
        attempt = Probe(info_url(reach(image, url, internal_url)), origin, guarded)
        if attempt.json() is not None:
            probe = attempt
            found_image = image
            base_url = image.rstrip("/").rsplit("/", 1)[0] + "/"
    else:
        probe = Probe(info_url(reach(sample_image, url, internal_url)), origin, guarded)
    if probe is None:
        probe = Probe(internal_url or url, origin, guarded)

    checks = []
    if not probe.answered and not probe.needs_login:
        status = probe.response.status_code if probe.response is not None else None
        checks.append(
            {
                "code": "unreachable",
                "level": PROBLEM,
                "reason": probe.failure or "status",
                "status": status,
                "seconds": TIMEOUT,
            }
        )
    else:
        checks.append({"code": "reachable", "level": PASSED, "ms": probe.ms})

    info = probe.json()
    version, level = image_api(info) if info else (None, None)
    if version:
        checks.append(
            {
                "code": "image_api",
                "level": PASSED,
                "version": version,
                "compliance": level,
            }
        )
    elif probe.answered:
        checks.append({"code": "image_api_unknown", "level": WARNING})

    if probe.needs_login or (info and has_auth_service(info)):
        checks.append({"code": "login_needed", "level": WARNING})
    elif info:
        checks.append({"code": "no_login", "level": PASSED})

    if kind == "partner" and probe.response is not None and origin:
        checks.append(cors_check(probe, origin))
    if kind == "local" and upload_directory:
        checks.append(folder_check(upload_directory))

    order = {PROBLEM: 0, WARNING: 1, PASSED: 2}
    checks.sort(key=lambda check: order[check["level"]])
    return {
        "base_url": base_url,
        "sample_image": found_image,
        "api_version": version,
        "checks": checks,
    }


def reach(image_url, base_url, internal_url):
    """An image's URL as Arches reaches it: through internal_url if set."""
    if internal_url and image_url.startswith(base_url):
        return internal_url + image_url[len(base_url) :]
    return image_url


def can_be_added(result):
    return not any(check["level"] == PROBLEM for check in result["checks"])

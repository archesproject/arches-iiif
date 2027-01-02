"""What the Publish tab checks, and what changed since the live version.

Checks are problems, which stop publishing, warnings, which don't, notes,
which say something worth knowing that isn't wrong, and checks that
passed. Each is a code with counts; the Publish tab words them.
Images are checked by fetching each one's info.json from its image server,
in parallel and against a deadline, so one slow server can't hold the tab.

Changes compare the service's Presentation 3 manifest as it would be
published now with the live version's.
"""

from concurrent.futures import ThreadPoolExecutor, wait

import requests
from django.db.models import Q

from arches_iiif.manifests import build_v3

PROBLEM = "problem"
WARNING = "warning"
INFO = "info"
PASSED = "passed"

# Seconds to wait for one image's info.json, and for all of them.
IMAGE_TIMEOUT = 5
IMAGE_DEADLINE = 15
# Image URLs often go through Arches' own image server proxy, so the check
# asks the server it runs on. A few requests at a time keep it from refusing
# connections; one that is refused or reset is tried once more.
IMAGE_WORKERS = 4
IMAGE_ATTEMPTS = 2
# From 61 images the library calls a service large (docs/design, "Size
# bands"); large services without sections get a warning.
MANY_IMAGES = 61

# Manifest properties, in the order the tab lists what changed. Others come
# after them, sorted.
SERVICE_PROPERTIES = (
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
)
NOT_SERVICE_PROPERTIES = {"@context", "id", "type", "items", "structures"}


def check(code, level, **details):
    return {"code": code, "level": level, **details}


def problems(service):
    """What stops the service being published."""
    found = []
    if not service.images.exists():
        found.append(check("no_images", PROBLEM))
    if not has_words(service.label):
        found.append(check("no_label", PROBLEM))
    return found


def image_responds(image):
    url = image.image_service_url.rstrip("/") + "/info.json"
    for attempt in range(IMAGE_ATTEMPTS):
        try:
            return requests.get(url, timeout=IMAGE_TIMEOUT).ok
        except requests.ConnectionError:
            continue
        except requests.RequestException:
            return False
    return False


def unreachable(images, responds):
    """The images whose info.json didn't answer by the deadline."""
    executor = ThreadPoolExecutor(max_workers=IMAGE_WORKERS)
    futures = {executor.submit(responds, image): image for image in images}
    done, _ = wait(futures, timeout=IMAGE_DEADLINE)
    executor.shutdown(wait=False, cancel_futures=True)
    failed = [
        image
        for future, image in futures.items()
        if future not in done or future.exception() or not future.result()
    ]
    return sorted(failed, key=lambda image: image.position)


def image_check(images, responds):
    failed = unreachable(images, responds)
    if failed:
        return [
            check(
                "images_not_responding",
                WARNING,
                count=len(failed),
                total=len(images),
                image_ids=[str(image.pk) for image in failed],
            )
        ]
    return [check("images_respond", PASSED, count=len(images))]


def missing_check(images, attribute, code, passed_code, **details):
    missing = sum(1 for image in images if not has_value(getattr(image, attribute)))
    if missing:
        return [check(code, WARNING, count=missing, **details)]
    return [check(passed_code, PASSED)] if passed_code else []


def has_words(language_map):
    """Whether a language map has a string that isn't blank."""
    return any(
        string.strip() for strings in language_map.values() for string in strings
    )


def has_value(value):
    return has_words(value) if isinstance(value, dict) else bool(value.strip())


def section_checks(service, images):
    top_level = service.sections.filter(parent__isnull=True).select_related(
        "first_image", "last_image"
    )
    if not top_level:
        if len(images) >= MANY_IMAGES:
            return [check("no_sections", WARNING)]
        return []
    inside = Q()
    for section in top_level:
        inside |= Q(
            position__gte=section.first_image.position,
            position__lte=section.last_image.position,
        )
    outside = service.images.exclude(inside).count()
    if outside:
        # Leaving images out of the table of contents is allowed.
        return [check("images_not_in_section", INFO, count=outside)]
    return []


def run_checks(service, responds=None):
    """Every check: problems, then warnings, then notes, then those that passed.

    responds(image) says whether an image's server answers for it; tests
    pass their own.
    """
    responds = responds or image_responds
    images = list(service.images.select_related("image_server"))
    found = problems(service)
    if images:
        found += [
            *image_check(images, responds),
            *missing_check(images, "label", "images_without_label", "images_labelled"),
            *missing_check(
                images,
                "rights",
                "images_without_rights",
                "images_with_rights",
                service_has_rights=bool(service.rights),
            ),
            *missing_check(images, "summary", "images_without_summary", None),
            *section_checks(service, images),
        ]
    order = {PROBLEM: 0, WARNING: 1, INFO: 2, PASSED: 3}
    return sorted(found, key=lambda each: order[each["level"]])


def ranges_by_id(ranges):
    """Every range in a structures tree, by id, with its ranges as ids."""
    found = {}
    for entry in ranges:
        nested = [item for item in entry.get("items", []) if item["type"] == "Range"]
        found[entry["id"]] = {
            **entry,
            "items": [
                item["id"] if item["type"] == "Range" else item
                for item in entry.get("items", [])
            ],
        }
        found.update(ranges_by_id(nested))
    return found


def added_removed_changed(before, after, prefix):
    found = []
    added = after.keys() - before.keys()
    removed = before.keys() - after.keys()
    changed = [key for key in after.keys() & before.keys() if after[key] != before[key]]
    for kind, keys in (("added", added), ("removed", removed), ("changed", changed)):
        if keys:
            found.append({"code": f"{prefix}_{kind}", "count": len(keys)})
    return found


def changes(service, base_url, live):
    """What publishing now would change, since the live version."""
    return compare(live.manifest_v3, build_v3(service, base_url))


def compare(previous, current):
    """What changes from one Presentation 3 manifest to another."""
    found = []

    keys = (current.keys() | previous.keys()) - NOT_SERVICE_PROPERTIES
    changed = [key for key in keys if current.get(key) != previous.get(key)]
    if changed:
        order = {name: index for index, name in enumerate(SERVICE_PROPERTIES)}
        changed.sort(key=lambda name: (order.get(name, len(order)), name))
        found.append({"code": "service_changed", "properties": changed})

    before = {canvas["id"]: canvas for canvas in previous.get("items", [])}
    after = {canvas["id"]: canvas for canvas in current.get("items", [])}
    found += added_removed_changed(before, after, "images")
    kept_before = [key for key in before if key in after]
    kept_after = [key for key in after if key in before]
    if kept_before != kept_after:
        found.append({"code": "images_reordered"})

    found += added_removed_changed(
        ranges_by_id(previous.get("structures", [])),
        ranges_by_id(current.get("structures", [])),
        "sections",
    )
    return found

"""A made-up library for trying the lists at scale, and timings of them.

Sample services and their images are on a sample partner server with an
address that can't resolve (sample.invalid), which is also how they are
found again to remove them. Real services are never touched.
"""

import random
import statistics
import time
from datetime import timedelta

from django.conf import settings
from django.contrib.auth.models import User
from django.db import connection, transaction
from django.db.models.signals import post_delete
from django.test.utils import CaptureQueriesContext
from django.utils import timezone, translation
from rest_framework.test import APIRequestFactory, force_authenticate

from arches_iiif.signals import child_edited
from arches_iiif.models import (
    ImageServer,
    PublishedVersion,
    Section,
    Service,
    ServiceImage,
)

SAMPLE_SERVER_URL = "https://sample.invalid/iiif/3/"
SAMPLE_SERVER_NAME = "Sample image server (made-up)"
BATCH_SIZE = 2000
# Spread over the past three years.
AGE_DAYS = 3 * 365

TITLE_WORDS = (
    "Ledger",
    "Atlas",
    "Herbarium",
    "Letters",
    "Survey",
    "Plates",
    "Maps",
    "Diary",
    "Specimens",
    "Drawings",
    "Accounts",
    "Photographs",
)
PLACE_WORDS = (
    "of the north shore",
    "from the harbour",
    "of the valley farms",
    "from the old mill",
    "of the coast road",
    "from the river survey",
)
SUMMARY = "Made-up sample for trying the library at scale."


def sample_server():
    """The sample server, made if need be."""
    server, _ = ImageServer.objects.get_or_create(
        base_url=SAMPLE_SERVER_URL,
        defaults={"name": SAMPLE_SERVER_NAME, "kind": ImageServer.Kind.PARTNER},
    )
    return server


def _analyze():
    """Refreshes Postgres' statistics for the tables a sample changes.
    Without it, after thousands of rows come or go, it plans the library's
    queries for the old sizes: a 0.4 s page took 7 s."""
    models = (ImageServer, Service, ServiceImage, Section, PublishedVersion)
    with connection.cursor() as cursor:
        for model in models:
            cursor.execute(f'ANALYZE "{model._meta.db_table}"')


def _kind_of(chooser):
    """What a sample service is: mostly drafts, as a real library starts."""
    roll = chooser.random()
    if roll < 0.55:
        return "draft"
    if roll < 0.70:
        return "waiting"
    if roll < 0.80:
        return "current"
    if roll < 0.90:
        return "linked"
    return "copy"


@transaction.atomic
def make_sample_library(service_count, images_per_service, seed=0):
    """Adds made-up services, about images_per_service images each.

    Returns {"services", "images", "sections", "versions"}: how many were
    made. The same seed makes the same library.
    """
    chooser = random.Random(seed)
    server = sample_server()
    now = timezone.now()
    start = Service.objects.filter(image_server=server).count()

    services = []
    kinds = []
    for index in range(start, start + service_count):
        kind = _kind_of(chooser)
        title = (
            f"{chooser.choice(TITLE_WORDS)} {chooser.choice(PLACE_WORDS)} "
            f"{index + 1:05d}"
        )
        service = Service(
            label={"en": [title]},
            summary={"en": [SUMMARY]} if chooser.random() < 0.6 else {},
            image_server=server,
            has_unpublished_changes=kind == "waiting",
        )
        if kind in ("linked", "copy"):
            service.source_url = f"https://sample.invalid/manifest/{index + 1}"
            service.is_linked = kind == "linked"
        services.append(service)
        kinds.append(kind)
    Service.objects.bulk_create(services, batch_size=BATCH_SIZE)

    images = []
    for service in services:
        count = chooser.randint(1, max(1, images_per_service * 2 - 1))
        images.extend(
            ServiceImage(
                service=service,
                position=position,
                image_service_url=f"{SAMPLE_SERVER_URL}{service.pk}-{position}",
                image_server=server,
                file_name=f"sample_{position:04d}.jpg",
                label={"en": [f"Page {position}"]},
                width=4000,
                height=3000,
            )
            for position in range(1, count + 1)
        )
    ServiceImage.objects.bulk_create(images, batch_size=BATCH_SIZE)

    # One section over every third service's images.
    firsts, lasts = {}, {}
    for image in images:
        firsts.setdefault(image.service_id, image)
        lasts[image.service_id] = image
    sections = [
        Section(
            service=service,
            label={"en": ["Volume 1"]},
            first_image=firsts[service.pk],
            last_image=lasts[service.pk],
        )
        for number, service in enumerate(services)
        if number % 3 == 0
    ]
    Section.objects.bulk_create(sections, batch_size=BATCH_SIZE)

    versions = [
        PublishedVersion(service=service, number=1, manifest_v3={}, manifest_v2={})
        for service, kind in zip(services, kinds)
        if kind in ("waiting", "current")
    ]
    PublishedVersion.objects.bulk_create(versions, batch_size=BATCH_SIZE)

    # Saving sets both times to now; spread them out instead.
    for service in services:
        service.created_at = now - timedelta(days=chooser.uniform(0, AGE_DAYS))
        service.updated_at = service.created_at + (now - service.created_at) * (
            chooser.random()
        )
    Service.objects.bulk_update(
        services, ["created_at", "updated_at"], batch_size=BATCH_SIZE
    )
    _analyze()
    return {
        "services": len(services),
        "images": len(images),
        "sections": len(sections),
        "versions": len(versions),
    }


@transaction.atomic
def remove_sample_library():
    """Removes the sample services, their images and the sample server.

    Returns how many services went.
    """
    server = ImageServer.objects.filter(base_url=SAMPLE_SERVER_URL).first()
    if server is None:
        return 0
    services = Service.objects.filter(image_server=server)
    count = services.count()
    # Each image or section removed would mark its service edited, one query
    # apiece; these services are going too.
    muted = (ServiceImage, Section)
    for sender in muted:
        post_delete.disconnect(child_edited, sender=sender)
    try:
        # Sections hold their edge images, so they go before the images do.
        Section.objects.filter(service__in=services).delete()
        services.delete()
    finally:
        for sender in muted:
            post_delete.connect(child_edited, sender=sender)
    server.delete()
    _analyze()
    return count


def _timed_requests():
    """The requests the library and the image server page make: a name, a
    view name and its query."""
    from arches_iiif.api import views

    server = ImageServer.objects.filter(base_url=SAMPLE_SERVER_URL).first()
    since = (timezone.now() - timedelta(days=30)).isoformat()
    requests = [
        ("library", views.ServiceListCreateView, {}, {"limit": 24}),
        (
            "library, by title",
            views.ServiceListCreateView,
            {},
            {"limit": 24, "order": "title"},
        ),
        (
            "library, page 20",
            views.ServiceListCreateView,
            {},
            {"limit": 24, "offset": 456},
        ),
        (
            "library, search a word",
            views.ServiceListCreateView,
            {},
            {"limit": 24, "search": "ledger"},
        ),
        (
            "library, search a status",
            views.ServiceListCreateView,
            {},
            {"limit": 24, "search": "draft"},
        ),
        (
            "library, edited in 30 days",
            views.ServiceListCreateView,
            {},
            {"limit": 24, "edited_since": since},
        ),
        ("image servers", views.ImageServerListView, {}, {}),
    ]
    if server is not None:
        requests += [
            (
                "library, one server",
                views.ServiceListCreateView,
                {},
                {"limit": 24, "server": str(server.pk)},
            ),
            (
                "used by, first page",
                views.ImageServerServicesView,
                {"pk": server.pk},
                {"limit": 25, "order": "title"},
            ),
            (
                "used by, filtered",
                views.ImageServerServicesView,
                {"pk": server.pk},
                {"limit": 25, "order": "title", "search": "atlas"},
            ),
        ]
    return requests


def _host():
    hosts = [host for host in settings.ALLOWED_HOSTS if host not in ("*", "")]
    return hosts[0].lstrip(".") if hosts else "localhost"


def time_lists(runs=3):
    """Times the list requests against the current database.

    Returns one {"name", "status", "count", "median_ms", "queries"} a
    request; count is how many it matched (None for an unpaged list).
    """
    user = User.objects.filter(is_superuser=True).first()
    factory = APIRequestFactory()
    results = []
    with translation.override(settings.LANGUAGE_CODE):
        for name, view, kwargs, query in _timed_requests():
            handler = view.as_view()
            times = []
            for _ in range(runs):
                request = factory.get("/", query, HTTP_HOST=_host())
                force_authenticate(request, user=user)
                with CaptureQueriesContext(connection) as queries:
                    started = time.perf_counter()
                    response = handler(request, **kwargs)
                    response.render()
                    times.append((time.perf_counter() - started) * 1000)
            data = response.data
            results.append(
                {
                    "name": name,
                    "status": response.status_code,
                    "count": data.get("count") if isinstance(data, dict) else None,
                    "median_ms": round(statistics.median(times)),
                    "queries": len(queries.captured_queries),
                }
            )
    return results

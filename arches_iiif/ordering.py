"""Keep a service's image positions contiguous (1, 2, 3, ...) as images change.

Every function locks the service row first, so two people editing the same
service can't interleave position updates. The position constraint is
deferred, so positions may collide inside the transaction while they shift.
"""

from collections import defaultdict

from django.db import transaction
from django.db.models import F
from django.utils.translation import gettext as _

from arches.app.models.models import VwAnnotation

from arches_iiif.models import Section, Service, ServiceImage


class OrderingError(Exception):
    """A change that would break the service; the message is shown to users."""


def lock_service(service_id):
    return Service.objects.select_for_update().get(pk=service_id)


def image_count(service):
    return ServiceImage.objects.filter(service=service).count()


@transaction.atomic
def insert_image(image, position=None):
    """Save a new image at a position (1-based), or at the end."""
    service = lock_service(image.service_id)
    last_position = image_count(service)
    if position is None or position > last_position:
        position = last_position + 1
    if position < 1:
        raise OrderingError(_("Positions start at 1."))

    ServiceImage.objects.filter(service=service, position__gte=position).update(
        position=F("position") + 1
    )
    image.position = position
    image.save()
    return image


@transaction.atomic
def move_image(image, new_position):
    """Move an image to a new position, shifting the images in between."""
    service = lock_service(image.service_id)
    last_position = image_count(service)
    if not 1 <= new_position <= last_position:
        raise OrderingError(
            _("Choose a position from 1 to %(last)s.") % {"last": last_position}
        )

    old_position = ServiceImage.objects.get(pk=image.pk).position
    if new_position < old_position:
        ServiceImage.objects.filter(
            service=service, position__gte=new_position, position__lt=old_position
        ).update(position=F("position") + 1)
    elif new_position > old_position:
        ServiceImage.objects.filter(
            service=service, position__gt=old_position, position__lte=new_position
        ).update(position=F("position") - 1)

    image.position = new_position
    image.save(update_fields=["position", "updated_at"])
    check_sections(service)
    return image


@transaction.atomic
def reorder_images(service, image_ids):
    """Set the whole order at once; image_ids must list every image once."""
    service = lock_service(service.pk)
    images = {image.pk: image for image in service.images.all()}
    if len(image_ids) != len(images) or set(image_ids) != set(images):
        raise OrderingError(_("The new order must list every image exactly once."))

    for position, image_id in enumerate(image_ids, start=1):
        images[image_id].position = position
    ServiceImage.objects.bulk_update(images.values(), ["position"])
    check_sections(service)
    # bulk_update sends no signals (signals.py).
    Service.objects.filter(pk=service.pk).update(has_unpublished_changes=True)


def check_sections(service):
    """Refuse an order that breaks a section: its last image before its first,
    or an inner section reaching outside its parent. Sections follow their
    first and last images, so a new order can do either."""
    spans = {
        section["pk"]: section
        for section in Section.objects.filter(service=service).values(
            "pk",
            "parent_id",
            first=F("first_image__position"),
            last=F("last_image__position"),
        )
    }
    for span in spans.values():
        if span["first"] > span["last"]:
            raise OrderingError(
                _(
                    "This order would put a section's last image before its "
                    "first. Move the section's edges on the Sections tab first."
                )
            )
        parent = spans.get(span["parent_id"])
        if parent and (
            span["first"] < parent["first"] or span["last"] > parent["last"]
        ):
            raise OrderingError(
                _(
                    "This order would take part of an inner section outside "
                    "its parent section. Move the sections' edges on the "
                    "Sections tab first."
                )
            )


def annotated_canvases():
    """The image service IDs core annotations refer to."""
    return VwAnnotation.objects.values("canvas")


def annotated_images(images):
    """The images that core annotations refer to (by image service ID)."""
    return images.filter(image_service_url__in=annotated_canvases())


def annotation_counts(service_ids):
    """How many of each service's images core annotations refer to, and in
    how many resources: {service id: {"image_count", "resource_count"}},
    for those with any.

    Two plain queries: the services' image addresses, then the annotations
    on them. Core's annotation view inside a larger query makes Postgres
    expect a huge cost and compile it first (JIT), which took 5 s a page.
    """
    images_at = defaultdict(list)
    for url, service_id in (
        ServiceImage.objects.filter(service_id__in=service_ids)
        .values_list("image_service_url", "service_id")
        .order_by()
    ):
        images_at[url].append(service_id)
    if not images_at:
        return {}
    annotated = defaultdict(set)
    resources = defaultdict(set)
    for canvas, resource in (
        VwAnnotation.objects.filter(canvas__in=list(images_at))
        .values_list("canvas", "resourceinstance")
        .distinct()
    ):
        for service_id in images_at[canvas]:
            annotated[service_id].add(canvas)
            resources[service_id].add(resource)
    return {
        service_id: {
            "image_count": sum(
                images_at[url].count(service_id) for url in annotated[service_id]
            ),
            "resource_count": len(resources[service_id]),
        }
        for service_id in annotated
    }


@transaction.atomic
def delete_image(image):
    """Delete an image and close the gap it leaves."""
    service = lock_service(image.service_id)
    if annotated_images(ServiceImage.objects.filter(pk=image.pk)).exists():
        raise OrderingError(
            _("This image has annotations in Arches, so it can't be removed.")
        )
    if (
        Section.objects.filter(first_image=image).exists()
        or Section.objects.filter(last_image=image).exists()
    ):
        raise OrderingError(
            _(
                "This image starts or ends a section. Move the section's edge "
                "first, then remove the image."
            )
        )

    position = image.position
    image.delete()
    ServiceImage.objects.filter(service=service, position__gt=position).update(
        position=F("position") - 1
    )


@transaction.atomic
def delete_service(service):
    service = lock_service(service.pk)
    if annotated_images(service.images.all()).exists():
        raise OrderingError(
            _(
                "Some of this service's images have annotations in Arches, so "
                "the service can't be deleted."
            )
        )
    # Publishing wrote core's copy, so it goes with the service. A service
    # imported from core but never published leaves core's row alone.
    core_copy = service.core_manifest if service.published_versions.exists() else None
    service.delete()
    if core_copy is not None:
        core_copy.delete()

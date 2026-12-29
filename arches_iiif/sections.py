"""Changes to a service's section tree that touch more than one section.

Single-section edits (label, edges, parent) go through the serializer and
Section.clean(). Indent, outdent and delete change several sections at once,
so they live here and lock the service first, like ordering.py.
"""

from django.db import transaction
from django.db.models import F
from django.utils.translation import gettext as _

from arches_iiif.models import Section
from arches_iiif.ordering import OrderingError, lock_service


def sections_in_order(queryset):
    """Order sections by first image; when two start together, longer first."""
    return queryset.annotate(
        first_position=F("first_image__position"),
        last_position=F("last_image__position"),
    ).order_by("first_position", "-last_position", "created_at")


def previous_sibling(section):
    siblings = list(
        sections_in_order(
            Section.objects.filter(
                service_id=section.service_id, parent_id=section.parent_id
            )
        )
    )
    index = next(i for i, sibling in enumerate(siblings) if sibling.pk == section.pk)
    return siblings[index - 1] if index > 0 else None


@transaction.atomic
def indent(section):
    """Put a section inside the section just above it at the same level.

    That section grows to hold it if needed. Returns True if it grew.
    """
    lock_service(section.service_id)
    new_parent = previous_sibling(section)
    if new_parent is None:
        raise OrderingError(_("There is no section just above this one to put it in."))

    # Siblings are ordered by first image, so the one above never starts
    # later than this one: only its end can need to grow.
    grew = section.last_image.position > new_parent.last_image.position
    if grew:
        new_parent.last_image = section.last_image
        new_parent.save(update_fields=["last_image", "updated_at"])

    section.parent = new_parent
    section.save(update_fields=["parent", "updated_at"])
    return grew


@transaction.atomic
def outdent(section):
    """Move a section up a level, next to the section it was inside."""
    lock_service(section.service_id)
    if section.parent_id is None:
        raise OrderingError(_("This section is already at the top level."))
    section.parent_id = section.parent.parent_id
    section.save(update_fields=["parent", "updated_at"])


@transaction.atomic
def delete_section(section, keep_children=True):
    """Delete a section. Its images stay in the service.

    keep_children moves the sections directly inside it up a level;
    otherwise everything inside it is deleted too.
    """
    lock_service(section.service_id)
    if keep_children:
        section.children.update(parent_id=section.parent_id)
    section.delete()

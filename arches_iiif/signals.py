"""Mark a service as having unpublished changes whenever it is edited.

Every edit reaches the database as a save or a delete of the service or one
of its rows, except a whole new order of its images, which ordering.py marks
itself. Publishing clears the mark (publishing.py).
"""

from django.db.models.signals import post_delete, post_save, pre_save
from django.dispatch import receiver

from arches_iiif.models import (
    FieldDefinition,
    FieldValue,
    Section,
    Service,
    ServiceImage,
)

# Saving only these doesn't change what a manifest would show.
NOT_EDITS = frozenset(
    {
        "core_manifest",
        "core_manifest_hash",
        "has_unpublished_changes",
        "is_linked",
        "source_checked_at",
        "updated_at",
    }
)


def mark_edited(service_id):
    Service.objects.filter(pk=service_id, has_unpublished_changes=False).update(
        has_unpublished_changes=True
    )


@receiver(pre_save, sender=Service)
def service_saved(sender, instance, update_fields=None, **kwargs):
    if update_fields is None or not set(update_fields) <= NOT_EDITS:
        instance.has_unpublished_changes = True


@receiver(post_save, sender=ServiceImage)
@receiver(post_delete, sender=ServiceImage)
@receiver(post_save, sender=Section)
@receiver(post_delete, sender=Section)
@receiver(post_save, sender=FieldDefinition)
@receiver(post_delete, sender=FieldDefinition)
def child_edited(sender, instance, **kwargs):
    mark_edited(instance.service_id)


@receiver(post_save, sender=FieldValue)
@receiver(post_delete, sender=FieldValue)
def value_edited(sender, instance, **kwargs):
    mark_edited(
        FieldDefinition.objects.filter(pk=instance.definition_id)
        .values_list("service_id", flat=True)
        .first()
    )

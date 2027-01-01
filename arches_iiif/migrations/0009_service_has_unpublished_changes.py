from django.db import migrations, models
from django.db.models import Max, Q


def mark_edited_services(apps, schema_editor):
    """A published service edited since its live version has changes waiting.

    An estimate from the edit times; the Publish tab corrects it, as it
    compares the manifests themselves.
    """
    Service = apps.get_model("arches_iiif", "Service")
    PublishedVersion = apps.get_model("arches_iiif", "PublishedVersion")
    live = (
        PublishedVersion.objects.values("service_id")
        .annotate(published_at=Max("published_at"))
        .values_list("service_id", "published_at")
    )
    for service_id, published_at in live:
        edited = Service.objects.filter(pk=service_id).filter(
            Q(updated_at__gt=published_at)
            | Q(images__updated_at__gt=published_at)
            | Q(sections__updated_at__gt=published_at)
            | Q(field_definitions__updated_at__gt=published_at)
            | Q(field_definitions__values__updated_at__gt=published_at)
        )
        if edited.exists():
            Service.objects.filter(pk=service_id).update(has_unpublished_changes=True)


class Migration(migrations.Migration):

    dependencies = [
        ("arches_iiif", "0008_service_source_version"),
    ]

    operations = [
        migrations.AddField(
            model_name="service",
            name="has_unpublished_changes",
            field=models.BooleanField(
                default=False,
                help_text="Whether edits have been saved since the live version was published. Set by every edit (signals.py), cleared by publishing, and corrected whenever the Publish tab compares the manifests.",
            ),
        ),
        migrations.RunPython(mark_edited_services, migrations.RunPython.noop),
    ]

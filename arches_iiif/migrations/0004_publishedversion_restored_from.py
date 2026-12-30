from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("arches_iiif", "0003_service_core_manifest_hash"),
    ]

    operations = [
        migrations.AddField(
            model_name="publishedversion",
            name="restored_from",
            field=models.PositiveIntegerField(blank=True, null=True),
        ),
    ]

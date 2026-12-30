from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("arches_iiif", "0004_publishedversion_restored_from"),
    ]

    operations = [
        migrations.AlterField(
            model_name="imageserver",
            name="base_url",
            field=models.URLField(
                help_text="Image API base URL that viewers and manifests use, for example https://arches.example.org/iiifserver/iiif/3/"
            ),
        ),
        migrations.AddField(
            model_name="imageserver",
            name="internal_url",
            field=models.URLField(
                blank=True,
                help_text="How Arches reaches the server, if not at its base URL, for example http://localhost:8182/iiif/3/. Used to test it.",
            ),
        ),
        migrations.AddField(
            model_name="imageserver",
            name="owner",
            field=models.TextField(
                blank=True,
                help_text="Partner servers: the organization that runs it.",
            ),
        ),
        migrations.AddField(
            model_name="imageserver",
            name="contact",
            field=models.TextField(
                blank=True, help_text="Partner servers: who to ask about changes."
            ),
        ),
        migrations.AddField(
            model_name="imageserver",
            name="last_check",
            field=models.JSONField(
                blank=True,
                null=True,
                help_text="The last connection test's checks (see server_checks.py).",
            ),
        ),
        migrations.AddField(
            model_name="imageserver",
            name="last_checked_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
    ]

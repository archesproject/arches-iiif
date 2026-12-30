from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("arches_iiif", "0005_image_server_details"),
    ]

    operations = [
        migrations.AddField(
            model_name="imageserver",
            name="sample_image",
            field=models.URLField(
                blank=True,
                help_text="An image to test the server with until it has images of its own: the one given when it was added.",
            ),
        ),
    ]

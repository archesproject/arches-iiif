from django.db import migrations

PLUGIN_ID = "83fcf5f8-f9ad-4110-aa11-1226724afd1c"


def register_plugin(apps, schema_editor):
    Plugin = apps.get_model("models", "Plugin")
    Plugin.objects.update_or_create(
        pluginid=PLUGIN_ID,
        defaults={
            "name": {"en": "IIIF images"},
            "icon": "fa fa-picture-o",
            "component": "views/components/plugins/arches-iiif",
            "componentname": "arches-iiif",
            "config": {
                "show": True,
                "description": {"en": None},
                "i18n_properties": ["description"],
            },
            "slug": "arches-iiif",
            "sortorder": 0,
            "helptemplate": "",
        },
    )


def unregister_plugin(apps, schema_editor):
    Plugin = apps.get_model("models", "Plugin")
    Plugin.objects.filter(pluginid=PLUGIN_ID).delete()


class Migration(migrations.Migration):
    initial = True

    dependencies = [
        ("models", "8_2_0_migrations"),
    ]

    operations = [
        migrations.RunPython(register_plugin, unregister_plugin),
    ]

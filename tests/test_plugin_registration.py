from django.test import TestCase

from arches.app.models.models import Plugin

PLUGIN_ID = "83fcf5f8-f9ad-4110-aa11-1226724afd1c"


class PluginRegistrationTests(TestCase):
    def test_migration_registers_the_plugin(self):
        plugin = Plugin.objects.get(pluginid=PLUGIN_ID)

        self.assertEqual(plugin.slug, "arches-iiif")
        self.assertEqual(plugin.componentname, "arches-iiif")
        self.assertEqual(plugin.component, "views/components/plugins/arches-iiif")

    def test_core_image_service_manager_is_left_in_place(self):
        self.assertTrue(Plugin.objects.filter(slug="image-service-manager").exists())

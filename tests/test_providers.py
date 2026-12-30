from django.core.exceptions import ValidationError
from django.test import TestCase, override_settings
from django.urls import reverse

from arches_iiif import providers
from arches_iiif.manifests import build_v3

from tests.test_api import APITestCase
from tests.test_manifests import validate_v3
from tests.test_models import add_images, make_service

BASE_URL = "http://testserver/iiif/services/s1"
MUSEUM = {"name": "Example Museum", "homepage": "https://museum.example"}
OWN = [
    {
        "id": "https://archive.example/about",
        "type": "Agent",
        "label": {"en": ["Example Archive"]},
        "logo": [{"id": "https://archive.example/logo.png", "type": "Image"}],
    }
]


class SiteProviderTests(TestCase):
    def test_there_is_none_without_the_setting(self):
        self.assertIsNone(providers.site_provider())

    @override_settings(ARCHES_IIIF_PROVIDER=MUSEUM)
    def test_a_name_and_homepage_make_an_agent(self):
        name = {"none": ["Example Museum"]}
        self.assertEqual(
            providers.site_provider(),
            [
                {
                    "type": "Agent",
                    "label": name,
                    "homepage": [
                        {
                            "id": "https://museum.example",
                            "type": "Text",
                            "label": name,
                            "format": "text/html",
                        }
                    ],
                }
            ],
        )

    @override_settings(
        ARCHES_IIIF_PROVIDER={"name": {"en": ["Museum"]}, "homepage": "not a url"}
    )
    def test_a_language_map_name_and_no_usable_homepage(self):
        self.assertEqual(
            providers.site_provider(),
            [{"type": "Agent", "label": {"en": ["Museum"]}}],
        )

    @override_settings(ARCHES_IIIF_PROVIDER={"name": " ", "homepage": "https://x.org"})
    def test_a_blank_name_is_ignored(self):
        self.assertIsNone(providers.site_provider())


class WithIdsTests(TestCase):
    def test_agents_without_an_id_are_named_after_the_manifest(self):
        agents = [{"type": "Agent"}, OWN[0], {"type": "Agent", "id": ""}]

        named = providers.with_ids(agents, BASE_URL)

        self.assertEqual(
            [agent["id"] for agent in named],
            [
                f"{BASE_URL}/provider",
                "https://archive.example/about",
                f"{BASE_URL}/provider/3",
            ],
        )
        self.assertNotIn("id", agents[0])


class ValidateProviderTests(TestCase):
    def test_none_and_agents_with_labels_are_accepted(self):
        providers.validate_provider(None)
        providers.validate_provider(OWN)
        providers.validate_provider(
            [
                {
                    "label": {"en": ["Museum"]},
                    "homepage": [{"id": "https://museum.example"}],
                }
            ]
        )

    def test_anything_else_is_refused(self):
        refused = {
            "empty list": [],
            "not a list": {"type": "Agent"},
            "not an object": ["Museum"],
            "not an Agent": [{"type": "Person", "label": {"en": ["A"]}}],
            "no name": [{"type": "Agent", "label": {}}],
            "bad label": [{"type": "Agent", "label": {"en": "A"}}],
            "homepage not a list": [
                {"label": {"en": ["A"]}, "homepage": {"id": "https://a.org"}}
            ],
            "homepage not a web address": [
                {"label": {"en": ["A"]}, "homepage": [{"id": "ftp://a.org"}]}
            ],
        }
        for case, value in refused.items():
            with self.subTest(case), self.assertRaises(ValidationError):
                providers.validate_provider(value)


class ManifestProviderTests(TestCase):
    @override_settings(ARCHES_IIIF_PROVIDER=MUSEUM)
    def test_a_service_without_a_provider_gets_the_sites(self):
        service = make_service()
        add_images(service, 1)

        manifest = build_v3(service, BASE_URL)

        validate_v3(manifest)
        self.assertEqual(manifest["provider"][0]["id"], f"{BASE_URL}/provider")
        self.assertEqual(manifest["provider"][0]["label"], {"none": ["Example Museum"]})

    @override_settings(ARCHES_IIIF_PROVIDER=MUSEUM)
    def test_a_services_own_provider_comes_first(self):
        service = make_service()
        service.provider = OWN
        service.save()
        add_images(service, 1)

        manifest = build_v3(service, BASE_URL)

        validate_v3(manifest)
        self.assertEqual(manifest["provider"], OWN)

    def test_no_provider_without_one_or_a_site_default(self):
        service = make_service()
        add_images(service, 1)

        self.assertNotIn("provider", build_v3(service, BASE_URL))


class ProviderAPITests(APITestCase):
    @override_settings(ARCHES_IIIF_PROVIDER=MUSEUM)
    def test_services_show_the_site_default(self):
        service = make_service()

        body = self.client.get(reverse("api_service", args=[service.pk])).json()

        self.assertIsNone(body["provider"])
        self.assertEqual(
            body["site_provider"][0]["label"], {"none": ["Example Museum"]}
        )

    def test_a_provider_is_set_and_cleared(self):
        service = make_service()
        url = reverse("api_service", args=[service.pk])

        set_response = self.client.patch(url, {"provider": OWN}, format="json")
        cleared = self.client.patch(url, {"provider": None}, format="json")

        self.assertEqual(set_response.status_code, 200, set_response.content)
        self.assertEqual(set_response.json()["provider"], OWN)
        self.assertEqual(cleared.status_code, 200, cleared.content)
        service.refresh_from_db()
        self.assertIsNone(service.provider)

    def test_a_provider_without_a_name_is_refused(self):
        service = make_service()

        response = self.client.patch(
            reverse("api_service", args=[service.pk]),
            {"provider": [{"type": "Agent", "label": {}}]},
            format="json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn("provider", response.json())

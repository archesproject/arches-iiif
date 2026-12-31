from django.test import TestCase, override_settings
from django.urls import reverse

from arches_iiif import zoom

from tests.test_api import APITestCase
from tests.test_models import make_service


class MaxZoomTests(TestCase):
    def test_the_default_without_the_setting(self):
        self.assertEqual(zoom.max_zoom(), zoom.DEFAULT_MAX_ZOOM)

    @override_settings(IIIF_MAX_ZOOM=8)
    def test_a_whole_number(self):
        self.assertEqual(zoom.max_zoom(), 8)

    @override_settings(IIIF_MAX_ZOOM=2.5)
    def test_a_fraction(self):
        self.assertEqual(zoom.max_zoom(), 2.5)

    @override_settings(IIIF_MAX_ZOOM=1)
    def test_full_size_is_the_lowest(self):
        self.assertEqual(zoom.max_zoom(), 1)

    def test_unusable_values_give_the_default(self):
        for value in (0.5, 0, -2, "4", True, None):
            with self.subTest(value=value), override_settings(IIIF_MAX_ZOOM=value):
                self.assertEqual(zoom.max_zoom(), zoom.DEFAULT_MAX_ZOOM)


class MaxZoomAPITests(APITestCase):
    @override_settings(IIIF_MAX_ZOOM=6)
    def test_services_show_the_limit(self):
        service = make_service()

        body = self.client.get(reverse("api_service", args=[service.pk])).json()

        self.assertEqual(body["max_zoom"], 6)

    def test_it_cannot_be_changed(self):
        service = make_service()
        url = reverse("api_service", args=[service.pk])

        response = self.client.patch(url, {"max_zoom": 20}, format="json")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["max_zoom"], zoom.DEFAULT_MAX_ZOOM)

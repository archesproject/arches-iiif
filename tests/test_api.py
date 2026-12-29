from unittest import mock

from django.contrib.auth.models import User
from django.test import TestCase
from django.urls import reverse
from rest_framework.test import APIClient

from arches_iiif import ordering
from arches_iiif.models import ImageServer, Section, ServiceImage

from tests.test_models import add_images, make_service


class APITestCase(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.admin = User.objects.create_superuser("iiif-admin", password="x")
        cls.plain_user = User.objects.create_user("iiif-plain", password="x")

    def setUp(self):
        self.client = APIClient()
        self.client.force_authenticate(self.admin)


class AccessTests(APITestCase):
    def test_anonymous_users_are_refused(self):
        self.client.force_authenticate(None)
        response = self.client.get(reverse("api_services"))
        self.assertIn(response.status_code, (401, 403))

    def test_users_without_the_plugin_permission_are_refused(self):
        self.client.force_authenticate(self.plain_user)
        response = self.client.get(reverse("api_services"))
        self.assertEqual(response.status_code, 403)


class ImageServerAPITests(APITestCase):
    def test_lists_the_default_server_first(self):
        ImageServer.objects.create(name="B", kind="partner", base_url="http://b/")
        ImageServer.objects.create(
            name="A local", kind="local", base_url="http://a/", is_default=True
        )

        response = self.client.get(reverse("api_image_servers"))

        self.assertEqual([s["name"] for s in response.json()], ["A local", "B"])


class ServiceAPITests(APITestCase):
    def test_create_and_read_back(self):
        response = self.client.post(
            reverse("api_services"),
            {"label": {"en": ["Ledger"]}, "summary": {"en": ["Four volumes"]}},
            format="json",
        )

        self.assertEqual(response.status_code, 201, response.content)
        body = response.json()
        self.assertEqual(body["label"], {"en": ["Ledger"]})
        self.assertEqual(body["image_count"], 0)
        self.assertIsNone(body["cover_image_service_url"])

    def test_label_must_be_a_language_map(self):
        response = self.client.post(
            reverse("api_services"), {"label": "Ledger"}, format="json"
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("label", response.json())

    def test_list_is_paged_and_searchable(self):
        for name in ("Ledger 1", "Ledger 2", "Meteorite"):
            make_service(name)

        response = self.client.get(
            reverse("api_services"), {"search": "ledger", "limit": 1}
        )

        body = response.json()
        self.assertEqual(body["count"], 2)
        self.assertEqual(len(body["results"]), 1)
        self.assertIsNotNone(body["next"])

    def test_search_also_matches_summaries_and_image_file_names(self):
        by_summary = make_service("Specimens")
        by_summary.summary = {"en": ["Raking light views"]}
        by_summary.save()
        by_file = make_service("Plates")
        images = add_images(by_file, 2)
        for image in images:
            image.file_name = f"raking_{image.position}.jpg"
            image.save()
        make_service("Unrelated")

        body = self.client.get(reverse("api_services"), {"search": "RAKING"}).json()

        self.assertEqual(
            sorted(service["id"] for service in body["results"]),
            sorted([str(by_summary.pk), str(by_file.pk)]),
        )
        self.assertEqual(body["count"], 2)

    def test_counts_images_and_uses_the_first_as_cover(self):
        service = make_service()
        first, second = add_images(service, 2)

        body = self.client.get(reverse("api_service", args=[service.pk])).json()

        self.assertEqual(body["image_count"], 2)
        self.assertEqual(body["cover_image_service_url"], first.image_service_url)

        self.client.patch(
            reverse("api_service", args=[service.pk]),
            {"thumbnail_image": str(second.pk)},
            format="json",
        )
        body = self.client.get(reverse("api_service", args=[service.pk])).json()
        self.assertEqual(body["cover_image_service_url"], second.image_service_url)

    def test_cover_must_be_one_of_its_own_images(self):
        service = make_service()
        (foreign_image,) = add_images(make_service("Other"), 1)

        response = self.client.patch(
            reverse("api_service", args=[service.pk]),
            {"thumbnail_image": str(foreign_image.pk)},
            format="json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn("thumbnail_image", response.json())

    def test_delete(self):
        service = make_service()
        add_images(service, 2)

        response = self.client.delete(reverse("api_service", args=[service.pk]))

        self.assertEqual(response.status_code, 204)
        self.assertFalse(ServiceImage.objects.exists())

    def test_deleting_a_service_with_annotations_is_a_conflict(self):
        service = make_service()
        add_images(service, 1)
        with mock.patch.object(ordering, "annotated_images") as annotated:
            annotated.return_value.exists.return_value = True
            response = self.client.delete(reverse("api_service", args=[service.pk]))

        self.assertEqual(response.status_code, 409)
        self.assertIn("annotations", response.json()["detail"])


class ServiceImageAPITests(APITestCase):
    def setUp(self):
        super().setUp()
        self.service = make_service()
        self.images = add_images(self.service, 3)

    def images_url(self):
        return reverse("api_service_images", args=[self.service.pk])

    def image_url(self, image):
        return reverse("api_service_image", args=[self.service.pk, image.pk])

    def order(self):
        return list(
            ServiceImage.objects.filter(service=self.service)
            .order_by("position")
            .values_list("pk", flat=True)
        )

    def test_list_in_order_with_paging(self):
        body = self.client.get(self.images_url(), {"limit": 2}).json()

        self.assertEqual(body["count"], 3)
        self.assertEqual([image["position"] for image in body["results"]], [1, 2])

    def test_add_at_a_position(self):
        response = self.client.post(
            self.images_url(),
            {
                "position": 1,
                "image_service_url": "http://localhost:8182/iiif/3/new",
                "width": 100,
                "height": 200,
                "label": {"en": ["New"]},
            },
            format="json",
        )

        self.assertEqual(response.status_code, 201, response.content)
        self.assertEqual(response.json()["position"], 1)
        self.assertEqual(len(self.order()), 4)
        self.assertEqual(self.order()[1], self.images[0].pk)

    def test_move_with_patch(self):
        response = self.client.patch(
            self.image_url(self.images[2]), {"position": 1}, format="json"
        )

        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(self.order()[0], self.images[2].pk)

    def test_moving_out_of_range_is_a_conflict(self):
        response = self.client.patch(
            self.image_url(self.images[0]), {"position": 9}, format="json"
        )
        self.assertEqual(response.status_code, 409)

    def test_image_service_url_cannot_change(self):
        response = self.client.patch(
            self.image_url(self.images[0]),
            {"image_service_url": "http://elsewhere/iiif/3/x"},
            format="json",
        )
        self.assertEqual(response.status_code, 400)

    def test_reorder(self):
        new_order = [str(image.pk) for image in reversed(self.images)]

        response = self.client.post(
            reverse("api_service_images_reorder", args=[self.service.pk]),
            {"image_ids": new_order},
            format="json",
        )

        self.assertEqual(response.status_code, 204)
        self.assertEqual([str(pk) for pk in self.order()], new_order)

    def test_a_partial_reorder_is_a_conflict(self):
        response = self.client.post(
            reverse("api_service_images_reorder", args=[self.service.pk]),
            {"image_ids": [str(self.images[0].pk)]},
            format="json",
        )

        self.assertEqual(response.status_code, 409)
        self.assertEqual(len(self.order()), 3)

    def test_deleting_a_section_edge_is_a_conflict_with_a_reason(self):
        Section.objects.create(
            service=self.service,
            first_image=self.images[0],
            last_image=self.images[1],
        )

        response = self.client.delete(self.image_url(self.images[0]))

        self.assertEqual(response.status_code, 409)
        self.assertIn("section", response.json()["detail"])

    def test_images_of_another_service_are_not_found(self):
        (foreign_image,) = add_images(make_service("Other"), 1)
        response = self.client.get(self.image_url(foreign_image))
        self.assertEqual(response.status_code, 404)

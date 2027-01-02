import uuid
from datetime import timedelta
from unittest import mock

from django.contrib.auth.models import User
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient

from arches_iiif import ordering
from arches_iiif.models import ImageServer, Section, Service, ServiceImage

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

    def test_search_matches_titles_and_summaries_but_not_image_names(self):
        by_summary = make_service("Specimens")
        by_summary.summary = {"en": ["Raking light views"]}
        by_summary.save()
        by_title = make_service("Raking light plates")
        by_file = make_service("Plates")
        for image in add_images(by_file, 2):
            image.file_name = f"raking_{image.position}.jpg"
            image.save()
        make_service("Unrelated")

        body = self.client.get(reverse("api_services"), {"search": "RAKING"}).json()

        self.assertEqual(
            sorted(service["id"] for service in body["results"]),
            sorted([str(by_summary.pk), str(by_title.pk)]),
        )

    def test_search_reads_the_texts_not_their_language_keys(self):
        make_service("Ledger")

        body = self.client.get(reverse("api_services"), {"search": "en"}).json()

        self.assertEqual(body["count"], 0)

    def test_search_takes_the_text_literally(self):
        make_service('Folio 3.b "recto" (1830) C:\\scans [50%]')
        make_service("Folio 3xb recto 1830")

        def count(search):
            body = self.client.get(reverse("api_services"), {"search": search}).json()
            return body["count"]

        self.assertEqual(count("3.b"), 1)
        self.assertEqual(count('"RECTO" (1830)'), 1)
        self.assertEqual(count("C:\\scans"), 1)
        self.assertEqual(count("[50%]"), 1)
        self.assertEqual(count(".*"), 0)

    def test_search_finds_services_by_the_status_and_source_words(self):
        make_service("Ledger")
        linked = make_service("Plates")
        linked.source_url = "https://museum.example/manifest"
        linked.is_linked = True
        linked.save()
        copied = make_service("Maps")
        copied.source_url = "https://museum.example/maps"
        copied.save()

        def titles(search):
            body = self.client.get(reverse("api_services"), {"search": search}).json()
            return sorted(service["label"]["en"][0] for service in body["results"])

        self.assertEqual(titles("draft"), ["Ledger", "Maps"])
        self.assertEqual(titles("not published"), ["Ledger", "Maps"])
        self.assertEqual(titles("Follows"), ["Plates"])
        self.assertEqual(titles("partner copy"), ["Maps"])
        self.assertEqual(titles("hosted"), ["Ledger"])
        self.assertEqual(titles("remote"), ["Maps", "Plates"])
        self.assertEqual(titles("up to date"), [])
        # Too short to name a status: "a" is in most of them.
        self.assertEqual(titles("a"), ["Maps", "Plates"])

    def test_list_comes_in_the_order_asked_for(self):
        for name in ("banner", "Atlas", "comet"):
            make_service(name)
        most = make_service("Dune")
        add_images(most, 2)
        untitled_elsewhere = make_service("x")
        untitled_elsewhere.label = {"fr": ["Éclipse"]}
        untitled_elsewhere.save()
        untitled = make_service("x")
        untitled.label = {}
        untitled.save()

        def titles(order):
            body = self.client.get(reverse("api_services"), {"order": order}).json()
            return [
                next(iter(service["label"].values()), [""])[0]
                for service in body["results"]
            ]

        # Untitled last, either way round.
        self.assertEqual(
            titles("title"), ["Atlas", "banner", "comet", "Dune", "Éclipse", ""]
        )
        self.assertEqual(
            titles("title-desc"), ["Éclipse", "Dune", "comet", "banner", "Atlas", ""]
        )
        self.assertEqual(titles("oldest")[:2], ["banner", "Atlas"])
        self.assertEqual(titles("newest")[0], "")
        self.assertEqual(titles("images")[0], "Dune")
        self.assertEqual(titles("edited")[0], "")
        self.assertEqual(titles("nonsense"), titles("edited"))

    def test_list_can_be_limited_to_services_using_a_server(self):
        server = ImageServer.objects.create(
            name="Local", kind="local", base_url="http://local/"
        )
        set_to_it = make_service("Set to it")
        set_to_it.image_server = server
        set_to_it.save()
        with_images = make_service("Images on it")
        for image in add_images(with_images, 2):
            image.image_server = server
            image.save()
        make_service("Elsewhere")

        body = self.client.get(reverse("api_services"), {"server": server.pk}).json()

        self.assertEqual(
            sorted(service["id"] for service in body["results"]),
            sorted([str(set_to_it.pk), str(with_images.pk)]),
        )
        self.assertEqual(
            body["results"][0]["image_count"] + body["results"][1]["image_count"], 2
        )

    def test_list_can_be_limited_to_services_edited_since(self):
        old = make_service("Old")
        Service.objects.filter(pk=old.pk).update(
            updated_at=timezone.now() - timedelta(days=40)
        )
        recent = make_service("Recent")
        since = (timezone.now() - timedelta(days=7)).isoformat()

        body = self.client.get(reverse("api_services"), {"edited_since": since}).json()
        naive = self.client.get(
            reverse("api_services"), {"edited_since": "2000-01-01T00:00:00"}
        ).json()

        self.assertEqual(
            [service["id"] for service in body["results"]], [str(recent.pk)]
        )
        self.assertEqual(naive["count"], 2)

    def test_malformed_filters_are_refused(self):
        bad_server = self.client.get(reverse("api_services"), {"server": "nope"})
        bad_date = self.client.get(reverse("api_services"), {"edited_since": "soon"})

        self.assertEqual(bad_server.status_code, 400)
        self.assertIn("server", bad_server.json())
        self.assertEqual(bad_date.status_code, 400)
        self.assertIn("edited_since", bad_date.json())

    def test_list_can_be_limited_to_services_from_here_or_from_partners(self):
        hosted = make_service("Ledger")
        linked = make_service("Partner's ledger")
        linked.source_url = "https://museum.example/manifest"
        linked.is_linked = True
        linked.save()
        copied = make_service("Partner's plates")
        copied.source_url = "https://museum.example/plates"
        copied.save()

        def ids(source):
            body = self.client.get(reverse("api_services"), {"source": source}).json()
            return sorted(service["id"] for service in body["results"])

        self.assertEqual(ids("hosted"), [str(hosted.pk)])
        self.assertEqual(ids("remote"), sorted([str(linked.pk), str(copied.pk)]))
        self.assertEqual(len(ids("")), 3)

    def test_a_service_made_here_names_no_source_servers(self):
        service = make_service()
        add_images(service, 1)

        body = self.client.get(reverse("api_service", args=[service.pk])).json()

        self.assertEqual(body["source_servers"], [])
        self.assertEqual(body["source_version"], "")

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

    def test_counts_top_level_sections(self):
        service = make_service()
        first, second, third = add_images(service, 3)
        part = Section.objects.create(
            service=service, first_image=first, last_image=second
        )
        Section.objects.create(
            service=service, parent=part, first_image=first, last_image=first
        )
        Section.objects.create(service=service, first_image=third, last_image=third)

        body = self.client.get(reverse("api_service", args=[service.pk])).json()

        self.assertEqual(body["section_count"], 2)
        self.assertEqual(body["image_count"], 3)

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

    def test_a_service_without_annotations_says_so(self):
        service = make_service()
        add_images(service, 1)

        response = self.client.get(reverse("api_service", args=[service.pk]))

        self.assertEqual(
            response.json()["annotations"], {"image_count": 0, "resource_count": 0}
        )

    def test_counts_annotated_images_and_their_resources(self):
        service = make_service()
        add_images(service, 3)
        counts = {service.pk: {"image_count": 2, "resource_count": 1}}
        with mock.patch.object(
            ordering, "annotation_counts", return_value=counts
        ) as counted:
            response = self.client.get(reverse("api_service", args=[service.pk]))

        counted.assert_called_once_with([service.pk])
        self.assertEqual(
            response.json()["annotations"], {"image_count": 2, "resource_count": 1}
        )

    def test_the_list_counts_annotations_once_for_its_page(self):
        annotated = make_service("Annotated")
        add_images(annotated, 2)
        plain = make_service("Plain")
        counts = {annotated.pk: {"image_count": 1, "resource_count": 3}}
        with mock.patch.object(
            ordering, "annotation_counts", return_value=counts
        ) as counted:
            body = self.client.get(reverse("api_services")).json()

        counted.assert_called_once()
        self.assertEqual(
            sorted(counted.call_args.args[0]), sorted([annotated.pk, plain.pk])
        )
        self.assertEqual(
            {
                service["label"]["en"][0]: service["annotations"]
                for service in body["results"]
            },
            {
                "Annotated": {"image_count": 1, "resource_count": 3},
                "Plain": {"image_count": 0, "resource_count": 0},
            },
        )

    def test_a_partners_service_in_the_list_names_its_servers(self):
        partner = ImageServer.objects.create(
            name="Museum", kind="partner", base_url="https://museum.example/iiif/"
        )
        copied = make_service("Copy")
        copied.source_url = "https://museum.example/manifest"
        copied.save()
        for image in add_images(copied, 2):
            image.image_server = partner
            image.save()
        # Its images on no server yet: none to name.
        empty = make_service("Empty copy")
        empty.source_url = "https://museum.example/other"
        empty.save()

        body = self.client.get(reverse("api_services")).json()

        servers = {
            service["label"]["en"][0]: service["source_servers"]
            for service in body["results"]
        }
        self.assertEqual(servers["Empty copy"], [])
        self.assertEqual(
            servers["Copy"],
            [{"id": str(partner.pk), "name": "Museum", "kind": "partner", "owner": ""}],
        )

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


class ServiceNeighboursAPITests(APITestCase):
    def neighbours(self, service):
        response = self.client.get(reverse("api_service_neighbours", args=[service.pk]))
        self.assertEqual(response.status_code, 200)
        return response.json()

    def make_services_in_library_order(self, *labels):
        services = [make_service(label) for label in labels]
        # Most recently changed first: give the first the latest time.
        for age, service in enumerate(services):
            Service.objects.filter(pk=service.pk).update(
                updated_at=timezone.now() - timedelta(minutes=age)
            )
        return services

    def test_previous_and_next_follow_the_library_order(self):
        newest, middle, oldest = self.make_services_in_library_order(
            "Newest", "Middle", "Oldest"
        )

        body = self.neighbours(middle)

        self.assertEqual(body["position"], 2)
        self.assertEqual(body["count"], 3)
        self.assertEqual(
            body["previous"], {"id": str(newest.pk), "label": {"en": ["Newest"]}}
        )
        self.assertEqual(body["next"]["id"], str(oldest.pk))
        library = self.client.get(reverse("api_services")).json()["results"]
        self.assertEqual(
            [service["id"] for service in library],
            [str(newest.pk), str(middle.pk), str(oldest.pk)],
        )

    def test_wraps_around_at_either_end(self):
        newest, middle, oldest = self.make_services_in_library_order(
            "Newest", "Middle", "Oldest"
        )

        first = self.neighbours(newest)
        last = self.neighbours(oldest)

        self.assertEqual(first["position"], 1)
        self.assertEqual(first["previous"]["id"], str(oldest.pk))
        self.assertEqual(first["next"]["id"], str(middle.pk))
        self.assertEqual(last["position"], 3)
        self.assertEqual(last["previous"]["id"], str(middle.pk))
        self.assertEqual(last["next"]["id"], str(newest.pk))

    def test_services_changed_at_the_same_time_are_ordered_by_id(self):
        services = [make_service(label) for label in ("A", "B", "C")]
        Service.objects.update(updated_at=timezone.now())
        first, second, third = sorted(services, key=lambda service: service.pk)

        body = self.neighbours(second)

        self.assertEqual(body["position"], 2)
        self.assertEqual(body["previous"]["id"], str(first.pk))
        self.assertEqual(body["next"]["id"], str(third.pk))

    def test_the_only_service_has_no_neighbours(self):
        service = make_service()

        body = self.neighbours(service)

        self.assertEqual(
            body, {"position": 1, "count": 1, "previous": None, "next": None}
        )

    def test_an_unknown_service_is_not_found(self):
        response = self.client.get(
            reverse("api_service_neighbours", args=[uuid.uuid4()])
        )

        self.assertEqual(response.status_code, 404)

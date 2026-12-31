import time
from unittest import mock

import requests
from django.test import TestCase
from django.urls import reverse

from arches_iiif import checks, publishing
from arches_iiif.models import FieldDefinition, FieldValue, Section, ServiceImage

from tests.test_api import APITestCase
from tests.test_models import add_images, make_service
from tests.test_publishing import ROOT, publish


def responds(image):
    return True


def codes(found, level=None):
    return [each["code"] for each in found if level is None or each["level"] == level]


def labelled_images(service, count):
    images = add_images(service, count)
    for image in images:
        image.label = {"en": [f"p. {image.position}"]}
        image.rights = "http://rightsstatements.org/vocab/InC/1.0/"
        image.summary = {"en": ["A page"]}
        image.save()
    return images


def add_section(service, images, first, last, parent=None):
    return Section.objects.create(
        service=service,
        parent=parent,
        label={"en": [f"{first}-{last}"]},
        first_image=images[first - 1],
        last_image=images[last - 1],
    )


class ProblemTests(TestCase):
    def test_a_service_with_images_and_a_title_has_no_problems(self):
        service = make_service()
        add_images(service, 1)

        self.assertEqual(checks.problems(service), [])

    def test_no_images_and_no_title_are_problems(self):
        service = make_service()
        service.label = {"en": [""]}
        service.save()

        self.assertEqual(
            codes(checks.problems(service), checks.PROBLEM),
            ["no_images", "no_label"],
        )

    def test_publishing_an_untitled_service_is_refused(self):
        service = make_service()
        service.label = {}
        service.save()
        add_images(service, 1)

        with self.assertRaisesMessage(publishing.NotPublishable, "title"):
            publish(service)


class CheckTests(TestCase):
    def test_a_complete_service_passes(self):
        service = make_service()
        service.rights = "http://creativecommons.org/publicdomain/mark/1.0/"
        service.save()
        labelled_images(service, 3)

        found = checks.run_checks(service, responds)

        self.assertEqual(
            found,
            [
                {"code": "images_respond", "level": "passed", "count": 3},
                {"code": "images_labelled", "level": "passed"},
                {"code": "images_with_rights", "level": "passed"},
            ],
        )

    def test_missing_metadata_is_a_warning(self):
        service = make_service()
        images = labelled_images(service, 4)
        images[0].label = {"en": []}
        images[0].save()
        images[1].rights = ""
        images[1].summary = {}
        images[1].save()

        found = {each["code"]: each for each in checks.run_checks(service, responds)}

        self.assertEqual(found["images_without_label"]["count"], 1)
        self.assertEqual(found["images_without_rights"]["count"], 1)
        self.assertFalse(found["images_without_rights"]["service_has_rights"])
        self.assertEqual(found["images_without_summary"]["count"], 1)
        self.assertEqual(found["images_without_label"]["level"], checks.WARNING)

    def test_problems_come_first_and_passed_checks_last(self):
        service = make_service()
        service.label = {}
        service.save()
        images = labelled_images(service, 2)
        images[0].label = {}
        images[0].save()

        found = checks.run_checks(service, responds)

        self.assertEqual(
            [each["level"] for each in found],
            ["problem", "warning", "passed", "passed"],
        )

    def test_a_service_without_images_skips_the_image_checks(self):
        service = make_service()

        self.assertEqual(codes(checks.run_checks(service, responds)), ["no_images"])

    def test_images_that_dont_respond_are_listed_in_order(self):
        service = make_service()
        images = labelled_images(service, 4)
        failing = {images[3].pk, images[1].pk}

        found = checks.run_checks(service, lambda image: image.pk not in failing)

        (image_check,) = [c for c in found if c["code"] == "images_not_responding"]
        self.assertEqual((image_check["count"], image_check["total"]), (2, 4))
        self.assertEqual(
            image_check["image_ids"], [str(images[1].pk), str(images[3].pk)]
        )

    def test_an_image_check_that_fails_counts_as_not_responding(self):
        service = make_service()
        labelled_images(service, 1)

        def broken(image):
            raise ValueError("no")

        found = checks.run_checks(service, broken)

        self.assertIn("images_not_responding", codes(found))

    def test_images_still_unanswered_at_the_deadline_dont_respond(self):
        service = make_service()
        images = labelled_images(service, 2)

        def slow(image):
            if image.pk == images[0].pk:
                time.sleep(0.5)
            return True

        with mock.patch.object(checks, "IMAGE_DEADLINE", 0.1):
            failed = checks.unreachable(images, slow)

        self.assertEqual(failed, [images[0]])

    def test_images_outside_every_section_are_a_note_after_the_warnings(self):
        service = make_service()
        images = labelled_images(service, 6)
        top = add_section(service, images, 1, 2)
        add_section(service, images, 1, 1, parent=top)
        add_section(service, images, 4, 5)

        images[0].summary = {}
        images[0].save()

        found = checks.run_checks(service, responds)
        by_code = {each["code"]: each for each in found}

        self.assertEqual(by_code["images_not_in_section"]["count"], 2)
        self.assertEqual(by_code["images_not_in_section"]["level"], checks.INFO)
        self.assertEqual(
            [each["level"] for each in found],
            sorted(
                (each["level"] for each in found),
                key=[checks.WARNING, checks.INFO, checks.PASSED].index,
            ),
        )
        self.assertEqual(
            codes(found).index("images_not_in_section"),
            codes(found).index("images_without_summary") + 1,
        )

    def test_images_all_in_sections_raise_no_note(self):
        service = make_service()
        images = labelled_images(service, 2)
        add_section(service, images, 1, 2)

        self.assertNotIn(
            "images_not_in_section", codes(checks.run_checks(service, responds))
        )

    def test_a_large_service_without_sections_gets_a_warning(self):
        small, large = make_service("Small"), make_service("Large")
        add_images(small, checks.MANY_IMAGES - 1)
        add_images(large, checks.MANY_IMAGES)

        self.assertNotIn("no_sections", codes(checks.run_checks(small, responds)))
        self.assertIn("no_sections", codes(checks.run_checks(large, responds)))


class ImageRespondsTests(TestCase):
    def setUp(self):
        service = make_service()
        (self.image,) = add_images(service, 1)

    def test_fetches_info_json(self):
        with mock.patch.object(checks.requests, "get") as get:
            get.return_value.ok = True

            self.assertTrue(checks.image_responds(self.image))

        get.assert_called_once_with(
            f"{self.image.image_service_url}/info.json", timeout=checks.IMAGE_TIMEOUT
        )

    def test_an_error_status_or_a_timeout_doesnt_respond(self):
        with mock.patch.object(checks.requests, "get") as get:
            get.return_value.ok = False
            self.assertFalse(checks.image_responds(self.image))

            get.side_effect = requests.Timeout()
            self.assertFalse(checks.image_responds(self.image))
            self.assertEqual(get.call_count, 2)

    def test_a_refused_connection_is_tried_once_more(self):
        with mock.patch.object(checks.requests, "get") as get:
            answer = mock.Mock(ok=True)
            get.side_effect = [requests.ConnectionError(), answer]
            self.assertTrue(checks.image_responds(self.image))

            get.side_effect = requests.ConnectionError()
            self.assertFalse(checks.image_responds(self.image))

        self.assertEqual(get.call_count, 2 + checks.IMAGE_ATTEMPTS)


class ChangesTests(TestCase):
    def setUp(self):
        self.service = make_service()
        self.images = labelled_images(self.service, 4)
        self.section = add_section(self.service, self.images, 1, 2)
        self.inner = add_section(self.service, self.images, 1, 1, parent=self.section)
        self.live = publish(self.service)

    def changes(self):
        return checks.changes(self.service, f"{ROOT}/{self.service.pk}", self.live)

    def test_nothing_changed(self):
        self.assertEqual(self.changes(), [])

    def test_service_properties_are_listed_in_the_tabs_order(self):
        self.service.rights = "http://creativecommons.org/licenses/by/4.0/"
        self.service.summary = {"en": ["Four volumes"]}
        self.service.label = {"en": ["Renamed"]}
        self.service.save()
        field = FieldDefinition.objects.create(
            service=self.service, level="service", label={"en": ["Box"]}, position=1
        )
        FieldValue.objects.create(definition=field, value={"en": ["4"]})

        self.assertEqual(
            self.changes(),
            [
                {
                    "code": "service_changed",
                    "properties": ["label", "summary", "metadata", "rights"],
                }
            ],
        )

    def test_unknown_properties_come_after_known_ones(self):
        self.service.extra_properties = {"homepage": [{"id": "https://x"}]}
        self.service.label = {"en": ["Renamed"]}
        self.service.save()

        (change,) = self.changes()

        self.assertEqual(change["properties"], ["label", "homepage"])

    def test_images_added_removed_changed_and_reordered(self):
        image = self.images[2]
        image.label = {"en": ["Changed"]}
        image.save()
        ServiceImage.objects.create(
            service=self.service,
            position=5,
            image_service_url="http://localhost:8182/iiif/3/new",
            width=10,
            height=10,
        )
        self.images[3].delete()
        self.live.manifest_v3["items"].reverse()

        found = self.changes()

        self.assertEqual(
            found,
            [
                {"code": "images_added", "count": 1},
                {"code": "images_removed", "count": 1},
                {"code": "images_changed", "count": 1},
                {"code": "images_reordered"},
            ],
        )

    def test_sections_added_removed_and_changed(self):
        self.inner.label = {"en": ["Renamed"]}
        self.inner.save()
        add_section(self.service, self.images, 3, 4)

        self.assertEqual(
            self.changes(),
            [
                {"code": "sections_added", "count": 1},
                {"code": "sections_changed", "count": 1},
            ],
        )

        self.inner.delete()

        self.assertEqual(
            codes(self.changes()),
            ["sections_added", "sections_removed", "sections_changed"],
        )


class ChecksAPITests(APITestCase):
    def test_lists_the_checks(self):
        service = make_service()
        add_images(service, 1)

        with mock.patch.object(checks, "image_responds", return_value=True):
            response = self.client.get(reverse("api_service_checks", args=[service.pk]))

        self.assertEqual(response.status_code, 200)
        self.assertIn("images_respond", codes(response.json()["checks"]))

    def test_changes_are_null_before_the_first_publish(self):
        service = make_service()
        add_images(service, 1)

        response = self.client.get(reverse("api_service_changes", args=[service.pk]))

        self.assertEqual(response.json(), {"live_version": None, "changes": None})

    def test_changes_since_the_live_version(self):
        service = make_service()
        add_images(service, 1)
        self.client.post(reverse("api_service_publish", args=[service.pk]))
        service.label = {"en": ["Renamed"]}
        service.save()

        response = self.client.get(reverse("api_service_changes", args=[service.pk]))

        self.assertEqual(
            response.json(),
            {
                "live_version": 1,
                "changes": [{"code": "service_changed", "properties": ["label"]}],
            },
        )

    def test_publishing_an_untitled_service_is_a_conflict(self):
        service = make_service()
        service.label = {}
        service.save()
        add_images(service, 1)

        response = self.client.post(reverse("api_service_publish", args=[service.pk]))

        self.assertEqual(response.status_code, 409)
        self.assertEqual(
            response.json()["detail"], "Give the service a title before publishing."
        )

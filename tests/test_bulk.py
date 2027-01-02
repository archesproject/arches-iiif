import uuid
from unittest import mock

from django.urls import reverse

from arches_iiif import bulk, ordering
from arches_iiif.models import PublishedVersion, Service

from tests.test_api import APITestCase
from tests.test_models import add_images, make_service


def check(client, selection):
    return client.post(reverse("api_services_bulk_check"), selection, format="json")


def act(client, action, ids):
    return client.post(
        reverse("api_services_bulk_action", args=[action]),
        {"ids": [str(service_id) for service_id in ids]},
        format="json",
    )


class BulkCheckTests(APITestCase):
    def make_library(self):
        """One service in each state the library shows."""
        self.draft = make_service("Draft")
        add_images(self.draft, 2)
        self.empty = make_service("Empty")
        self.untitled = Service.objects.create(label={"en": [" "]})
        add_images(self.untitled, 1)
        self.waiting = make_service("Waiting")
        add_images(self.waiting, 1)
        self.current = make_service("Current")
        add_images(self.current, 1)
        for service, changes in ((self.waiting, True), (self.current, False)):
            PublishedVersion.objects.create(
                service=service, number=1, manifest_v3={}, manifest_v2={}
            )
            Service.objects.filter(pk=service.pk).update(
                has_unpublished_changes=changes
            )
        self.linked = make_service("Linked")
        self.linked.is_linked = True
        self.linked.source_url = "https://museum.example/manifest"
        self.linked.save()

    def test_says_what_each_action_would_do(self):
        self.make_library()
        ids = [
            str(service.pk)
            for service in (
                self.draft,
                self.empty,
                self.untitled,
                self.waiting,
                self.current,
                self.linked,
            )
        ]

        body = check(self.client, {"ids": ids}).json()

        self.assertEqual(body["count"], 6)
        self.assertEqual(
            sorted(body["publish"]["ids"]),
            sorted([str(self.draft.pk), str(self.waiting.pk)]),
        )
        self.assertEqual(
            body["publish"]["skipped"],
            {"no_images": 1, "no_title": 1, "up_to_date": 1, "linked": 1},
        )
        delete = body["delete"]
        self.assertEqual(len(delete["ids"]), 6)
        self.assertEqual(
            (delete["drafts"], delete["published"], delete["linked"]), (3, 2, 1)
        )
        self.assertEqual(delete["skipped"], {"annotated": 0})

    def test_delete_skips_services_with_annotated_images(self):
        kept = make_service("Annotated")
        other = make_service("Plain")

        with mock.patch.object(
            ordering,
            "annotation_counts",
            return_value={kept.pk: {"image_count": 1, "resource_count": 1}},
        ):
            body = check(self.client, {"ids": [str(kept.pk), str(other.pk)]}).json()

        self.assertEqual(body["delete"]["ids"], [str(other.pk)])
        self.assertEqual(body["delete"]["skipped"], {"annotated": 1})

    def test_selects_what_the_filters_match_less_those_unticked(self):
        self.make_library()

        body = check(
            self.client,
            {
                "filters": {"status": "draft", "search": ""},
                "exclude": [str(self.empty.pk)],
            },
        ).json()

        self.assertEqual(body["count"], 2)
        self.assertEqual(
            sorted(body["delete"]["ids"]),
            sorted([str(self.draft.pk), str(self.untitled.pk)]),
        )

    def test_the_ids_follow_the_library_order(self):
        first = make_service("First")
        second = make_service("Second")
        second.save()

        body = check(self.client, {"ids": [str(first.pk), str(second.pk)]}).json()

        self.assertEqual(body["delete"]["ids"], [str(second.pk), str(first.pk)])

    def test_needs_either_ids_or_filters(self):
        for selection in ({}, {"ids": [], "filters": {}}):
            with self.subTest(selection=selection):
                self.assertEqual(check(self.client, selection).status_code, 400)

    def test_a_malformed_filter_is_refused(self):
        response = check(self.client, {"filters": {"server": "nope"}})

        self.assertEqual(response.status_code, 400)
        self.assertIn("server", response.json())

    def test_needs_the_plugin_permission(self):
        self.client.force_authenticate(self.plain_user)

        self.assertEqual(check(self.client, {"ids": []}).status_code, 403)


class BulkActionTests(APITestCase):
    def test_publishes_each_service_and_reports_those_it_could_not(self):
        ready = make_service("Ready")
        add_images(ready, 1)
        empty = make_service("Empty")
        linked = make_service("Linked")
        linked.is_linked = True
        linked.save()

        response = act(self.client, "publish", [ready.pk, empty.pk, linked.pk])

        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body["done"], [str(ready.pk)])
        self.assertEqual(
            [(failed["id"], failed["label"]) for failed in body["failed"]],
            [(str(empty.pk), {"en": ["Empty"]}), (str(linked.pk), {"en": ["Linked"]})],
        )
        self.assertEqual(body["failed"][0]["reason"], "Add images before publishing.")
        self.assertIn("partner", body["failed"][1]["reason"])
        self.assertEqual(ready.published_versions.count(), 1)

    def test_deletes_each_service_and_reports_those_it_could_not(self):
        plain = make_service("Plain")
        annotated = make_service("Annotated")
        real_delete = ordering.delete_service

        def delete(service):
            if service.pk == annotated.pk:
                raise ordering.OrderingError("Some of this service's images...")
            real_delete(service)

        with mock.patch.object(ordering, "delete_service", side_effect=delete):
            body = act(self.client, "delete", [plain.pk, annotated.pk]).json()

        self.assertEqual(body["done"], [str(plain.pk)])
        self.assertEqual(body["failed"][0]["id"], str(annotated.pk))
        self.assertFalse(Service.objects.filter(pk=plain.pk).exists())
        self.assertTrue(Service.objects.filter(pk=annotated.pk).exists())

    def test_a_service_already_gone_is_reported(self):
        missing = uuid.uuid4()
        vanishing = make_service("Vanishing")

        def delete(service):
            raise Service.DoesNotExist

        with mock.patch.object(ordering, "delete_service", side_effect=delete):
            body = act(self.client, "delete", [missing, vanishing.pk]).json()

        self.assertEqual(body["done"], [])
        self.assertEqual(
            [(failed["id"], failed["label"]) for failed in body["failed"]],
            [(str(missing), {}), (str(vanishing.pk), {})],
        )
        self.assertEqual(body["failed"][0]["reason"], "It was already deleted.")

    def test_refuses_an_unknown_action_and_oversized_or_empty_batches(self):
        service = make_service()
        too_many = [uuid.uuid4() for _ in range(bulk.BATCH_SIZE + 1)]

        self.assertEqual(act(self.client, "archive", [service.pk]).status_code, 404)
        self.assertEqual(act(self.client, "delete", too_many).status_code, 400)
        self.assertEqual(act(self.client, "delete", []).status_code, 400)
        self.assertTrue(Service.objects.filter(pk=service.pk).exists())

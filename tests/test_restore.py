from django.contrib.auth.models import AnonymousUser
from django.test import TestCase
from django.urls import reverse

from arches_iiif import publishing
from arches_iiif.models import PublishedVersion

from tests.test_api import APITestCase
from tests.test_models import add_images, make_service
from tests.test_publishing import publish


def rename(service, label):
    service.label = {"en": [label]}
    service.save()


class RestoreTests(TestCase):
    def setUp(self):
        self.service = make_service()
        add_images(self.service, 2)
        self.first = publish(self.service)
        rename(self.service, "Renamed")
        self.second = publish(self.service)

    def test_publishes_the_old_manifests_as_the_next_version(self):
        version = publishing.restore(
            self.service, 1, AnonymousUser(), note="Back to the first title"
        )

        self.assertEqual(
            (version.number, version.restored_from, version.note),
            (3, 1, "Back to the first title"),
        )
        self.assertEqual(version.manifest_v3, self.first.manifest_v3)
        self.assertEqual(version.manifest_v2, self.first.manifest_v2)
        self.assertEqual(publishing.live_version(self.service.pk), version)

    def test_leaves_the_services_edits_alone(self):
        publishing.restore(self.service, 1, AnonymousUser())

        self.service.refresh_from_db()
        self.assertEqual(self.service.label, {"en": ["Renamed"]})

    def test_writes_the_old_copy_to_core(self):
        publishing.restore(self.service, 1, AnonymousUser())

        self.service.refresh_from_db()
        self.assertEqual(self.service.core_manifest.manifest, self.first.manifest_v2)

    def test_the_live_version_cant_be_restored(self):
        with self.assertRaisesMessage(
            publishing.NotPublishable, "Version 2 is already live."
        ):
            publishing.restore(self.service, 2, AnonymousUser())

    def test_a_missing_version_isnt_found(self):
        with self.assertRaises(PublishedVersion.DoesNotExist):
            publishing.restore(self.service, 9, AnonymousUser())


class VersionAPITests(APITestCase):
    def setUp(self):
        super().setUp()
        self.service = make_service()
        add_images(self.service, 2)
        self.first = publish(self.service, self.admin, note="One")
        rename(self.service, "Renamed")
        publish(self.service)

    def url(self, number):
        return reverse("api_service_version", args=[self.service.pk, number])

    def restore_url(self, number):
        return reverse("api_service_version_restore", args=[self.service.pk, number])

    def test_a_version_has_its_manifests_and_what_restoring_would_change(self):
        response = self.client.get(self.url(1))

        self.assertEqual(response.status_code, 200, response.content)
        body = response.json()
        self.assertEqual(
            (body["number"], body["note"], body["published_by"]),
            (1, "One", "iiif-admin"),
        )
        self.assertEqual(body["manifest_v3"], self.first.manifest_v3)
        self.assertEqual(body["manifest_v2"], self.first.manifest_v2)
        self.assertEqual(
            body["changes_from_live"],
            [{"code": "service_changed", "properties": ["label"]}],
        )

    def test_the_live_version_has_nothing_to_compare(self):
        response = self.client.get(self.url(2))

        self.assertIsNone(response.json()["changes_from_live"])

    def test_a_missing_version_isnt_found(self):
        self.assertEqual(self.client.get(self.url(9)).status_code, 404)
        self.assertEqual(
            self.client.post(self.restore_url(9), format="json").status_code, 404
        )

    def test_restoring_returns_the_new_version(self):
        response = self.client.post(
            self.restore_url(1), {"note": "Undo the rename"}, format="json"
        )

        self.assertEqual(response.status_code, 201, response.content)
        body = response.json()
        self.assertEqual(
            (body["number"], body["restored_from"], body["note"]),
            (3, 1, "Undo the rename"),
        )
        public = self.client.get(reverse("iiif_manifest", args=[self.service.pk]))
        self.assertEqual(public.json()["label"], {"en": ["Ledger"]})

    def test_restoring_the_live_version_is_a_conflict(self):
        response = self.client.post(self.restore_url(2), format="json")

        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.json()["detail"], "Version 2 is already live.")

    def test_the_versions_list_says_what_was_restored(self):
        self.client.post(self.restore_url(1), format="json")

        response = self.client.get(
            reverse("api_service_versions", args=[self.service.pk])
        )

        self.assertEqual([v["restored_from"] for v in response.json()], [1, None, None])

    def test_restoring_needs_the_plugin_permission(self):
        self.client.force_authenticate(self.plain_user)

        self.assertEqual(self.client.get(self.url(1)).status_code, 403)
        self.assertEqual(
            self.client.post(self.restore_url(1), format="json").status_code, 403
        )
        self.assertEqual(PublishedVersion.objects.count(), 2)

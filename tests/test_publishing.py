from django.contrib.auth.models import AnonymousUser
from django.test import TestCase
from django.urls import reverse
from rest_framework.test import APIClient

from arches.app.models.models import IIIFManifest

from arches_iiif import publishing
from arches_iiif.importer import Status, manifest_hash
from arches_iiif.models import PublishedVersion, Service

from tests.test_api import APITestCase
from tests.test_importer import core_manifest, import_one
from tests.test_models import add_images, make_service

ROOT = "http://testserver/iiif/services"


def publish(service, user=None, note=""):
    return publishing.publish(
        service, user or AnonymousUser(), f"{ROOT}/{service.pk}", note=note
    )


class PublishTests(TestCase):
    def test_versions_are_numbered_from_one(self):
        service = make_service()
        add_images(service, 2)

        first = publish(service, note="First go")
        second = publish(service)

        self.assertEqual((first.number, second.number), (1, 2))
        self.assertEqual(first.note, "First go")
        self.assertIsNone(first.published_by)

    def test_freezes_both_manifests_under_the_public_root(self):
        service = make_service()
        add_images(service, 2)

        version = publish(service)

        root = f"{ROOT}/{service.pk}"
        self.assertEqual(version.manifest_v3["id"], f"{root}/manifest")
        self.assertEqual(version.manifest_v2["@id"], f"{root}/manifest/v2")
        self.assertEqual(len(version.manifest_v3["items"]), 2)

    def test_later_edits_leave_a_published_version_alone(self):
        service = make_service()
        add_images(service, 1)
        version = publish(service)

        service.label = {"en": ["Renamed"]}
        service.save()

        version.refresh_from_db()
        self.assertEqual(version.manifest_v3["label"], {"en": ["Ledger"]})

    def test_a_service_without_images_cant_be_published(self):
        service = make_service()

        with self.assertRaises(publishing.NotPublishable):
            publish(service)

        self.assertFalse(PublishedVersion.objects.exists())

    def test_live_version_is_the_latest(self):
        service = make_service()
        add_images(service, 1)
        self.assertIsNone(publishing.live_version(service.pk))

        publish(service)
        latest = publish(service)

        self.assertEqual(publishing.live_version(service.pk), latest)


class CoreCopyTests(TestCase):
    def test_publishing_creates_cores_row_with_the_same_id(self):
        service = make_service()
        service.summary = {"en": ["Four volumes"]}
        service.save()
        add_images(service, 2)
        updated_at = service.updated_at

        version = publish(service)

        service.refresh_from_db()
        row = service.core_manifest
        self.assertEqual(row.globalid, service.pk)
        self.assertEqual(row.url, f"/manifest/{service.pk}")
        self.assertEqual((row.label, row.description), ("Ledger", "Four volumes"))
        self.assertEqual(row.manifest, version.manifest_v2)
        self.assertEqual(service.core_manifest_hash, manifest_hash(row.manifest))
        self.assertEqual(service.updated_at, updated_at)

    def test_publishing_again_updates_the_same_row(self):
        service = make_service()
        add_images(service, 1)
        publish(service)

        service.label = {"en": ["Renamed"]}
        service.save()
        publish(service)

        row = IIIFManifest.objects.get(globalid=service.pk)
        self.assertEqual(row.label, "Renamed")
        self.assertEqual(IIIFManifest.objects.filter(globalid=service.pk).count(), 1)

    def test_an_imported_service_keeps_cores_address(self):
        row = core_manifest()
        import_one(row)
        service = Service.objects.get(pk=row.globalid)
        service.label = {"en": ["Ledger, edited"]}
        service.save()

        publish(service)

        row.refresh_from_db()
        self.assertEqual(row.url, f"/manifest/{row.globalid}")
        self.assertEqual(row.label, "Ledger, edited")
        # Core's annotations find images by their image service ID.
        self.assertEqual(
            row.manifest["sequences"][0]["canvases"][0]["images"][0]["resource"][
                "service"
            ]["@id"],
            service.images.first().image_service_url,
        )

    def test_reimporting_doesnt_see_the_published_copy_as_changed(self):
        row = core_manifest()
        import_one(row)
        publish(Service.objects.get(pk=row.globalid))

        row.refresh_from_db()
        self.assertEqual(import_one(row).status, Status.UNCHANGED)

    def test_an_unlinked_row_with_the_services_id_is_reused(self):
        service = make_service()
        add_images(service, 1)
        IIIFManifest.objects.create(
            label="Old", url="/manifest/old", manifest={}, globalid=service.pk
        )

        publish(service)

        service.refresh_from_db()
        self.assertEqual(service.core_manifest.url, "/manifest/old")
        self.assertEqual(IIIFManifest.objects.filter(globalid=service.pk).count(), 1)


class PublishAPITests(APITestCase):
    def test_publishing_returns_the_new_version(self):
        self.admin.first_name, self.admin.last_name = "Ada", "Admin"
        self.admin.save()
        service = make_service()
        add_images(service, 1)

        response = self.client.post(
            reverse("api_service_publish", args=[service.pk]),
            {"note": "Ready"},
            format="json",
        )

        self.assertEqual(response.status_code, 201, response.content)
        body = response.json()
        self.assertEqual(
            (body["number"], body["note"], body["published_by"]),
            (1, "Ready", "Ada Admin"),
        )
        version = PublishedVersion.objects.get(pk=body["id"])
        self.assertEqual(
            version.manifest_v3["id"],
            f"http://testserver{publishing.manifest_path(service.pk)}",
        )

    def test_publishing_without_images_is_a_conflict(self):
        service = make_service()

        response = self.client.post(
            reverse("api_service_publish", args=[service.pk]), format="json"
        )

        self.assertEqual(response.status_code, 409)
        self.assertIn("Add images", response.json()["detail"])

    def test_publishing_needs_the_plugin_permission(self):
        service = make_service()
        add_images(service, 1)
        self.client.force_authenticate(self.plain_user)

        response = self.client.post(
            reverse("api_service_publish", args=[service.pk]), format="json"
        )

        self.assertEqual(response.status_code, 403)
        self.assertFalse(PublishedVersion.objects.exists())

    def test_preview_builds_both_manifests_without_publishing(self):
        service = make_service()
        add_images(service, 2)

        response = self.client.get(reverse("api_service_preview", args=[service.pk]))

        self.assertEqual(response.status_code, 200, response.content)
        body = response.json()
        self.assertEqual(
            body["manifest_v3"]["id"],
            f"http://testserver{publishing.manifest_path(service.pk)}",
        )
        self.assertEqual(len(body["manifest_v3"]["items"]), 2)
        self.assertEqual(body["manifest_v2"]["@type"], "sc:Manifest")
        self.assertFalse(PublishedVersion.objects.exists())
        self.assertFalse(IIIFManifest.objects.filter(globalid=service.pk).exists())

    def test_preview_needs_the_plugin_permission(self):
        service = make_service()
        self.client.force_authenticate(self.plain_user)

        response = self.client.get(reverse("api_service_preview", args=[service.pk]))

        self.assertEqual(response.status_code, 403)

    def test_versions_are_listed_newest_first(self):
        service = make_service()
        add_images(service, 1)
        publish(service, self.admin, note="One")
        publish(service, note="Two")

        response = self.client.get(reverse("api_service_versions", args=[service.pk]))

        self.assertEqual(
            [(v["number"], v["note"], v["published_by"]) for v in response.json()],
            [(2, "Two", None), (1, "One", "iiif-admin")],
        )
        self.assertNotIn("manifest_v3", response.json()[0])

    def test_a_service_shows_its_live_version_and_addresses(self):
        service = make_service()
        add_images(service, 1)
        url = reverse("api_service", args=[service.pk])

        before = self.client.get(url).json()
        publish(service)
        latest = publish(service)
        after = self.client.get(url).json()

        self.assertIsNone(before["published_version"])
        self.assertIsNone(before["published_at"])
        self.assertEqual(after["published_version"], 2)
        self.assertIsNotNone(after["published_at"])
        self.assertEqual(latest.number, 2)
        self.assertEqual(
            after["manifest_url"],
            f"http://testserver{publishing.manifest_path(service.pk)}",
        )
        self.assertTrue(after["manifest_v2_url"].endswith("/manifest/v2"))

    def test_the_library_counts_each_service_once(self):
        service = make_service()
        add_images(service, 2)
        publish(service)
        publish(service)

        response = self.client.get(reverse("api_services"))

        (entry,) = response.json()["results"]
        self.assertEqual((entry["image_count"], entry["published_version"]), (2, 2))


class PublicManifestTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.service = make_service()
        add_images(self.service, 1)

    def test_an_unpublished_service_isnt_found(self):
        response = self.client.get(publishing.manifest_path(self.service.pk))

        self.assertEqual(response.status_code, 404)

    def test_anyone_can_read_the_live_version(self):
        publish(self.service)
        self.service.label = {"en": ["Renamed"]}
        self.service.save()
        publish(self.service)
        self.service.label = {"en": ["Not published"]}
        self.service.save()

        response = self.client.get(publishing.manifest_path(self.service.pk))

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["label"], {"en": ["Renamed"]})
        self.assertEqual(response["Access-Control-Allow-Origin"], "*")
        self.assertIn("presentation/3/context.json", response["Content-Type"])

    def test_the_version_2_address_serves_the_2_1_copy(self):
        publish(self.service)

        response = self.client.get(publishing.manifest_path(self.service.pk, 2))

        self.assertEqual(response.json()["@type"], "sc:Manifest")
        self.assertIn("presentation/2/context.json", response["Content-Type"])


class DeleteTests(APITestCase):
    def test_deleting_a_published_service_removes_cores_copy(self):
        service = make_service()
        add_images(service, 1)
        publish(service)

        response = self.client.delete(reverse("api_service", args=[service.pk]))

        self.assertEqual(response.status_code, 204)
        self.assertFalse(IIIFManifest.objects.filter(globalid=service.pk).exists())

    def test_deleting_an_unpublished_import_leaves_cores_row(self):
        row = core_manifest()
        import_one(row)

        response = self.client.delete(reverse("api_service", args=[row.globalid]))

        self.assertEqual(response.status_code, 204)
        self.assertTrue(IIIFManifest.objects.filter(pk=row.pk).exists())

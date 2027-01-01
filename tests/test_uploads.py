import io
import json
import re
import tempfile
from pathlib import Path
from unittest import mock

from django.core.files.uploadedfile import SimpleUploadedFile
from django.urls import reverse
from PIL import Image, features

from arches_iiif import ordering, uploads
from arches_iiif.models import ImageServer, ServiceImage

from tests.test_api import APITestCase
from tests.test_models import add_images, make_service

SAVE_FORMATS = {"JPEG": "jpg", "PNG": "png", "TIFF": "tif", "JPEG2000": "jp2"}


def image_file(name="page.jpg", size=(30, 20), image_format="JPEG"):
    buffer = io.BytesIO()
    Image.new("RGB", size, "white").save(buffer, image_format)
    return SimpleUploadedFile(name, buffer.getvalue())


class UploadTestCase(APITestCase):
    def setUp(self):
        super().setUp()
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.server = ImageServer.objects.create(
            name="Local Cantaloupe",
            kind=ImageServer.Kind.LOCAL,
            base_url="http://localhost:8182/iiif/3/",
            upload_directory=self.directory.name,
            is_default=True,
        )
        self.service = make_service()

    def stored_files(self):
        return sorted(path.name for path in Path(self.directory.name).iterdir())


class UploadAPITests(UploadTestCase):
    def upload_url(self):
        return reverse("api_service_images_upload", args=[self.service.pk])

    def upload(self, file=None, **fields):
        return self.client.post(
            self.upload_url(),
            {"file": file or image_file(), **fields},
            format="multipart",
        )

    def test_stores_the_file_and_adds_the_image_at_the_end(self):
        add_images(self.service, 2)

        response = self.upload(image_file("Ledger Vol 4, p. 51.jpg", (40, 25)))

        self.assertEqual(response.status_code, 201, response.content)
        body = response.json()
        self.assertEqual(body["position"], 3)
        self.assertEqual((body["width"], body["height"]), (40, 25))
        self.assertEqual(body["image_server"], str(self.server.pk))
        self.assertRegex(body["file_name"], r"^ledger-vol-4-p-51-[0-9a-f]{12}\.jpg$")
        self.assertEqual(
            body["image_service_url"],
            "http://localhost:8182/iiif/3/" + body["file_name"],
        )
        self.assertEqual(self.stored_files(), [body["file_name"]])

    def test_inserts_at_a_position_with_starting_fields(self):
        first, second = add_images(self.service, 2)

        response = self.upload(
            position=2,
            label=json.dumps({"en": ["Front cover"]}),
            rights="http://creativecommons.org/publicdomain/zero/1.0/",
            nav_date="1921-03-01T00:00:00Z",
        )

        self.assertEqual(response.status_code, 201, response.content)
        image = ServiceImage.objects.get(pk=response.json()["id"])
        self.assertEqual(image.position, 2)
        self.assertEqual(image.label, {"en": ["Front cover"]})
        self.assertEqual(
            image.rights, "http://creativecommons.org/publicdomain/zero/1.0/"
        )
        self.assertEqual(image.nav_date.year, 1921)
        second.refresh_from_db()
        self.assertEqual(second.position, 3)

    def test_reads_each_format_and_names_the_file_for_it(self):
        for image_format, extension in SAVE_FORMATS.items():
            if image_format == "JPEG2000" and not features.check("jpg_2000"):
                continue
            with self.subTest(image_format):
                response = self.upload(
                    image_file(f"scan.{extension}", image_format=image_format)
                )

                self.assertEqual(response.status_code, 201, response.content)
                self.assertTrue(response.json()["file_name"].endswith(f".{extension}"))

    def test_reads_large_images_without_decoding_them(self):
        # Image.open() would refuse this as a decompression bomb.
        with mock.patch.object(Image, "MAX_IMAGE_PIXELS", 100):
            response = self.upload(image_file(size=(400, 300)))

        self.assertEqual(response.status_code, 201, response.content)
        self.assertEqual(response.json()["width"], 400)

    def test_refuses_files_that_are_not_images(self):
        response = self.upload(SimpleUploadedFile("notes.jpg", b"not an image"))

        self.assertEqual(response.status_code, 400)
        self.assertEqual(
            response.json()["file"],
            ["This isn't a JPEG, PNG, TIFF or JPEG 2000 image."],
        )
        self.assertEqual(self.stored_files(), [])

    def test_refuses_a_broken_image_with_a_good_signature(self):
        header = image_file().read()[:20]

        response = self.upload(SimpleUploadedFile("broken.jpg", header))

        self.assertEqual(response.status_code, 400)
        self.assertEqual(self.stored_files(), [])

    def test_names_a_file_without_a_usable_name(self):
        response = self.upload(image_file("….jpg"))

        self.assertRegex(response.json()["file_name"], r"^image-[0-9a-f]{12}\.jpg$")

    def test_refuses_a_label_that_is_not_a_language_map(self):
        response = self.upload(label=json.dumps(["Front cover"]))

        self.assertEqual(response.status_code, 400)
        self.assertIn("label", response.json())

    def test_needs_a_server_that_takes_uploads(self):
        self.server.upload_directory = ""
        self.server.save()

        response = self.upload()

        self.assertEqual(response.status_code, 400)
        self.assertEqual(
            response.json()["file"],
            [
                "No image server takes uploads. Give a local image server an "
                "upload directory."
            ],
        )

    def test_uses_the_server_asked_for(self):
        other_directory = tempfile.TemporaryDirectory()
        self.addCleanup(other_directory.cleanup)
        other = ImageServer.objects.create(
            name="Second Cantaloupe",
            kind=ImageServer.Kind.LOCAL,
            base_url="http://localhost:8183/iiif/3",
            upload_directory=other_directory.name,
        )

        body = self.upload(image_server=str(other.pk)).json()

        self.assertEqual(body["image_server"], str(other.pk))
        self.assertTrue(
            body["image_service_url"].startswith("http://localhost:8183/iiif/3/")
        )
        self.assertEqual(self.stored_files(), [])
        self.assertEqual(len(list(Path(other_directory.name).iterdir())), 1)

    def test_refuses_a_server_that_does_not_take_uploads(self):
        partner = ImageServer.objects.create(
            name="Partner museum",
            kind=ImageServer.Kind.PARTNER,
            base_url="https://images.example.org/iiif/3/",
        )

        response = self.upload(image_server=str(partner.pk))

        self.assertEqual(response.status_code, 400)
        self.assertEqual(
            response.json()["file"], ["That image server doesn't take uploads."]
        )

    def test_uses_the_services_own_server(self):
        other_directory = tempfile.TemporaryDirectory()
        self.addCleanup(other_directory.cleanup)
        other = ImageServer.objects.create(
            name="Second Cantaloupe",
            kind=ImageServer.Kind.LOCAL,
            base_url="http://localhost:8183/iiif/3",
            upload_directory=other_directory.name,
        )
        self.service.image_server = other
        self.service.save()

        body = self.upload().json()

        self.assertEqual(body["image_server"], str(other.pk))
        self.assertEqual(self.stored_files(), [])
        self.assertEqual(len(list(Path(other_directory.name).iterdir())), 1)

    def test_uses_the_default_when_the_services_server_takes_no_uploads(self):
        no_uploads = ImageServer.objects.create(
            name="Read-only Cantaloupe",
            kind=ImageServer.Kind.LOCAL,
            base_url="http://localhost:8184/iiif/3",
        )
        self.service.image_server = no_uploads
        self.service.save()

        body = self.upload().json()

        self.assertEqual(body["image_server"], str(self.server.pk))
        self.assertEqual(len(self.stored_files()), 1)

    def test_says_why_a_file_could_not_be_written(self):
        blocker = Path(self.directory.name) / "not-a-directory"
        blocker.write_bytes(b"")
        self.server.upload_directory = str(blocker)
        self.server.save()

        response = self.upload()

        self.assertEqual(response.status_code, 400)
        self.assertTrue(
            response.json()["file"][0].startswith(
                "The file couldn't be written to Local Cantaloupe:"
            )
        )

    def test_needs_a_multipart_request(self):
        response = self.client.post(self.upload_url(), {}, format="json")

        self.assertEqual(response.status_code, 415)

    def test_users_without_the_plugin_permission_are_refused(self):
        self.client.force_authenticate(self.plain_user)

        self.assertEqual(self.upload().status_code, 403)
        self.assertEqual(self.stored_files(), [])


class StoreUploadTests(UploadTestCase):
    def test_removes_the_file_if_the_image_is_not_saved(self):
        with mock.patch.object(
            ordering, "insert_image", side_effect=RuntimeError("database down")
        ):
            with self.assertRaises(RuntimeError):
                uploads.store_upload(self.service, image_file())

        self.assertEqual(self.stored_files(), [])
        self.assertFalse(ServiceImage.objects.exists())

    def test_never_overwrites_a_file(self):
        with mock.patch.object(uploads.uuid, "uuid4") as uuid4:
            uuid4.return_value.hex = "0" * 32
            uploads.store_upload(self.service, image_file())
            with self.assertRaises(uploads.UploadError):
                uploads.store_upload(self.service, image_file())

        self.assertEqual(len(self.stored_files()), 1)
        self.assertTrue(re.match(r"^page-0{12}\.jpg$", self.stored_files()[0]))

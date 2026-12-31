from django.test import TestCase
from django.urls import reverse

from arches_iiif import manifest_images
from arches_iiif.models import (
    FieldDefinition,
    FieldValue,
    ImageServer,
    Service,
    ServiceImage,
)
from arches_iiif.partners import SourceError

from tests.test_api import APITestCase
from tests.test_models import add_images
from tests.test_partners import (
    IMAGES,
    MANIFEST_URL,
    partner_servers_answer,
    returns,
    v2_manifest,
    v3_manifest,
)


def positions(service):
    return [
        (image.position, image.image_service_url)
        for image in service.images.order_by("position")
    ]


class CheckTests(TestCase):
    def test_lists_every_canvas_without_saving_anything(self):
        with returns(v3_manifest()), partner_servers_answer(True, False) as asked:
            found = manifest_images.check(MANIFEST_URL, origin="https://arches.example")

        self.assertEqual(found["manifest_url"], MANIFEST_URL)
        self.assertEqual(found["presentation_version"], "3")
        self.assertEqual(found["label"], {"en": ["Accession ledger"]})
        self.assertEqual(found["provider"], "The Museum")
        self.assertEqual(
            found["canvases"][0],
            {
                "number": 1,
                "label": {"en": ["Page 1"]},
                "image_service_url": f"{IMAGES}page-1",
                "width": 2000,
                "height": 3000,
            },
        )
        # A canvas without an image is listed, but can't be added.
        self.assertEqual(
            [canvas["image_service_url"] for canvas in found["canvases"]],
            [f"{IMAGES}page-1", f"{IMAGES}page-2", f"{IMAGES}page-3", None],
        )
        self.assertEqual(
            found["servers"],
            [
                {
                    "base_url": IMAGES,
                    "api_version": "3",
                    "image_count": 3,
                    "server_id": None,
                    "kind": "partner",
                    "answers": True,
                    "cors_allowed": False,
                }
            ],
        )
        self.assertEqual(asked.call_args.args[1], "https://arches.example")
        self.assertFalse(ImageServer.objects.exists())

    def test_names_a_server_arches_knows(self):
        known = ImageServer.objects.create(name="Here", kind="local", base_url=IMAGES)

        with returns(v3_manifest()):
            found = manifest_images.check(MANIFEST_URL)

        self.assertEqual(found["servers"][0]["server_id"], known.pk)
        self.assertEqual(found["servers"][0]["kind"], "local")

    def test_reads_presentation_2_and_skips_what_isnt_a_canvas(self):
        manifest = v2_manifest()
        manifest["sequences"][0]["canvases"].insert(1, "not a canvas")

        with returns(manifest), partner_servers_answer():
            found = manifest_images.check(MANIFEST_URL)

        self.assertEqual(found["presentation_version"], "2")
        self.assertEqual(found["label"], {"en": ["Letters"]})
        self.assertEqual(found["provider"], "")
        self.assertEqual(
            [(canvas["number"], canvas["label"]) for canvas in found["canvases"]],
            [(1, {"en": ["Page 1"]}), (2, {"en": ["Page 2"]})],
        )


class AddTests(TestCase):
    def setUp(self):
        self.service = Service.objects.create(label={"en": ["Letters"]})
        add_images(self.service, 3)
        self.before = positions(self.service)

    def add(self, numbers, after_position=None, manifest=None):
        with returns(manifest or v3_manifest()):
            return manifest_images.add(
                self.service, MANIFEST_URL, numbers, after_position=after_position
            )

    def test_adds_the_chosen_canvases_at_the_end_with_their_fields(self):
        images, warnings, servers = self.add([3, 1, 1])

        self.assertEqual(
            positions(self.service),
            self.before + [(4, f"{IMAGES}page-1"), (5, f"{IMAGES}page-3")],
        )
        first = ServiceImage.objects.get(pk=images[0].pk)
        self.assertEqual(first.label, {"en": ["Page 1"]})
        self.assertEqual(first.summary, {"en": ["The cover"]})
        self.assertEqual(first.nav_date.year, 1921)
        self.assertEqual(
            first.extra_properties["seeAlso"][0]["id"], "https://museum.example/ocr/1"
        )
        # A canvas of this service now: it gets an ID here.
        self.assertEqual(first.canvas_id, "")
        self.assertEqual(first.file_name, "page-1")
        self.assertEqual(warnings, [])
        # The images stay on the partner's server, added as a partner server.
        self.assertEqual(len(servers), 1)
        self.assertEqual(servers[0].base_url, IMAGES)
        self.assertEqual(servers[0].kind, "partner")
        self.assertEqual(servers[0].owner, "The Museum")
        self.assertEqual(first.image_server, servers[0])
        # The canvas's metadata becomes an image field; the manifest's own
        # fields and sections aren't read.
        field = FieldDefinition.objects.get(service=self.service)
        self.assertEqual(field.level, FieldDefinition.Level.IMAGE)
        self.assertEqual(field.label, {"en": ["Hand"]})
        self.assertEqual(FieldValue.objects.get().image, first)
        self.assertFalse(self.service.sections.exists())
        self.service.refresh_from_db()
        self.assertEqual(self.service.label, {"en": ["Letters"]})

    def test_adds_after_a_position(self):
        self.add([2], after_position=1)

        self.assertEqual(
            positions(self.service),
            [
                self.before[0],
                (2, f"{IMAGES}page-2"),
                (3, self.before[1][1]),
                (4, self.before[2][1]),
            ],
        )

    def test_adds_at_the_start_or_at_the_end_past_the_last_image(self):
        self.add([1], after_position=0)
        self.add([2], after_position=99)

        self.assertEqual(
            [url for _position, url in positions(self.service)],
            [f"{IMAGES}page-1"]
            + [url for _position, url in self.before]
            + [f"{IMAGES}page-2"],
        )

    def test_uses_the_services_own_fields_and_servers(self):
        known = ImageServer.objects.create(name="Here", kind="local", base_url=IMAGES)
        hand = FieldDefinition.objects.create(
            service=self.service,
            level=FieldDefinition.Level.IMAGE,
            label={"en": ["Hand"]},
            position=3,
        )

        images, _warnings, servers = self.add([1])

        self.assertEqual(servers, [])
        self.assertEqual(images[0].image_server, known)
        self.assertEqual(FieldDefinition.objects.get(), hand)
        self.assertEqual(FieldValue.objects.get().definition, hand)

    def test_a_new_field_goes_after_the_services_own(self):
        FieldDefinition.objects.create(
            service=self.service,
            level=FieldDefinition.Level.IMAGE,
            label={"en": ["Date"]},
            position=3,
        )

        self.add([1])

        self.assertEqual(
            FieldDefinition.objects.get(label={"en": ["Hand"]}).position, 4
        )

    def test_reads_presentation_2(self):
        images, _warnings, _servers = self.add([2], manifest=v2_manifest())

        self.assertEqual(images[0].label, {"en": ["Page 2"]})
        self.assertEqual(
            images[0].image_service_url, "https://iiif.museum.example/image/v2-2"
        )

    def test_warns_about_what_it_couldnt_read(self):
        manifest = v3_manifest()
        manifest["items"][0]["rights"] = "not a link"

        _images, warnings, _servers = self.add([1], manifest=manifest)

        self.assertEqual(len(warnings), 1)
        self.assertIn("Canvas 1", warnings[0])

    def test_refuses_canvases_without_an_image(self):
        for numbers in ([4], [0, 9]):
            with self.subTest(numbers=numbers):
                with self.assertRaises(SourceError):
                    self.add(numbers)

        self.assertEqual(positions(self.service), self.before)

    def test_adds_nothing_when_a_canvas_cant_be_read(self):
        manifest = v3_manifest()
        del manifest["items"][1]["width"]

        with self.assertRaises(SourceError) as raised:
            self.add([1, 2], manifest=manifest)

        self.assertIn("couldn't be read", str(raised.exception))
        self.assertEqual(positions(self.service), self.before)
        self.assertFalse(ImageServer.objects.exists())
        self.assertFalse(FieldDefinition.objects.exists())


class ManifestImagesAPITests(APITestCase):
    def setUp(self):
        super().setUp()
        self.service = Service.objects.create(label={"en": ["Letters"]})
        add_images(self.service, 2)

    def url(self, name, service=None):
        return reverse(name, args=[(service or self.service).pk])

    def test_check_lists_the_canvases(self):
        with returns(v3_manifest()), partner_servers_answer() as asked:
            response = self.client.post(
                self.url("api_service_images_from_manifest_check"),
                {"url": MANIFEST_URL},
                format="json",
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.json()["canvases"]), 4)
        self.assertEqual(asked.call_args.args[1], "http://testserver")

    def test_check_names_what_was_wrong(self):
        response = self.client.post(
            self.url("api_service_images_from_manifest_check"),
            {"url": "not a link"},
            format="json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn("Paste the address", response.json()["url"][0])

    def test_adds_the_chosen_canvases(self):
        with returns(v3_manifest()):
            response = self.client.post(
                self.url("api_service_images_from_manifest"),
                {"url": MANIFEST_URL, "canvases": [1, 2], "after_position": 1},
                format="json",
            )

        self.assertEqual(response.status_code, 201)
        body = response.json()
        self.assertEqual(
            [image["position"] for image in body["images"]],
            [2, 3],
        )
        self.assertEqual(body["warnings"], [])
        self.assertEqual(body["servers_added"], [IMAGES])
        self.assertEqual(self.service.images.count(), 4)

    def test_adds_at_the_end_without_a_position(self):
        with returns(v3_manifest()):
            response = self.client.post(
                self.url("api_service_images_from_manifest"),
                {"url": MANIFEST_URL, "canvases": [1]},
                format="json",
            )

        self.assertEqual(response.json()["images"][0]["position"], 3)

    def test_adding_names_what_went_wrong(self):
        with returns(v3_manifest()):
            response = self.client.post(
                self.url("api_service_images_from_manifest"),
                {"url": MANIFEST_URL, "canvases": [4]},
                format="json",
            )

        self.assertEqual(response.status_code, 400)
        self.assertIn("image service", response.json()["url"][0])

    def test_needs_a_canvas(self):
        response = self.client.post(
            self.url("api_service_images_from_manifest"),
            {"url": MANIFEST_URL, "canvases": []},
            format="json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn("canvases", response.json())

    def test_a_linked_service_is_read_only(self):
        linked = Service.objects.create(
            label={"en": ["Linked"]}, is_linked=True, source_url=MANIFEST_URL
        )

        for name in (
            "api_service_images_from_manifest_check",
            "api_service_images_from_manifest",
        ):
            with self.subTest(name=name):
                response = self.client.post(
                    self.url(name, linked),
                    {"url": MANIFEST_URL, "canvases": [1]},
                    format="json",
                )
                self.assertEqual(response.status_code, 409)

    def test_needs_the_plugin(self):
        self.client.force_authenticate(self.plain_user)

        response = self.client.post(
            self.url("api_service_images_from_manifest_check"),
            {"url": MANIFEST_URL},
            format="json",
        )

        self.assertEqual(response.status_code, 403)

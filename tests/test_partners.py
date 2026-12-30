import base64
import copy
import json
import socket
from unittest import mock
from urllib.parse import quote

import requests
from django.core.exceptions import ValidationError
from django.test import SimpleTestCase, TestCase, override_settings
from django.urls import reverse

from arches_iiif import fetching, partners
from arches_iiif.importer import image_service_of
from arches_iiif.presentation3 import V3Reader, reference_id
from arches_iiif.models import (
    FieldDefinition,
    FieldValue,
    ImageServer,
    Section,
    Service,
    ServiceImage,
)

from tests.test_api import APITestCase
from tests.test_models import add_images
from tests.test_server_checks import answer, resolves_to, serve

MANIFEST_URL = "https://museum.example/iiif/ledger/manifest"
IMAGES = "https://images.museum.example/iiif/3/"


def canvas(number, **extra):
    canvas_id = f"https://museum.example/iiif/ledger/canvas/{number}"
    return {
        "id": canvas_id,
        "type": "Canvas",
        "label": {"en": [f"Page {number}"]},
        "width": 2000,
        "height": 3000,
        "items": [
            {
                "id": f"{canvas_id}/page",
                "type": "AnnotationPage",
                "items": [
                    {
                        "id": f"{canvas_id}/painting",
                        "type": "Annotation",
                        "motivation": "painting",
                        "body": {
                            "id": f"{IMAGES}page-{number}/full/max/0/default.jpg",
                            "type": "Image",
                            "service": [
                                {
                                    "id": f"{IMAGES}page-{number}",
                                    "type": "ImageService3",
                                    "profile": "level2",
                                }
                            ],
                        },
                        "target": canvas_id,
                    }
                ],
            }
        ],
        **extra,
    }


def v3_manifest():
    return {
        "@context": "http://iiif.io/api/presentation/3/context.json",
        "id": MANIFEST_URL,
        "type": "Manifest",
        "label": {"en": ["Accession ledger"]},
        "summary": {"en": ["Accessions, 1921–1924"]},
        "metadata": [
            {"label": {"en": ["Volume"]}, "value": {"none": ["1"]}},
        ],
        "requiredStatement": {
            "label": {"en": ["Attribution"]},
            "value": {"en": ["The Museum"]},
        },
        "rights": "http://creativecommons.org/licenses/by/4.0/",
        "navDate": "1921-01-01T00:00:00Z",
        "behavior": ["paged", "made-up"],
        "viewingDirection": "right-to-left",
        "provider": [
            {
                "id": "https://museum.example",
                "type": "Agent",
                "label": {"en": ["The Museum"]},
            }
        ],
        "homepage": [{"id": "https://museum.example/ledger", "type": "Text"}],
        "thumbnail": [
            {
                "id": f"{IMAGES}page-2/full/200,/0/default.jpg",
                "type": "Image",
                "service": [{"id": f"{IMAGES}page-2", "type": "ImageService3"}],
            }
        ],
        "start": {
            "id": "https://museum.example/iiif/ledger/canvas/3",
            "type": "Canvas",
        },
        "items": [
            canvas(
                1,
                summary={"en": ["The cover"]},
                metadata=[{"label": {"en": ["Hand"]}, "value": {"en": ["Clerk"]}}],
                navDate="1921-01-02",
                seeAlso=[{"id": "https://museum.example/ocr/1", "type": "Dataset"}],
            ),
            canvas(2),
            canvas(3),
            {
                "id": "https://museum.example/iiif/ledger/canvas/4",
                "type": "Canvas",
                "width": 10,
                "height": 10,
                "items": [],
            },
        ],
        "structures": [
            {
                "id": "https://museum.example/iiif/ledger/range/1",
                "type": "Range",
                "label": {"en": ["Volume 1"]},
                "items": [
                    {
                        "id": "https://museum.example/iiif/ledger/canvas/1",
                        "type": "Canvas",
                    },
                    {
                        "id": "https://museum.example/iiif/ledger/range/2",
                        "type": "Range",
                        "label": {"en": ["January"]},
                        "items": [
                            {
                                "type": "SpecificResource",
                                "source": "https://museum.example/iiif/ledger/canvas/2",
                            }
                        ],
                    },
                ],
            }
        ],
    }


def v2_manifest():
    canvases = [
        {
            "@id": f"https://museum.example/v2/canvas/{number}",
            "@type": "sc:Canvas",
            "label": f"Page {number}",
            "width": 2000,
            "height": 3000,
            "images": [
                {
                    "resource": {
                        "service": {
                            "@context": "http://iiif.io/api/image/2/context.json",
                            "@id": f"https://iiif.museum.example/image/v2-{number}",
                        }
                    }
                }
            ],
        }
        for number in (1, 2)
    ]
    return {
        "@context": "http://iiif.io/api/presentation/2/context.json",
        "@id": "https://museum.example/v2/manifest",
        "@type": "sc:Manifest",
        "label": "Letters",
        "sequences": [{"canvases": canvases}],
    }


def returns(manifest, url=MANIFEST_URL):
    """fetching.get_json, answering with the manifest."""
    return mock.patch.object(
        partners.fetching, "get_json", return_value=(url, copy.deepcopy(manifest))
    )


def partner_servers_answer(answers=True, cors_allowed=True):
    """partners.partner_server_answer, without asking anyone."""
    return mock.patch.object(
        partners,
        "partner_server_answer",
        return_value=(answers, cors_allowed),
    )


def base64url(text):
    return base64.urlsafe_b64encode(quote(text, safe="").encode()).decode().rstrip("=")


class ManifestAddressTests(SimpleTestCase):
    def test_a_manifest_address_is_used_as_it_is(self):
        self.assertEqual(partners.manifest_address(f"  {MANIFEST_URL} "), MANIFEST_URL)

    def test_a_viewer_link_gives_the_manifest_in_its_query(self):
        self.assertEqual(
            partners.manifest_address(
                f"https://viewer.example/?manifest={quote(MANIFEST_URL)}"
            ),
            MANIFEST_URL,
        )

    def test_a_content_state_may_be_encoded_in_a_link_or_on_its_own(self):
        state = json.dumps({"id": MANIFEST_URL, "type": "Manifest"})

        self.assertEqual(
            partners.manifest_address(
                f"https://viewer.example/?iiif-content={base64url(state)}"
            ),
            MANIFEST_URL,
        )
        self.assertEqual(partners.manifest_address(base64url(state)), MANIFEST_URL)
        self.assertEqual(
            partners.manifest_address(base64url(MANIFEST_URL)), MANIFEST_URL
        )

    def test_a_content_state_for_part_of_a_manifest_gives_the_manifest(self):
        state = {
            "type": "Annotation",
            "motivation": ["contentState"],
            "target": {
                "type": "SpecificResource",
                "source": {
                    "id": "https://museum.example/iiif/ledger/canvas/2",
                    "type": "Canvas",
                    "partOf": [{"id": MANIFEST_URL, "type": "Manifest"}],
                },
            },
        }

        self.assertEqual(partners.manifest_address(json.dumps(state)), MANIFEST_URL)
        self.assertEqual(
            partners.manifest_address(
                json.dumps([{"id": MANIFEST_URL, "type": "Manifest"}])
            ),
            MANIFEST_URL,
        )
        self.assertEqual(
            partners.manifest_address(
                json.dumps({"type": "Annotation", "target": MANIFEST_URL})
            ),
            MANIFEST_URL,
        )

    def test_anything_else_is_refused(self):
        for pasted in (
            "",
            "not a link",
            "{not json",
            json.dumps({"id": "x", "type": "Canvas"}),
            json.dumps([]),
            json.dumps(42),
            "ftp://museum.example/manifest",
        ):
            with self.subTest(pasted=pasted), self.assertRaises(partners.SourceError):
                partners.manifest_address(pasted)


class PresentationVersionTests(SimpleTestCase):
    def test_tells_the_versions_apart(self):
        self.assertEqual(partners.presentation_version(v3_manifest()), "3")
        self.assertEqual(partners.presentation_version(v2_manifest()), "2")
        self.assertEqual(
            partners.presentation_version(
                {"@context": ["http://iiif.io/api/presentation/3/context.json"]}
            ),
            "3",
        )

    def test_refuses_what_isnt_a_manifest(self):
        for found, message in (
            ([], "isn't a IIIF manifest"),
            ({"type": "Collection"}, "collection"),
            ({"@type": "sc:Manifest", "sequences": []}, "no sequence"),
            ({"type": "Canvas"}, "isn't a IIIF manifest"),
        ):
            with self.subTest(found=found):
                with self.assertRaisesMessage(partners.SourceError, message):
                    partners.presentation_version(found)


class ReadingTests(TestCase):
    def add(self, manifest, mode=partners.Mode.LINK):
        with returns(manifest):
            return partners.add(MANIFEST_URL, mode, None)

    def test_reads_a_presentation_3_manifest(self):
        service, report = self.add(v3_manifest())

        self.assertTrue(service.is_linked)
        self.assertEqual(service.source_url, MANIFEST_URL)
        self.assertEqual(len(service.source_hash), 64)
        self.assertIsNotNone(service.source_checked_at)
        self.assertEqual(service.label, {"en": ["Accession ledger"]})
        self.assertEqual(service.summary, {"en": ["Accessions, 1921–1924"]})
        self.assertEqual(
            service.required_statement,
            {"label": {"en": ["Attribution"]}, "value": {"en": ["The Museum"]}},
        )
        self.assertEqual(service.rights, "http://creativecommons.org/licenses/by/4.0/")
        self.assertEqual(service.viewing_direction, "right-to-left")
        self.assertEqual(service.behavior, ["paged"])
        self.assertEqual(service.nav_date.year, 1921)
        self.assertEqual(service.provider[0]["label"], {"en": ["The Museum"]})
        self.assertEqual(list(service.extra_properties), ["homepage"])

        images = list(service.images.order_by("position"))
        self.assertEqual(
            [image.label for image in images],
            [{"en": [f"Page {n}"]} for n in (1, 2, 3)],
        )
        first = images[0]
        self.assertEqual(first.canvas_id, "https://museum.example/iiif/ledger/canvas/1")
        self.assertEqual(first.image_service_url, f"{IMAGES}page-1")
        self.assertEqual(first.summary, {"en": ["The cover"]})
        self.assertEqual(list(first.extra_properties), ["seeAlso"])
        self.assertEqual(first.nav_date.day, 2)
        self.assertEqual(first.file_name, "page-1")
        self.assertEqual(service.start_image, images[2])
        self.assertEqual(service.thumbnail_image, images[1])

        volume, january = Section.objects.filter(service=service).order_by("created_at")
        self.assertEqual(volume.label, {"en": ["Volume 1"]})
        self.assertEqual(
            (volume.first_image, volume.last_image), (images[0], images[1])
        )
        self.assertEqual(january.parent, volume)
        self.assertEqual(
            (january.first_image, january.last_image), (images[1], images[1])
        )

        self.assertEqual(
            FieldValue.objects.filter(definition__service=service).count(), 2
        )
        self.assertEqual(report.images, 3)
        self.assertEqual(report.sections, 2)
        self.assertIn(
            "The behavior made-up isn't one Arches knows; dropped.", report.warnings
        )
        self.assertIn(
            "Canvas 4 has no IIIF image service; not imported.", report.warnings
        )

    def test_adds_the_partner_server_its_images_are_on(self):
        service, _report = self.add(v3_manifest())

        server = ImageServer.objects.get()
        self.assertEqual(server.kind, "partner")
        self.assertEqual(server.base_url, IMAGES)
        self.assertEqual(server.name, "images.museum.example")
        self.assertEqual(server.api_version, "3")
        self.assertEqual(server.owner, "The Museum")
        self.assertEqual(server.sample_image, f"{IMAGES}page-1")
        self.assertEqual(
            set(service.images.values_list("image_server", flat=True)), {server.pk}
        )

    def test_uses_a_server_arches_already_knows(self):
        known = ImageServer.objects.create(
            name="Museum", kind="partner", base_url="https://images.museum.example/"
        )

        service, _report = self.add(v3_manifest())

        self.assertEqual(ImageServer.objects.get(), known)
        self.assertEqual(service.images.first().file_name, "iiif/3/page-1")

    def test_reads_a_presentation_2_manifest_as_a_copy(self):
        service, report = self.add(v2_manifest(), mode=partners.Mode.COPY)

        self.assertFalse(service.is_linked)
        self.assertEqual(service.source_url, MANIFEST_URL)
        self.assertEqual(service.source_version, "2")
        self.assertEqual(service.label, {"en": ["Letters"]})
        self.assertEqual(report.images, 2)
        server = ImageServer.objects.get()
        self.assertEqual(server.base_url, "https://iiif.museum.example/image/")
        self.assertEqual(server.api_version, "2")
        self.assertEqual(server.owner, "")

    def test_takes_the_default_image_of_a_choice_and_reads_plain_strings(self):
        manifest = v3_manifest()
        body = manifest["items"][0]["items"][0]["items"][0]["body"]
        manifest["items"][0]["items"][0]["items"][0]["body"] = {
            "type": "Choice",
            "items": [body, {"id": "infrared", "type": "Image"}],
        }
        manifest["label"] = "Plain label"
        manifest["summary"] = {"en": ["", 1921, None]}
        manifest["requiredStatement"] = {"label": {"en": ["Credit"]}, "value": {}}
        del manifest["thumbnail"][0]["service"]
        manifest["navDate"] = "someday"

        service, report = self.add(manifest)

        self.assertEqual(service.label, {"none": ["Plain label"]})
        self.assertEqual(service.summary, {"en": ["1921"]})
        self.assertIsNone(service.required_statement)
        self.assertIsNone(service.thumbnail_image)
        self.assertIsNone(service.nav_date)
        self.assertIn(
            "The manifest has a navDate that isn't a date; it was not imported.",
            report.warnings,
        )
        self.assertEqual(service.images.first().image_service_url, f"{IMAGES}page-1")

    def test_a_canvas_with_two_images_keeps_the_first(self):
        manifest = v3_manifest()
        page = manifest["items"][0]["items"][0]
        page["items"].append(copy.deepcopy(page["items"][0]))

        _service, report = self.add(manifest)

        self.assertIn(
            "Canvas 1 has more than one image; kept the first.", report.warnings
        )

    def test_a_range_referred_to_by_id_keeps_its_items(self):
        manifest = v3_manifest()
        volume = manifest["structures"][0]
        january = volume["items"][1]
        volume["items"][1] = {"id": january["id"], "type": "Range"}
        manifest["structures"].append(january)
        manifest["structures"].append({"type": "Range"})
        manifest["structures"].append("not a range")

        service, report = self.add(manifest)

        self.assertEqual(report.sections, 2)
        january_section = Section.objects.get(service=service, parent__isnull=False)
        self.assertEqual(january_section.label, {"en": ["January"]})

    def test_refuses_a_manifest_with_nothing_to_show(self):
        manifest = v3_manifest()
        manifest["items"] = manifest["items"][3:]

        with self.assertRaisesMessage(partners.SourceError, "IIIF image service"):
            self.add(manifest)
        self.assertFalse(Service.objects.exists())
        self.assertFalse(ImageServer.objects.exists())

    def test_refuses_a_manifest_it_cant_read(self):
        manifest = v3_manifest()
        del manifest["items"][0]["width"]

        with self.assertRaisesMessage(partners.SourceError, "missing width"):
            self.add(manifest)
        self.assertFalse(Service.objects.exists())

    def test_a_fetch_error_is_said_as_it_is(self):
        with mock.patch.object(
            partners.fetching,
            "get_json",
            side_effect=fetching.FetchError("No answer from x."),
        ):
            with self.assertRaisesMessage(partners.SourceError, "No answer from x."):
                partners.add(MANIFEST_URL, partners.Mode.LINK, None)


class ReaderFallbackTests(TestCase):
    """What the readers do with parts of a manifest they can't use."""

    def test_image_services_without_an_id_are_skipped(self):
        url = f"{IMAGES}page-1"

        self.assertEqual(
            image_service_of(
                [
                    "a string",
                    {"type": "ImageService3"},
                    {"id": url, "type": "ImageService3"},
                ]
            ),
            (url, "3"),
        )

    def test_a_reference_that_isnt_a_string_or_object_has_no_id(self):
        self.assertIsNone(reference_id(["https://museum.example/canvas/1"]))
        self.assertIsNone(reference_id(None))

    def test_a_manifest_without_a_thumbnail_has_no_cover_from_it(self):
        manifest = v3_manifest()
        del manifest["thumbnail"]

        with returns(manifest):
            service, _report = partners.add(MANIFEST_URL, partners.Mode.LINK, None)

        self.assertIsNone(service.thumbnail_image)

    @override_settings(USE_TZ=True)
    def test_a_date_without_a_time_zone_is_read_as_utc_on_a_site_that_uses_them(self):
        reader = V3Reader({}, mock.Mock(), None)

        date = reader.nav_date("1921-01-02T00:00:00", "The manifest")

        self.assertEqual(date.utcoffset().total_seconds(), 0)
        self.assertEqual(date.day, 2)

    def test_a_linked_service_needs_its_partners_address(self):
        with self.assertRaises(ValidationError) as caught:
            Service(label={"en": ["Ledger"]}, is_linked=True).clean()

        self.assertIn("is_linked", caught.exception.message_dict)


class PreviewTests(TestCase):
    def test_says_what_adding_would_give_without_adding_it(self):
        known = ImageServer.objects.create(
            name="Elsewhere",
            kind="local",
            base_url="https://iiif.museum.example/image/",
        )
        existing = Service.objects.create(
            label={"en": ["Earlier copy"]}, source_url=MANIFEST_URL
        )
        manifest = v3_manifest()
        manifest["items"].append(
            {
                **canvas(5),
                "items": [
                    {
                        "type": "AnnotationPage",
                        "items": [
                            {
                                "type": "Annotation",
                                "body": {
                                    "service": {
                                        "@id": "https://iiif.museum.example/image/v2-9",
                                        "@type": "ImageService2",
                                    }
                                },
                            }
                        ],
                    }
                ],
            }
        )

        with returns(manifest), partner_servers_answer(True, False) as asked:
            found = partners.preview(MANIFEST_URL, origin="https://arches.example")

        self.assertEqual(Service.objects.get(), existing)
        self.assertEqual(ImageServer.objects.get(), known)
        self.assertEqual(found["manifest_url"], MANIFEST_URL)
        self.assertEqual(found["presentation_version"], "3")
        self.assertEqual(found["label"], {"en": ["Accession ledger"]})
        self.assertEqual(found["provider"], "The Museum")
        self.assertEqual(found["image_count"], 4)
        self.assertEqual(found["section_count"], 2)
        self.assertEqual(found["images"][0]["image_service_url"], f"{IMAGES}page-1")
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
                },
                {
                    "base_url": "https://iiif.museum.example/image/",
                    "api_version": "2",
                    "image_count": 1,
                    "server_id": known.pk,
                    "kind": "local",
                    "answers": None,
                    "cors_allowed": None,
                },
            ],
        )
        # Only the partner's server is asked, once.
        asked.assert_called_once_with(f"{IMAGES}page-1", "https://arches.example")
        self.assertIn(
            "Canvas 4 has no IIIF image service; not imported.", found["warnings"]
        )
        self.assertEqual(
            found["existing"],
            [
                {
                    "id": existing.pk,
                    "label": {"en": ["Earlier copy"]},
                    "is_linked": False,
                }
            ],
        )


@override_settings(ARCHES_IIIF_ALLOW_PRIVATE_SOURCES=False)
class PartnerServerAnswerTests(SimpleTestCase):
    INFO = f"{IMAGES}page-1/info.json"
    ORIGIN = "https://arches.example"

    def test_says_whether_browsers_here_may_load_its_images(self):
        allowed = answer(headers={"Access-Control-Allow-Origin": "*"})
        with resolves_to("93.184.216.34"), serve({self.INFO: allowed}):
            self.assertEqual(
                partners.partner_server_answer(f"{IMAGES}page-1", self.ORIGIN),
                (True, True),
            )
        with resolves_to("93.184.216.34"), serve({self.INFO: answer()}):
            self.assertEqual(
                partners.partner_server_answer(f"{IMAGES}page-1", self.ORIGIN),
                (True, False),
            )

    def test_without_an_origin_only_says_whether_it_answers(self):
        with resolves_to("93.184.216.34"), serve({self.INFO: answer()}):
            self.assertEqual(
                partners.partner_server_answer(f"{IMAGES}page-1", None), (True, None)
            )

    def test_a_server_that_doesnt_answer(self):
        with resolves_to("93.184.216.34"), serve({self.INFO: answer(503)}):
            self.assertEqual(
                partners.partner_server_answer(f"{IMAGES}page-1", self.ORIGIN),
                (False, None),
            )
        with resolves_to("10.0.0.5"), serve({}) as get:
            self.assertEqual(
                partners.partner_server_answer(f"{IMAGES}page-1", self.ORIGIN),
                (False, None),
            )
        get.assert_not_called()


class CheckNowTests(TestCase):
    def setUp(self):
        with returns(v3_manifest()):
            self.service, _report = partners.add(MANIFEST_URL, partners.Mode.LINK, None)

    def test_an_unchanged_manifest_is_left_as_it_is(self):
        first_check = self.service.source_checked_at
        image_ids = set(self.service.images.values_list("pk", flat=True))

        with returns(v3_manifest()):
            result = partners.check_now(self.service)

        self.assertEqual(result, {"changed": False})
        self.service.refresh_from_db()
        self.assertGreater(self.service.source_checked_at, first_check)
        self.assertEqual(
            set(self.service.images.values_list("pk", flat=True)), image_ids
        )

    def test_a_changed_manifest_is_read_in_again(self):
        manifest = v3_manifest()
        manifest["label"] = {"en": ["Accession ledger, revised"]}
        manifest["items"].append(canvas(6))
        manifest["structures"] = []

        with returns(manifest):
            result = partners.check_now(self.service)

        self.assertEqual(
            result,
            {
                "changed": True,
                "before": {"images": 3, "sections": 2},
                "after": {"images": 4, "sections": 0},
                "warnings": [
                    "The behavior made-up isn't one Arches knows; dropped.",
                    "Canvas 4 has no IIIF image service; not imported.",
                ],
            },
        )
        self.service.refresh_from_db()
        self.assertEqual(self.service.label, {"en": ["Accession ledger, revised"]})
        self.assertEqual(
            FieldDefinition.objects.filter(service=self.service).count(), 2
        )

    def test_only_a_linked_service_is_checked(self):
        partners.make_copy(self.service)

        with self.assertRaisesMessage(partners.SourceError, "Only a linked service"):
            partners.check_now(self.service)
        with self.assertRaisesMessage(partners.SourceError, "already editable"):
            partners.make_copy(self.service)


def answer(status=200, body=b"{}", headers=None):
    response = mock.MagicMock(
        status_code=status, ok=status < 400, headers=headers or {}
    )
    response.is_redirect = status in (301, 302, 303, 307, 308)
    response.iter_content.return_value = [body]
    response.__enter__.return_value = response
    return response


def resolves_to(*addresses):
    return mock.patch.object(
        fetching.socket,
        "getaddrinfo",
        return_value=[(2, 1, 6, "", (address, 443)) for address in addresses],
    )


@override_settings(ARCHES_IIIF_ALLOW_PRIVATE_SOURCES=False)
class FetchingTests(SimpleTestCase):
    def get(self, *answers, url=MANIFEST_URL):
        with mock.patch.object(
            fetching.requests, "get", side_effect=list(answers)
        ) as get:
            return fetching.get_json(url), get

    def test_reads_json_from_a_public_address(self):
        with resolves_to("93.184.216.34"):
            (url, data), get = self.get(answer(body=b'{"type": "Manifest"}'))

        self.assertEqual((url, data), (MANIFEST_URL, {"type": "Manifest"}))
        self.assertFalse(get.call_args.kwargs["allow_redirects"])

    def test_refuses_private_addresses(self):
        for address in (
            "127.0.0.1",
            "10.1.2.3",
            "192.168.0.1",
            "169.254.169.254",
            "::1",
        ):
            with self.subTest(address=address), resolves_to("93.184.216.34", address):
                with self.assertRaisesMessage(
                    fetching.PrivateAddress, "private network"
                ):
                    fetching.get_json(MANIFEST_URL)

    @override_settings(ARCHES_IIIF_ALLOW_PRIVATE_SOURCES=True)
    def test_a_site_may_allow_private_addresses(self):
        (url, data), _get = self.get(answer(), url="http://localhost:8000/manifest")

        self.assertEqual(data, {})

    def test_checks_each_redirect(self):
        moved = answer(302, headers={"Location": "/elsewhere"})
        with resolves_to("93.184.216.34"):
            (url, _data), get = self.get(moved, answer())

        self.assertEqual(url, "https://museum.example/elsewhere")
        self.assertEqual(get.call_count, 2)

        with resolves_to("93.184.216.34"):
            with self.assertRaisesMessage(fetching.FetchError, "too many times"):
                self.get(*[answer(302, headers={"Location": "/again"})] * 4)

    def test_says_why_an_address_couldnt_be_read(self):
        with resolves_to("93.184.216.34"):
            for answers, message in (
                ([requests.Timeout()], "timed out after 10 s"),
                ([requests.ConnectionError()], "No answer from"),
                ([answer(404)], "answered with an error (404)"),
                ([answer(body=b"<html>")], "didn't answer with JSON"),
                (
                    [answer(body=b"x" * (fetching.MAX_BYTES + 1))],
                    "larger than 20 MB",
                ),
            ):
                with self.subTest(message=message):
                    with self.assertRaisesMessage(fetching.FetchError, message):
                        self.get(*answers)

    def test_refuses_other_schemes_and_unknown_hosts(self):
        with self.assertRaisesMessage(fetching.FetchError, "http:// or https://"):
            fetching.get_json("file:///etc/passwd")
        with mock.patch.object(
            fetching.socket, "getaddrinfo", side_effect=socket.gaierror
        ):
            with self.assertRaisesMessage(fetching.FetchError, "couldn't be found"):
                fetching.get_json(MANIFEST_URL)


class PartnerAPITests(APITestCase):
    def test_check_says_what_adding_would_give(self):
        with returns(v3_manifest()), partner_servers_answer() as asked:
            response = self.client.post(
                reverse("api_partner_service_check"),
                {"url": MANIFEST_URL},
                format="json",
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["image_count"], 3)
        self.assertFalse(Service.objects.exists())
        # With this site's origin, for the CORS check.
        self.assertEqual(asked.call_args.args[1], "http://testserver")

    def test_check_names_what_was_wrong_with_the_address(self):
        response = self.client.post(
            reverse("api_partner_service_check"), {"url": "not a link"}, format="json"
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn("Paste the address", response.json()["url"][0])

    def test_adds_a_linked_service(self):
        with returns(v3_manifest()):
            response = self.client.post(
                reverse("api_partner_services"),
                {"url": MANIFEST_URL, "mode": "link"},
                format="json",
            )

        self.assertEqual(response.status_code, 201)
        body = response.json()
        self.assertTrue(body["is_linked"])
        self.assertEqual(body["source_url"], MANIFEST_URL)
        self.assertEqual(body["source_version"], "3")
        server = ImageServer.objects.get(base_url=IMAGES)
        self.assertEqual(
            body["source_servers"],
            [
                {
                    "id": str(server.pk),
                    "name": server.name,
                    "kind": "partner",
                    "owner": "The Museum",
                }
            ],
        )
        self.assertEqual(body["image_count"], 3)
        self.assertEqual(len(body["warnings"]), 2)
        self.assertEqual(Service.objects.get().created_by, self.admin)

    def test_adding_names_what_went_wrong(self):
        with returns({"type": "Collection"}):
            response = self.client.post(
                reverse("api_partner_services"),
                {"url": MANIFEST_URL, "mode": "copy"},
                format="json",
            )

        self.assertEqual(response.status_code, 400)
        self.assertIn("collection", response.json()["url"][0])

    def test_anyone_who_can_use_the_plugin_may_add_one(self):
        self.client.force_authenticate(self.plain_user)

        response = self.client.post(
            reverse("api_partner_service_check"), {"url": MANIFEST_URL}, format="json"
        )

        self.assertEqual(response.status_code, 403)


class LinkedServiceAPITests(APITestCase):
    def setUp(self):
        super().setUp()
        with returns(v3_manifest()):
            self.service, _report = partners.add(MANIFEST_URL, partners.Mode.LINK, None)
        self.image = self.service.images.order_by("position").first()

    def test_a_linked_service_can_be_read_but_not_changed(self):
        service_id = self.service.pk
        self.assertEqual(
            self.client.get(reverse("api_service", args=[service_id])).status_code, 200
        )
        self.assertEqual(
            self.client.get(
                reverse("api_service_images", args=[service_id])
            ).status_code,
            200,
        )
        for method, url, data in (
            ("patch", reverse("api_service", args=[service_id]), {"rights": ""}),
            (
                "patch",
                reverse("api_service_image", args=[service_id, self.image.pk]),
                {"label": {}},
            ),
            (
                "delete",
                reverse("api_service_image", args=[service_id, self.image.pk]),
                None,
            ),
            ("post", reverse("api_service_publish", args=[service_id]), {}),
            (
                "put",
                reverse("api_service_sections", args=[service_id]),
                {"sections": []},
            ),
        ):
            with self.subTest(method=method, url=url):
                response = getattr(self.client, method)(url, data, format="json")
                self.assertEqual(response.status_code, 409)
                self.assertIn("Make an editable copy", response.json()["detail"])
        self.assertTrue(ServiceImage.objects.filter(pk=self.image.pk).exists())

    def test_a_linked_service_can_be_removed(self):
        response = self.client.delete(reverse("api_service", args=[self.service.pk]))

        self.assertEqual(response.status_code, 204)

    def test_check_now(self):
        with returns(v3_manifest()):
            response = self.client.post(
                reverse("api_service_source_check", args=[self.service.pk])
            )

        self.assertEqual(response.json(), {"changed": False})

    def test_check_now_says_when_the_partner_cant_be_read(self):
        with mock.patch.object(
            partners.fetching, "get_json", side_effect=fetching.FetchError("Gone.")
        ):
            response = self.client.post(
                reverse("api_service_source_check", args=[self.service.pk])
            )

        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.json()["detail"], "Gone.")

    def test_make_an_editable_copy(self):
        response = self.client.post(
            reverse("api_service_source_copy", args=[self.service.pk])
        )

        self.assertEqual(response.status_code, 200)
        self.assertFalse(response.json()["is_linked"])
        self.assertEqual(response.json()["source_url"], MANIFEST_URL)
        patched = self.client.patch(
            reverse("api_service", args=[self.service.pk]),
            {"rights": ""},
            format="json",
        )
        self.assertEqual(patched.status_code, 200)

        again = self.client.post(
            reverse("api_service_source_copy", args=[self.service.pk])
        )
        self.assertEqual(again.status_code, 409)

    def test_services_of_our_own_are_still_editable(self):
        own = Service.objects.create(label={"en": ["Own"]})
        add_images(own, 1)

        response = self.client.patch(
            reverse("api_service", args=[own.pk]), {"rights": ""}, format="json"
        )

        self.assertEqual(response.status_code, 200)

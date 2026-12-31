from datetime import datetime, timezone
from unittest import mock

from django.test import SimpleTestCase, TestCase
from django.urls import reverse

from arches_iiif import fetching, image_urls
from arches_iiif.image_urls import AddressError
from arches_iiif.models import ImageServer, Service

from tests.test_api import APITestCase
from tests.test_models import add_images
from tests.test_partners import partner_servers_answer

PARTNER = "https://images.museum.example/iiif/3/"
LOCAL = "http://localhost:8182/iiif/3/"
INTERNAL = "http://cantaloupe:8182/iiif/3/"
CC_BY = "http://creativecommons.org/licenses/by/4.0/"


def info_v3(width=2000, height=3000):
    return {
        "@context": "http://iiif.io/api/image/3/context.json",
        "type": "ImageService3",
        "profile": "level2",
        "width": width,
        "height": height,
    }


def info_v2():
    return {
        "@context": "http://iiif.io/api/image/2/context.json",
        "protocol": "http://iiif.io/api/image",
        "width": 800,
        "height": 600,
    }


def answers(by_address):
    """fetching.get_json, answering each info.json from by_address: a dict
    (the info.json) or a FetchError message."""

    def get_json(url):
        found = by_address[url.removesuffix("/info.json")]
        if isinstance(found, str):
            raise fetching.FetchError(found)
        return url, found

    return mock.patch.object(image_urls.fetching, "get_json", side_effect=get_json)


def probes(by_url):
    """server_checks.Probe for local servers: json() from by_url."""

    class FakeProbe:
        def __init__(self, url, *args, **kwargs):
            self.url = url

        def json(self):
            return by_url.get(self.url)

    return mock.patch.object(image_urls.server_checks, "Probe", FakeProbe)


class AddressTests(SimpleTestCase):
    def test_finds_the_image_service_in_an_address(self):
        for text, expected in (
            (f"{PARTNER}a", f"{PARTNER}a"),
            (f" {PARTNER}a/ ", f"{PARTNER}a"),
            (f"{PARTNER}a/info.json", f"{PARTNER}a"),
            (f"{PARTNER}a/full/max/0/default.jpg", f"{PARTNER}a"),
            (f"{PARTNER}a/full/!200,200/0/default.jpg", f"{PARTNER}a"),
            (f"{PARTNER}a/pct:5,5,50,50/full/!90/gray.PNG", f"{PARTNER}a"),
            (f"{PARTNER}a/b", f"{PARTNER}a/b"),
        ):
            with self.subTest(text=text):
                self.assertEqual(image_urls.service_address(text), expected)

    def test_takes_each_image_once_in_order(self):
        self.assertEqual(
            image_urls.addresses_in(
                [f"{PARTNER}b", "", f"{PARTNER}a/info.json", f"{PARTNER}b/", None]
            ),
            [f"{PARTNER}b", f"{PARTNER}a"],
        )

    def test_needs_one_address_and_not_too_many(self):
        with self.assertRaises(AddressError):
            image_urls.addresses_in(["", "  "])
        with self.assertRaises(AddressError) as raised:
            image_urls.addresses_in([f"{PARTNER}{number}" for number in range(101)])
        self.assertIn("100", str(raised.exception))

    def test_reads_an_images_size_and_version(self):
        with answers({f"{PARTNER}a": info_v3(), f"{PARTNER}b": info_v2()}):
            self.assertEqual(
                image_urls.read_image(f"{PARTNER}a"),
                {
                    "address": f"{PARTNER}a",
                    "width": 2000,
                    "height": 3000,
                    "api_version": "3",
                    "error": "",
                },
            )
            self.assertEqual(image_urls.read_image(f"{PARTNER}b")["api_version"], "2")

    def test_says_why_an_image_cant_be_added(self):
        with answers(
            {
                f"{PARTNER}gone": "No answer.",
                f"{PARTNER}page": {"title": "A web page"},
                f"{PARTNER}list": [info_v3()],
                f"{PARTNER}sizeless": {**info_v3(), "width": "2000"},
            }
        ):
            for address, reason in (
                ("ftp://images.example/a", "http or https"),
                (f"{PARTNER}gone", "No answer."),
                (f"{PARTNER}page", "doesn't describe a IIIF image"),
                (f"{PARTNER}list", "doesn't describe a IIIF image"),
                (f"{PARTNER}sizeless", "doesn't describe a IIIF image"),
            ):
                with self.subTest(address=address):
                    found = image_urls.read_image(address)
                    self.assertIn(reason, found["error"])
                    self.assertIsNone(found["width"])

    def test_reads_a_local_servers_images_through_its_internal_address(self):
        local = [(LOCAL, INTERNAL)]
        with probes({f"{INTERNAL}a/info.json": info_v3()}), answers({}):
            self.assertEqual(image_urls.read_image(f"{LOCAL}a", local)["width"], 2000)
            # The error names the address as given, not the internal one.
            self.assertIn(
                f"{LOCAL}b/info.json",
                image_urls.read_image(f"{LOCAL}b", local)["error"],
            )


class CheckTests(TestCase):
    def test_says_what_each_address_gives_without_saving_anything(self):
        with (
            answers({f"{PARTNER}a": info_v3(), f"{PARTNER}gone": "No answer."}),
            partner_servers_answer(True, False) as asked,
        ):
            found = image_urls.check(
                [f"{PARTNER}a/info.json", f"{PARTNER}gone"],
                origin="https://arches.example",
            )

        self.assertEqual(
            [(image["address"], image["error"]) for image in found["images"]],
            [(f"{PARTNER}a", ""), (f"{PARTNER}gone", "No answer.")],
        )
        self.assertEqual(
            found["servers"],
            [
                {
                    "base_url": PARTNER,
                    "api_version": "3",
                    "image_count": 1,
                    "server_id": None,
                    "kind": "partner",
                    "answers": True,
                    "cors_allowed": False,
                }
            ],
        )
        self.assertEqual(asked.call_args.args[1], "https://arches.example")
        self.assertFalse(ImageServer.objects.exists())

    def test_names_a_local_server_arches_knows(self):
        server = ImageServer.objects.create(
            name="Here", kind="local", base_url=LOCAL, internal_url=INTERNAL
        )

        with probes({f"{INTERNAL}a/info.json": info_v3()}):
            found = image_urls.check([f"{LOCAL}a"])

        self.assertEqual(found["servers"][0]["server_id"], server.pk)
        self.assertEqual(found["servers"][0]["kind"], "local")


class AddTests(TestCase):
    def setUp(self):
        self.service = Service.objects.create(label={"en": ["Letters"]})
        self.before = [image.pk for image in add_images(self.service, 3)]

    def order(self):
        return [
            image.image_service_url if image.pk not in self.before else "old"
            for image in self.service.images.order_by("position")
        ]

    def test_adds_the_images_at_the_end_with_their_starting_fields(self):
        date = datetime(1921, 3, 1, tzinfo=timezone.utc)
        with answers({f"{PARTNER}a": info_v3(), f"{PARTNER}b": info_v2()}):
            images, servers = image_urls.add(
                self.service,
                [
                    {"url": f"{PARTNER}b/info.json", "label": {"en": ["B"]}},
                    {"url": f"{PARTNER}a"},
                    {"url": f"{PARTNER}b", "label": {"en": ["Again"]}},
                ],
                fields={"rights": CC_BY, "nav_date": date},
            )

        self.assertEqual(self.order(), ["old"] * 3 + [f"{PARTNER}b", f"{PARTNER}a"])
        first, second = images
        self.assertEqual(first.label, {"en": ["B"]})
        self.assertEqual(second.label, {})
        self.assertEqual((first.width, first.height), (800, 600))
        self.assertEqual(first.rights, CC_BY)
        self.assertEqual(first.nav_date, date)
        self.assertEqual(first.file_name, "b")
        self.assertEqual(first.canvas_id, "")
        self.assertEqual(len(servers), 1)
        self.assertEqual(servers[0].base_url, PARTNER)
        self.assertEqual(servers[0].kind, "partner")
        self.assertEqual(servers[0].owner, "")
        self.assertEqual(first.image_server, servers[0])

    def test_adds_after_a_position_or_at_the_start(self):
        with answers({f"{PARTNER}a": info_v3(), f"{PARTNER}b": info_v3()}):
            image_urls.add(self.service, [{"url": f"{PARTNER}a"}], after_position=1)
            image_urls.add(self.service, [{"url": f"{PARTNER}b"}], after_position=0)
            image_urls.add(self.service, [{"url": f"{PARTNER}b"}], after_position=99)

        self.assertEqual(
            self.order(),
            [f"{PARTNER}b", "old", f"{PARTNER}a", "old", "old", f"{PARTNER}b"],
        )

    def test_uses_the_servers_arches_knows(self):
        local = ImageServer.objects.create(name="Here", kind="local", base_url=LOCAL)

        with probes({f"{LOCAL}a/info.json": info_v3()}):
            images, servers = image_urls.add(self.service, [{"url": f"{LOCAL}a"}])

        self.assertEqual(servers, [])
        self.assertEqual(images[0].image_server, local)
        self.assertEqual(images[0].file_name, "a")

    def test_adds_nothing_when_an_address_cant_be_read(self):
        with answers({f"{PARTNER}a": info_v3(), f"{PARTNER}gone": "No answer."}):
            with self.assertRaises(AddressError) as raised:
                image_urls.add(
                    self.service,
                    [{"url": f"{PARTNER}a"}, {"url": f"{PARTNER}gone"}],
                )

        self.assertEqual(str(raised.exception), f"{PARTNER}gone: No answer.")
        self.assertEqual(self.order(), ["old"] * 3)
        self.assertFalse(ImageServer.objects.exists())


class ImageAddressesAPITests(APITestCase):
    def setUp(self):
        super().setUp()
        self.service = Service.objects.create(label={"en": ["Letters"]})
        add_images(self.service, 2)

    def url(self, name, service=None):
        return reverse(name, args=[(service or self.service).pk])

    def test_check_says_what_each_address_gives(self):
        with answers({f"{PARTNER}a": info_v3()}), partner_servers_answer() as asked:
            response = self.client.post(
                self.url("api_service_images_from_urls_check"),
                {"urls": [f"{PARTNER}a"]},
                format="json",
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["images"][0]["width"], 2000)
        self.assertEqual(asked.call_args.args[1], "http://testserver")

    def test_check_needs_an_address(self):
        response = self.client.post(
            self.url("api_service_images_from_urls_check"),
            {"urls": [" "]},
            format="json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn("at least one", response.json()["urls"][0])

    def test_adds_the_images(self):
        with answers({f"{PARTNER}a": info_v3()}):
            response = self.client.post(
                self.url("api_service_images_from_urls"),
                {
                    "images": [{"url": f"{PARTNER}a", "label": {"en": ["A"]}}],
                    "after_position": 1,
                    "rights": CC_BY,
                    "nav_date": "1921-03-01T00:00:00Z",
                },
                format="json",
            )

        self.assertEqual(response.status_code, 201)
        body = response.json()
        image = body["images"][0]
        self.assertEqual(image["position"], 2)
        self.assertEqual(image["label"], {"en": ["A"]})
        self.assertEqual(image["rights"], CC_BY)
        self.assertTrue(image["nav_date"].startswith("1921-03-01"))
        self.assertEqual(body["servers_added"], [PARTNER])

    def test_adds_at_the_end_without_starting_fields(self):
        with answers({f"{PARTNER}a": info_v3()}):
            response = self.client.post(
                self.url("api_service_images_from_urls"),
                {"images": [{"url": f"{PARTNER}a"}], "rights": ""},
                format="json",
            )

        image = response.json()["images"][0]
        self.assertEqual(image["position"], 3)
        self.assertEqual(image["rights"], "")
        self.assertIsNone(image["nav_date"])

    def test_adding_names_what_went_wrong(self):
        with answers({f"{PARTNER}gone": "No answer."}):
            response = self.client.post(
                self.url("api_service_images_from_urls"),
                {"images": [{"url": f"{PARTNER}gone"}]},
                format="json",
            )

        self.assertEqual(response.status_code, 400)
        self.assertIn("No answer.", response.json()["urls"][0])

    def test_refuses_a_label_that_isnt_a_language_map(self):
        response = self.client.post(
            self.url("api_service_images_from_urls"),
            {"images": [{"url": f"{PARTNER}a", "label": "A"}]},
            format="json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn("images", response.json())

    def test_a_linked_service_is_read_only(self):
        linked = Service.objects.create(label={"en": ["Linked"]}, is_linked=True)

        for name, body in (
            ("api_service_images_from_urls_check", {"urls": [f"{PARTNER}a"]}),
            ("api_service_images_from_urls", {"images": [{"url": f"{PARTNER}a"}]}),
        ):
            with self.subTest(name=name):
                response = self.client.post(self.url(name, linked), body, format="json")
                self.assertEqual(response.status_code, 409)

    def test_needs_the_plugin(self):
        self.client.force_authenticate(self.plain_user)

        response = self.client.post(
            self.url("api_service_images_from_urls_check"),
            {"urls": [f"{PARTNER}a"]},
            format="json",
        )

        self.assertEqual(response.status_code, 403)

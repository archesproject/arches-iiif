import uuid
import socket
import tempfile
from unittest import mock

import requests
from django.contrib.auth.models import Group, Permission, User
from django.test import SimpleTestCase, override_settings
from django.urls import reverse
from guardian.shortcuts import assign_perm
from rest_framework.fields import DateTimeField

from arches.app.models.models import Plugin

from arches_iiif import server_checks
from arches_iiif.constants import PLUGIN_SLUG
from arches_iiif.models import ImageServer

from tests.test_api import APITestCase
from tests.test_models import add_images, make_service

V3_INFO = {
    "@context": "http://iiif.io/api/image/3/context.json",
    "id": "https://partner.example/iiif/3/sheet-1",
    "type": "ImageService3",
    "profile": "level1",
}
V2_INFO = {
    "@context": "http://iiif.io/api/image/2/context.json",
    "@id": "https://partner.example/iiif/2/sheet-1",
    "protocol": "http://iiif.io/api/image",
    "profile": ["http://iiif.io/api/image/2/level2.json"],
}


def answer(status=200, body=None, headers=None):
    response = mock.Mock(status_code=status, ok=status < 400, headers=headers or {})
    if body is None:
        response.json.side_effect = ValueError
    else:
        response.json.return_value = body
    return response


def serve(routes):
    """A requests.get that answers from {url: response or exception}."""

    def get(url, timeout, headers, **options):
        found = routes.get(url, answer(404))
        if isinstance(found, Exception):
            raise found
        return found

    return mock.patch.object(server_checks.requests, "get", side_effect=get)


def codes(result):
    return [(check["code"], check["level"]) for check in result["checks"]]


# Partner servers are reached only at public addresses (fetching.py); these
# tests use made-up hosts, so they allow any. GuardedProbeTests checks the rule.
@override_settings(ARCHES_IIIF_ALLOW_PRIVATE_SOURCES=True)
class CheckServerTests(SimpleTestCase):
    def test_a_pasted_image_gives_the_base_url_and_its_api(self):
        url = "https://partner.example/iiif/3/sheet-1/info.json"
        with serve({url: answer(body=V3_INFO)}):
            result = server_checks.check_server("partner", url)

        self.assertEqual(result["base_url"], "https://partner.example/iiif/3/")
        self.assertEqual(
            result["sample_image"], "https://partner.example/iiif/3/sheet-1"
        )
        self.assertEqual(result["api_version"], "3")
        self.assertIn(
            {"code": "image_api", "level": "passed", "version": "3", "compliance": "1"},
            result["checks"],
        )

    def test_a_base_url_answers_without_an_api_version(self):
        base = "https://partner.example/iiif/2/"
        with serve({base: answer(body=None)}):
            result = server_checks.check_server("partner", base)

        self.assertEqual((result["base_url"], result["sample_image"]), (base, ""))
        self.assertEqual(
            codes(result),
            [("image_api_unknown", "warning"), ("reachable", "passed")],
        )

    def test_a_sample_image_is_reached_through_the_internal_url(self):
        public = "https://arches.example/iiifserver/iiif/2/"
        internal = "http://localhost:8182/iiif/2/"
        with serve({internal + "page-1.jpg/info.json": answer(body=V2_INFO)}):
            result = server_checks.check_server(
                "local",
                public,
                internal_url=internal,
                sample_image=public + "page-1.jpg",
            )

        self.assertEqual(result["api_version"], "2")
        self.assertEqual(
            codes(result),
            [
                ("reachable", "passed"),
                ("image_api", "passed"),
                ("no_login", "passed"),
            ],
        )

    def test_no_answer_is_a_problem(self):
        base = "http://localhost:8199/iiif/3/"
        with serve({base: requests.ConnectionError()}):
            result = server_checks.check_server("local", base)

        self.assertEqual(
            result["checks"],
            [
                {
                    "code": "unreachable",
                    "level": "problem",
                    "reason": "no_answer",
                    "status": None,
                    "seconds": server_checks.TIMEOUT,
                }
            ],
        )
        self.assertFalse(server_checks.can_be_added(result))

    def test_a_timeout_and_a_server_error_are_problems_too(self):
        base = "https://slow.example/iiif/3/"
        with serve({base: requests.Timeout()}):
            slow = server_checks.check_server("partner", base)
        with serve({base: answer(503)}):
            broken = server_checks.check_server("partner", base)

        self.assertEqual(slow["checks"][0]["reason"], "timeout")
        self.assertEqual(
            (broken["checks"][0]["reason"], broken["checks"][0]["status"]),
            ("status", 503),
        )

    def test_a_server_that_asks_for_a_login(self):
        base = "https://private.example/iiif/3/"
        with serve({base: answer(401)}):
            refused = server_checks.check_server("partner", base)
        info = {**V3_INFO, "service": [{"type": "AuthProbeService2"}]}
        url = "https://private.example/iiif/3/sheet-1"
        with serve({url + "/info.json": answer(body=info)}):
            described = server_checks.check_server("partner", url)

        self.assertIn(("login_needed", "warning"), codes(refused))
        self.assertIn(("login_needed", "warning"), codes(described))

    def test_cors_is_checked_for_partners_against_this_site(self):
        url = "https://partner.example/iiif/3/sheet-1/info.json"
        origin = "https://arches.example"
        allowed = answer(body=V3_INFO, headers={"Access-Control-Allow-Origin": "*"})
        with serve({url: allowed}):
            open_to_all = server_checks.check_server("partner", url, origin=origin)
        with serve({url: answer(body=V3_INFO)}):
            closed = server_checks.check_server("partner", url, origin=origin)
        with serve({url: answer(body=V3_INFO)}):
            local = server_checks.check_server("local", url, origin=origin)

        self.assertIn(("cors_allowed", "passed"), codes(open_to_all))
        self.assertEqual(codes(closed)[0], ("cors_blocked", "warning"))
        self.assertNotIn("cors_blocked", [code for code, _ in codes(local)])

    def test_the_upload_folder_is_checked_for_local_servers(self):
        base = "http://localhost:8182/iiif/3/"
        with tempfile.TemporaryDirectory() as folder, serve({base: answer()}):
            writable = server_checks.check_server(
                "local", base, upload_directory=folder
            )
            with mock.patch.object(server_checks.os, "access", return_value=False):
                read_only = server_checks.check_server(
                    "local", base, upload_directory=folder
                )
            missing = server_checks.check_server(
                "local", base, upload_directory=folder + "/gone"
            )

        self.assertIn(("folder_writable", "passed"), codes(writable))
        self.assertIn(("folder_not_writable", "warning"), codes(read_only))
        self.assertIn(("folder_missing", "warning"), codes(missing))

    def test_reads_api_versions_from_any_info_json(self):
        self.assertEqual(server_checks.image_api(V3_INFO), ("3", "1"))
        self.assertEqual(server_checks.image_api(V2_INFO), ("2", "2"))
        self.assertEqual(
            server_checks.image_api(
                {"@context": ["http://iiif.io/api/image/2/context.json"]}
            ),
            ("2", None),
        )
        self.assertEqual(server_checks.image_api({"id": "x"}), (None, None))

    def test_ignores_an_answer_that_isnt_an_object(self):
        url = "https://partner.example/iiif/3/sheet-1"
        with serve({url + "/info.json": answer(body=["not", "info"])}):
            result = server_checks.check_server("partner", url)

        self.assertEqual(result["base_url"], url)
        self.assertIsNone(result["api_version"])


@override_settings(ARCHES_IIIF_ALLOW_PRIVATE_SOURCES=True)
class ImageServerAPITests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        # Can use the plugin, but not manage servers.
        cls.editor = User.objects.create_user("iiif-editor", password="x")
        editors = Group.objects.create(name="IIIF editors")
        plugin = Plugin.objects.get(slug=PLUGIN_SLUG)
        assign_perm("view_plugin", editors, plugin)
        cls.editor.groups.add(editors)

    def make_server(self, **fields):
        return ImageServer.objects.create(
            **{
                "name": "Cantaloupe",
                "kind": "local",
                "base_url": "http://localhost:8005/iiifserver/iiif/3/",
                **fields,
            }
        )

    def test_the_first_local_server_becomes_the_default(self):
        response = self.client.post(
            reverse("api_image_servers"),
            {
                "name": "Cantaloupe",
                "kind": "local",
                "base_url": "http://localhost:8005/iiifserver/iiif/3/",
                "internal_url": "http://localhost:8182/iiif/3/",
                "upload_directory": "/srv/images",
            },
            format="json",
        )
        second = self.client.post(
            reverse("api_image_servers"),
            {"name": "Second", "kind": "local", "base_url": "http://b.example/"},
            format="json",
        )

        self.assertEqual(response.status_code, 201, response.content)
        self.assertTrue(response.json()["is_default"])
        self.assertEqual(response.json()["status"], "unknown")
        self.assertFalse(second.json()["is_default"])

    def test_choosing_another_default_moves_it(self):
        first = self.make_server(is_default=True)
        second = self.make_server(name="Second", base_url="http://b.example/")

        response = self.client.patch(
            reverse("api_image_server", args=[second.pk]),
            {"is_default": True},
            format="json",
        )

        self.assertEqual(response.status_code, 200, response.content)
        first.refresh_from_db()
        self.assertFalse(first.is_default)

    def test_a_partner_server_takes_no_uploads(self):
        response = self.client.post(
            reverse("api_image_servers"),
            {
                "name": "Partner",
                "kind": "partner",
                "base_url": "https://partner.example/iiif/3/",
                "upload_directory": "/srv",
                "is_default": True,
            },
            format="json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertEqual(set(response.json()), {"upload_directory", "is_default"})

    def test_a_server_shows_the_services_that_use_it(self):
        server = self.make_server()
        service = make_service()
        images = add_images(service, 2)
        for image in images:
            image.image_server = server
            image.save()

        body = self.client.get(reverse("api_image_server", args=[server.pk])).json()
        used = self.client.get(
            reverse("api_image_server_services", args=[server.pk])
        ).json()

        self.assertEqual((body["service_count"], body["image_count"]), (1, 2))
        self.assertNotIn("services", body)
        self.assertEqual(used["count"], 1)
        self.assertEqual(
            used["results"],
            [
                {
                    "id": str(service.pk),
                    "label": service.label,
                    "image_count": 2,
                    "created_at": DateTimeField().to_representation(service.created_at),
                }
            ],
        )

    def test_the_services_using_a_server_come_a_page_at_a_time(self):
        server = self.make_server()
        other = self.make_server(name="Other", base_url="http://b.example/")
        names = ["banner", "Atlas", "comet", "Dune"]
        for name in names:
            service = make_service(name)
            service.image_server = server
            service.save()
        # On the server through an image only, and counted once.
        by_image = make_service("Eclipse")
        for image in add_images(by_image, 3):
            image.image_server = server
            image.save()
        elsewhere = make_service("Atlas elsewhere")
        elsewhere.image_server = other
        elsewhere.save()

        def titles(**params):
            body = self.client.get(
                reverse("api_image_server_services", args=[server.pk]), params
            ).json()
            return body["count"], [row["label"]["en"][0] for row in body["results"]]

        self.assertEqual(
            titles(order="title"), (5, ["Atlas", "banner", "comet", "Dune", "Eclipse"])
        )
        self.assertEqual(titles(order="title-desc", limit=2), (5, ["Eclipse", "Dune"]))
        self.assertEqual(titles(order="oldest", limit=1), (5, ["banner"]))
        self.assertEqual(titles(order="newest", limit=1), (5, ["Eclipse"]))
        self.assertEqual(titles(search="AT"), (1, ["Atlas"]))

    def test_the_services_of_an_unknown_server_are_not_found(self):
        response = self.client.get(
            reverse("api_image_server_services", args=[uuid.uuid4()])
        )
        self.assertEqual(response.status_code, 404)

    def test_a_server_in_use_cant_be_removed(self):
        server = self.make_server()
        service = make_service()
        service.image_server = server
        service.save()
        unused = self.make_server(name="Unused", base_url="http://b.example/")

        refused = self.client.delete(reverse("api_image_server", args=[server.pk]))
        removed = self.client.delete(reverse("api_image_server", args=[unused.pk]))

        self.assertEqual(refused.status_code, 409)
        self.assertIn("Move its services", refused.json()["detail"])
        self.assertEqual(removed.status_code, 204)
        self.assertEqual(list(ImageServer.objects.all()), [server])

    def test_testing_a_server_keeps_the_result(self):
        server = self.make_server(internal_url="http://localhost:8182/iiif/3/")
        service = make_service()
        image = add_images(service, 1)[0]
        image.image_server = server
        image.image_service_url = server.base_url + "page-1.jpg"
        image.save()

        internal = "http://localhost:8182/iiif/3/page-1.jpg/info.json"
        with serve({internal: answer(body=V3_INFO)}):
            response = self.client.post(
                reverse("api_image_server_test", args=[server.pk])
            )

        self.assertEqual(response.status_code, 200, response.content)
        body = response.json()
        self.assertEqual(body["status"], "online")
        self.assertEqual(body["last_check"][0]["code"], "reachable")
        self.assertIsNotNone(body["last_checked_at"])

    def test_a_server_without_images_is_tested_with_its_sample(self):
        server = self.make_server(
            kind="partner",
            base_url="https://partner.example/iiif/3/",
            sample_image="https://partner.example/iiif/3/sheet-1",
        )

        url = "https://partner.example/iiif/3/sheet-1/info.json"
        with serve({url: answer(body=V3_INFO)}):
            response = self.client.post(
                reverse("api_image_server_test", args=[server.pk])
            )

        self.assertIn(
            "image_api", [check["code"] for check in response.json()["last_check"]]
        )

    def test_a_server_that_doesnt_answer_is_offline(self):
        server = self.make_server()

        with serve({server.base_url: requests.ConnectionError()}):
            response = self.client.post(
                reverse("api_image_server_test", args=[server.pk])
            )

        self.assertEqual(response.json()["status"], "offline")

    def test_checking_a_new_server_saves_nothing(self):
        url = "https://partner.example/iiif/3/sheet-1"
        with serve({url + "/info.json": answer(body=V3_INFO)}):
            response = self.client.post(
                reverse("api_image_server_check"),
                {"kind": "partner", "url": url},
                format="json",
            )

        self.assertEqual(response.status_code, 200, response.content)
        body = response.json()
        self.assertEqual(
            (body["base_url"], body["api_version"], body["can_add"]),
            ("https://partner.example/iiif/3/", "3", True),
        )
        self.assertFalse(ImageServer.objects.exists())

    def test_editors_see_servers_but_cant_manage_them(self):
        server = self.make_server()
        self.client.force_authenticate(self.editor)

        listed = self.client.get(reverse("api_image_servers"))
        added = self.client.post(
            reverse("api_image_servers"),
            {"name": "X", "kind": "local", "base_url": "http://x.example/"},
            format="json",
        )
        changed = self.client.patch(
            reverse("api_image_server", args=[server.pk]), {"name": "Y"}, format="json"
        )
        removed = self.client.delete(reverse("api_image_server", args=[server.pk]))
        checked = self.client.post(
            reverse("api_image_server_check"),
            {"kind": "partner", "url": "https://x.example/"},
            format="json",
        )
        setup = self.client.get(reverse("api_image_server_setup"))

        self.assertEqual(listed.status_code, 200)
        self.assertEqual(
            [added.status_code, changed.status_code, removed.status_code],
            [403, 403, 403],
        )
        self.assertEqual(checked.status_code, 403)
        self.assertEqual(
            {key: setup.json()[key] for key in ("can_add", "can_change", "can_delete")},
            {"can_add": False, "can_change": False, "can_delete": False},
        )

    def test_a_group_can_be_given_the_permissions(self):
        managers = Group.objects.create(name="Image server managers")
        managers.permissions.add(
            *Permission.objects.filter(
                codename__in=["add_imageserver", "change_imageserver"]
            )
        )
        self.editor.groups.add(managers)
        self.client.force_authenticate(User.objects.get(pk=self.editor.pk))

        setup = self.client.get(reverse("api_image_server_setup")).json()

        self.assertEqual(
            (setup["can_add"], setup["can_change"], setup["can_delete"]),
            (True, True, False),
        )

    @override_settings(
        CANTALOUPE_HTTP_ENDPOINT="http://localhost:8182/",
        CANTALOUPE_DIR="/srv/uploadedfiles",
    )
    def test_suggests_the_server_in_core_settings_until_it_is_added(self):
        suggested = self.client.get(reverse("api_image_server_setup")).json()[
            "suggested"
        ]

        self.assertEqual(
            suggested,
            {
                "name": "Local Cantaloupe",
                "kind": "local",
                "base_url": "http://testserver/iiifserver/iiif/3/",
                "internal_url": "http://localhost:8182/iiif/3/",
                "upload_directory": "/srv/uploadedfiles",
                "api_version": "3",
                "is_arches_default": True,
            },
        )
        self.make_server(base_url="http://testserver/iiifserver/iiif/2/")
        self.assertIsNone(
            self.client.get(reverse("api_image_server_setup")).json()["suggested"]
        )

    @override_settings(CANTALOUPE_HTTP_ENDPOINT="https://images.example.org")
    def test_says_when_the_setting_isnt_arches_default(self):
        suggested = self.client.get(reverse("api_image_server_setup")).json()[
            "suggested"
        ]

        self.assertEqual(
            suggested["internal_url"], "https://images.example.org/iiif/3/"
        )
        self.assertFalse(suggested["is_arches_default"])

    @override_settings(CANTALOUPE_HTTP_ENDPOINT=None)
    def test_suggests_nothing_without_the_setting(self):
        self.assertIsNone(
            self.client.get(reverse("api_image_server_setup")).json()["suggested"]
        )


def resolves_to(address):
    """A socket.getaddrinfo that finds every host at one address."""
    return mock.patch(
        "arches_iiif.fetching.socket.getaddrinfo",
        return_value=[(2, 1, 6, "", (address, 443))],
    )


@override_settings(ARCHES_IIIF_ALLOW_PRIVATE_SOURCES=False)
class GuardedProbeTests(SimpleTestCase):
    def test_a_partner_on_a_private_network_is_not_reached(self):
        with resolves_to("10.0.0.5"), serve({}) as get:
            result = server_checks.check_server(
                "partner", "https://intranet.example/iiif/3/"
            )

        get.assert_not_called()
        self.assertEqual(result["checks"][0]["code"], "unreachable")
        self.assertEqual(result["checks"][0]["reason"], "private")

    def test_a_partner_at_a_public_address_is_reached_without_redirects(self):
        url = "https://partner.example/iiif/3/sheet-1/info.json"
        with resolves_to("93.184.216.34"), serve({url: answer(body=V3_INFO)}) as get:
            result = server_checks.check_server("partner", url)

        self.assertIn(("reachable", "passed"), codes(result))
        self.assertFalse(get.call_args.kwargs["allow_redirects"])

    def test_a_partner_whose_host_isnt_found_has_no_answer(self):
        with (
            mock.patch(
                "arches_iiif.fetching.socket.getaddrinfo",
                side_effect=socket.gaierror,
            ),
            serve({}),
        ):
            result = server_checks.check_server(
                "partner", "https://missing.example/iiif/3/"
            )

        self.assertEqual(result["checks"][0]["reason"], "no_answer")

    def test_a_local_server_may_be_on_a_private_network(self):
        url = "http://localhost:8182/iiif/3/"
        with serve({url: answer()}) as get:
            result = server_checks.check_server("local", url)

        self.assertIn(("reachable", "passed"), codes(result))
        self.assertTrue(get.call_args.kwargs["allow_redirects"])

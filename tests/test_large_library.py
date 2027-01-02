from io import StringIO

from django.core.management import call_command
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.urls import reverse

from arches_iiif import sample_library
from arches_iiif.models import (
    ImageServer,
    PublishedVersion,
    Section,
    Service,
    ServiceImage,
)

from tests.test_api import APITestCase
from tests.test_models import add_images, make_service


class QueryCountTests(APITestCase):
    """A page costs the same number of queries however big the library is:
    nothing is asked for once per service."""

    def queries(self, url, params=None):
        with CaptureQueriesContext(connection) as captured:
            response = self.client.get(url, params or {})
        self.assertEqual(response.status_code, 200, response.content)
        return len(captured.captured_queries)

    def assert_constant(self, url_of, params=None):
        sample_library.make_sample_library(10, 4, seed=1)
        # Both have partners' services, which look up their servers.
        self.assertTrue(Service.objects.exclude(source_url="").exists())
        few = self.queries(url_of(), params)
        sample_library.make_sample_library(30, 4, seed=2)
        many = self.queries(url_of(), params)
        self.assertEqual(few, many)

    def server_url(self, name):
        return lambda: reverse(name, args=[sample_library.sample_server().pk])

    def test_a_library_page(self):
        self.assert_constant(lambda: reverse("api_services"), {"limit": 50})

    def test_a_searched_sorted_and_filtered_library_page(self):
        self.assert_constant(
            lambda: reverse("api_services"),
            # Every sample title has an "o"; too short for the status words.
            {
                "limit": 50,
                "search": "o",
                "order": "title",
                "edited_since": "2000-01-01T00:00:00Z",
            },
        )

    def test_a_page_of_the_services_using_a_server(self):
        self.assert_constant(
            self.server_url("api_image_server_services"), {"limit": 50}
        )

    def test_a_server(self):
        self.assert_constant(self.server_url("api_image_server"))


class SampleLibraryTests(APITestCase):
    def test_makes_a_varied_library_on_the_sample_server(self):
        made = sample_library.make_sample_library(40, 5, seed=3)

        server = sample_library.sample_server()
        services = Service.objects.filter(image_server=server)
        self.assertEqual(server.kind, ImageServer.Kind.PARTNER)
        self.assertEqual(made["services"], 40)
        self.assertEqual(services.count(), 40)
        self.assertEqual(
            ServiceImage.objects.filter(image_server=server).count(), made["images"]
        )
        self.assertEqual(Section.objects.count(), made["sections"])
        self.assertEqual(PublishedVersion.objects.count(), made["versions"])
        # Every status and source the library filters by.
        for status in ("draft", "waiting", "current", "linked"):
            body = self.client.get(reverse("api_services"), {"status": status}).json()
            self.assertGreater(body["count"], 0, status)
        self.assertTrue(services.filter(is_linked=False).exclude(source_url=""))
        # Spread over time, edited after they were made.
        self.assertGreater(len({service.created_at.date() for service in services}), 20)
        for service in services:
            self.assertGreaterEqual(service.updated_at, service.created_at)

    def test_the_same_seed_makes_the_same_titles_and_more_add_to_them(self):
        sample_library.make_sample_library(5, 2, seed=4)
        first = sorted(Service.objects.values_list("label", flat=True), key=str)
        sample_library.remove_sample_library()
        sample_library.make_sample_library(5, 2, seed=4)
        again = sorted(Service.objects.values_list("label", flat=True), key=str)
        sample_library.make_sample_library(5, 2, seed=4)

        self.assertEqual(first, again)
        # Numbered on from those already there.
        self.assertEqual(Service.objects.count(), 10)
        self.assertEqual(
            len(set(map(str, Service.objects.values_list("label", flat=True)))), 10
        )

    def test_removing_leaves_real_services_and_servers(self):
        real = make_service("Real")
        add_images(real, 2)
        other = ImageServer.objects.create(
            name="Local", kind="local", base_url="http://local/"
        )
        sample_library.make_sample_library(6, 3, seed=5)

        removed = sample_library.remove_sample_library()

        self.assertEqual(removed, 6)
        self.assertEqual(list(Service.objects.all()), [real])
        self.assertEqual(real.images.count(), 2)
        self.assertEqual(list(ImageServer.objects.all()), [other])
        self.assertEqual(sample_library.remove_sample_library(), 0)

    def test_removing_doesnt_mark_each_service_edited(self):
        sample_library.make_sample_library(4, 6, seed=6)

        with CaptureQueriesContext(connection) as captured:
            sample_library.remove_sample_library()

        updates = [
            query
            for query in captured.captured_queries
            if query["sql"].startswith("UPDATE")
        ]
        # Only the server's images losing it, not one per image or section.
        self.assertLess(len(updates), 5)
        # Each image or section still marks its service edited afterwards.
        service = make_service()
        image = add_images(service, 1)[0]
        Service.objects.filter(pk=service.pk).update(has_unpublished_changes=False)
        image.delete()
        service.refresh_from_db()
        self.assertTrue(service.has_unpublished_changes)


class TimingTests(APITestCase):
    def test_times_every_list_request(self):
        sample_library.make_sample_library(5, 2, seed=7)

        rows = sample_library.time_lists(runs=1)

        self.assertEqual(
            [row["name"] for row in rows],
            [
                "library",
                "library, by title",
                "library, page 20",
                "library, search a word",
                "library, search a status",
                "library, edited in 30 days",
                "image servers",
                "library, one server",
                "used by, first page",
                "used by, filtered",
            ],
        )
        self.assertTrue(all(row["status"] == 200 for row in rows))
        self.assertEqual(rows[0]["count"], 5)
        self.assertIsNone(rows[6]["count"])
        self.assertTrue(all(row["queries"] > 0 for row in rows))

    def test_leaves_out_the_sample_server_lists_without_one(self):
        rows = sample_library.time_lists(runs=1)

        self.assertEqual(len(rows), 7)

    def test_names_a_host_the_site_allows(self):
        with self.settings(ALLOWED_HOSTS=["*", ".archive.example"]):
            self.assertEqual(sample_library._host(), "archive.example")
        with self.settings(ALLOWED_HOSTS=["*"]):
            self.assertEqual(sample_library._host(), "localhost")


class CommandTests(APITestCase):
    def run_command(self, name, *args):
        out = StringIO()
        call_command(name, *args, stdout=out)
        return out.getvalue()

    def test_adds_and_removes_a_sample_library(self):
        added = self.run_command(
            "arches_iiif_sample_library", "--services", "3", "--images", "2"
        )
        removed = self.run_command("arches_iiif_sample_library", "--remove")

        self.assertIn("Added 3 sample services with", added)
        self.assertEqual(removed.strip(), "Removed 3 sample services.")
        self.assertFalse(Service.objects.exists())

    def test_prints_a_table_of_timings(self):
        self.run_command("arches_iiif_sample_library", "--services", "2")

        table = self.run_command("arches_iiif_time_lists", "--runs", "1")

        lines = table.strip().splitlines()
        self.assertTrue(lines[0].startswith("Request"))
        self.assertEqual(len(lines), 11)
        self.assertIn("image servers", table)

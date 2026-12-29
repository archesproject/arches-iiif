"""Manifest generation: golden files, the IIIF validators and core's needs.

The golden files in tests/fixtures/manifests/ are the reviewed output for the
fixture below. After an intended change to the generator, rewrite them with

    ARCHES_IIIF_UPDATE_GOLDEN=1 python -W default manage.py test tests.test_manifests \
        --settings=tests.test_settings

and review the diff like any other change.
"""

import datetime
import json
import os
import uuid
from pathlib import Path

from django.test import TestCase, override_settings
from iiif_prezi.loader import ManifestReader
from iiif_prezi3 import Manifest

from arches_iiif import manifests
from arches_iiif.models import (
    FieldDefinition,
    FieldValue,
    ImageServer,
    Section,
    Service,
    ServiceImage,
)

from tests.test_models import add_images, make_service

GOLDEN = Path(__file__).parent / "fixtures" / "manifests"
BASE_URL = "https://example.org/iiif/services/ledger/"


def fixed_id(number):
    return uuid.UUID(int=number)


def validate_v3(manifest):
    """Raises pydantic.ValidationError unless IIIF's Presentation 3 models accept it."""
    Manifest(**manifest)


def validate_v2(manifest):
    """Raises iiif_prezi's errors unless its Presentation 2.1 reader accepts it."""
    ManifestReader(manifest, version="2.1").read()


def canvases_v2(manifest):
    return manifest["sequences"][0]["canvases"]


def build_ledger():
    """A small service that uses every property the generator writes.

    Images 1-4 are on a local Image API 3 server; image 5 is on an Image API 2
    server; image 6 has no server and a /iiif/2/ URL. Sections:
    Part 1 (1-3) › Chapter (2-3), and Part 2 (4-5). Image 6 is in none.
    """
    local = ImageServer.objects.create(
        id=fixed_id(1),
        name="Local",
        kind=ImageServer.Kind.LOCAL,
        base_url="http://localhost:8182/iiif/3/",
    )
    partner = ImageServer.objects.create(
        id=fixed_id(2),
        name="Partner",
        kind=ImageServer.Kind.PARTNER,
        base_url="https://images.example.net/iiif/2/",
        api_version=ImageServer.ApiVersion.V2,
    )
    service = Service.objects.create(
        id=fixed_id(10),
        label={"en": ["Ledger"], "fr": ["Registre"]},
        summary={"en": ["Accounts, 1921-1924"], "fr": []},
        rights="http://creativecommons.org/licenses/by/4.0/",
        required_statement={
            "label": {"en": ["Attribution"]},
            "value": {"en": ["Example Archive"]},
        },
        nav_date=datetime.datetime(1921, 1, 1, tzinfo=datetime.timezone.utc),
        behavior=["paged"],
        provider=[
            {
                "id": "https://example.org/about",
                "type": "Agent",
                "label": {"en": ["Example Archive"]},
            }
        ],
        extra_properties={
            "seeAlso": [
                {
                    "id": "https://example.org/ledger.json",
                    "type": "Dataset",
                    "format": "application/json",
                }
            ],
            "label": {"en": ["Overwritten by the service's own label"]},
        },
    )
    servers = [local, local, local, local, partner, None]
    urls = [
        "http://localhost:8182/iiif/3/ledger-1.jpg",
        "http://localhost:8182/iiif/3/ledger-2.jpg",
        "http://localhost:8182/iiif/3/ledger-3.jpg",
        "http://localhost:8182/iiif/3/ledger-4.jpg",
        "https://images.example.net/iiif/2/ledger-5",
        "http://localhost:8005/iiifserver/iiif/2/ledger-6.jpg",
    ]
    images = [
        ServiceImage.objects.create(
            id=fixed_id(100 + position),
            service=service,
            position=position,
            image_server=server,
            image_service_url=url,
            width=4000,
            height=6000,
        )
        for position, (server, url) in enumerate(zip(servers, urls), start=1)
    ]
    images[0].canvas_id = "http://localhost:8182/iiif/manifest/canvas/kept.json"
    images[0].save()
    images[2].label = {"en": ["Folio 3 recto"]}
    images[2].summary = {"en": ["Water damage at the foot"]}
    images[2].save()

    service.thumbnail_image = images[1]
    service.start_image = images[1]
    service.save()

    part_1 = Section.objects.create(
        id=fixed_id(200),
        service=service,
        label={"en": ["Part 1"]},
        first_image=images[0],
        last_image=images[2],
    )
    chapter = Section.objects.create(
        id=fixed_id(201),
        service=service,
        parent=part_1,
        label={"en": ["Chapter"]},
        first_image=images[1],
        last_image=images[2],
        range_id="https://example.org/ranges/kept",
    )
    part_2 = Section.objects.create(
        id=fixed_id(202),
        service=service,
        label={"en": ["Part 2"]},
        first_image=images[3],
        last_image=images[4],
        behavior=["no-nav"],
    )

    volume = FieldDefinition.objects.create(
        id=fixed_id(300),
        service=service,
        level=FieldDefinition.Level.SERVICE,
        label={"en": ["Volume"]},
        position=1,
    )
    pages = FieldDefinition.objects.create(
        id=fixed_id(301),
        service=service,
        level=FieldDefinition.Level.SECTION,
        label={"en": ["Pages"]},
        position=1,
    )
    folio = FieldDefinition.objects.create(
        id=fixed_id(302),
        service=service,
        level=FieldDefinition.Level.IMAGE,
        label={"en": ["Folio"], "fr": ["Feuillet"]},
        position=1,
    )
    FieldValue.objects.create(definition=volume, value={"none": ["3"]})
    FieldValue.objects.create(definition=pages, section=part_1, value={"none": ["1-3"]})
    FieldValue.objects.create(definition=pages, section=chapter, value={"en": []})
    FieldValue.objects.create(
        definition=folio, image=images[2], value={"en": ["3r"], "fr": ["3 recto"]}
    )
    return service, images, [part_1, chapter, part_2]


class GoldenFileTests(TestCase):
    def setUp(self):
        self.service, self.images, self.sections = build_ledger()

    def assertMatchesGolden(self, manifest, name):
        path = GOLDEN / name
        written = json.dumps(manifest, indent=2, ensure_ascii=False) + "\n"
        if os.environ.get("ARCHES_IIIF_UPDATE_GOLDEN"):
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(written, encoding="utf-8")
        self.assertEqual(manifest, json.loads(path.read_text(encoding="utf-8")))

    def test_presentation_3_matches_the_golden_file(self):
        self.assertMatchesGolden(
            manifests.build_v3(self.service, BASE_URL), "ledger.v3.json"
        )

    def test_presentation_2_matches_the_golden_file(self):
        self.assertMatchesGolden(
            manifests.build_v2(self.service, BASE_URL), "ledger.v2.json"
        )

    def test_both_pass_the_iiif_validators(self):
        validate_v3(manifests.build_v3(self.service, BASE_URL))
        validate_v2(manifests.build_v2(self.service, BASE_URL))

    def test_the_validators_catch_a_broken_manifest(self):
        broken_v3 = manifests.build_v3(self.service, BASE_URL)
        broken_v3["behavior"] = ["not-a-behavior"]
        with self.assertRaises(Exception):
            validate_v3(broken_v3)

        broken_v2 = manifests.build_v2(self.service, BASE_URL)
        del canvases_v2(broken_v2)[0]["width"]
        with self.assertRaises(Exception):
            validate_v2(broken_v2)

    def test_imported_ids_are_kept(self):
        v3 = manifests.build_v3(self.service, BASE_URL)
        self.assertEqual(
            v3["items"][0]["id"], "http://localhost:8182/iiif/manifest/canvas/kept.json"
        )
        chapter = v3["structures"][0]["items"][1]
        self.assertEqual(chapter["id"], "https://example.org/ranges/kept")

    def test_takes_a_fixed_number_of_queries(self):
        with self.assertNumQueries(3):
            manifests.build_v3(self.service, BASE_URL)


class CoreCompatibilityTests(TestCase):
    """Core's annotations and viewer read the Presentation 2.1 copy."""

    def setUp(self):
        self.service, self.images, _ = build_ledger()
        self.v3 = manifests.build_v3(self.service, BASE_URL)
        self.v2 = manifests.build_v2(self.service, BASE_URL)

    def test_each_canvas_names_its_image_service_where_core_looks(self):
        self.assertEqual(
            [
                canvas["images"][0]["resource"]["service"]["@id"]
                for canvas in canvases_v2(self.v2)
            ],
            [image.image_service_url for image in self.images],
        )

    def test_both_versions_use_the_same_canvas_ids(self):
        self.assertEqual(
            [canvas["id"] for canvas in self.v3["items"]],
            [canvas["@id"] for canvas in canvases_v2(self.v2)],
        )


class StructureTests(TestCase):
    def setUp(self):
        self.service = make_service()
        self.images = add_images(self.service, 6)

    def make(self, label, first, last, parent=None):
        return Section.objects.create(
            service=self.service,
            parent=parent,
            label={"en": [label]},
            first_image=self.images[first - 1],
            last_image=self.images[last - 1],
        )

    def outline(self, items):
        """Ranges as (label, [members]); canvases as their position."""
        positions = {
            f"{BASE_URL.rstrip('/')}/canvas/{image.pk}": image.position
            for image in self.images
        }
        return [
            (
                (item["label"]["en"][0], self.outline(item["items"]))
                if item["type"] == "Range"
                else positions[item["id"]]
            )
            for item in items
        ]

    def test_canvases_and_ranges_interleave_in_image_order(self):
        whole = self.make("Whole", 1, 6)
        self.make("Middle", 3, 4, parent=whole)

        structures = manifests.build_v3(self.service, BASE_URL)["structures"]

        self.assertEqual(
            self.outline(structures), [("Whole", [1, 2, ("Middle", [3, 4]), 5, 6])]
        )

    def test_overlapping_sections_do_not_repeat_canvases(self):
        whole = self.make("Whole", 1, 6)
        self.make("Long", 2, 5, parent=whole)
        self.make("Short", 2, 3, parent=whole)
        self.make("Late", 4, 6, parent=whole)

        structures = manifests.build_v3(self.service, BASE_URL)["structures"]

        self.assertEqual(
            self.outline(structures),
            [
                (
                    "Whole",
                    [1, ("Long", [2, 3, 4, 5]), ("Short", [2, 3]), ("Late", [4, 5, 6])],
                )
            ],
        )

    def test_presentation_2_ranges_are_flat_and_list_every_canvas(self):
        whole = self.make("Whole", 1, 4)
        middle = self.make("Middle", 2, 3, parent=whole)

        v2 = manifests.build_v2(self.service, BASE_URL)

        whole_id = f"{BASE_URL.rstrip('/')}/range/{whole.pk}"
        middle_id = f"{BASE_URL.rstrip('/')}/range/{middle.pk}"
        self.assertEqual(
            [(entry["@id"], entry.get("ranges")) for entry in v2["structures"]],
            [(whole_id, [middle_id]), (middle_id, None)],
        )
        self.assertEqual(len(v2["structures"][0]["canvases"]), 4)
        validate_v2(v2)

    def test_a_service_without_sections_has_no_structures(self):
        self.assertNotIn("structures", manifests.build_v3(self.service, BASE_URL))
        self.assertNotIn("structures", manifests.build_v2(self.service, BASE_URL))


class EdgeCaseTests(TestCase):
    def test_an_empty_service_is_still_a_valid_manifest(self):
        service = Service.objects.create(label={})

        v3 = manifests.build_v3(service, BASE_URL)
        v2 = manifests.build_v2(service, BASE_URL)

        self.assertEqual(v3["label"], {"none": [""]})
        self.assertEqual(v3["items"], [])
        self.assertNotIn("thumbnail", v3)
        self.assertNotIn("thumbnail", v2)
        validate_v3(v3)

    def test_an_unlabelled_image_is_labelled_with_its_position(self):
        service = make_service()
        add_images(service, 2)

        v3 = manifests.build_v3(service, BASE_URL)
        v2 = manifests.build_v2(service, BASE_URL)

        self.assertEqual(
            [canvas["label"] for canvas in v3["items"]],
            [{"none": ["1"]}, {"none": ["2"]}],
        )
        self.assertEqual([canvas["label"] for canvas in canvases_v2(v2)], ["1", "2"])

    def test_the_cover_defaults_to_the_first_image(self):
        service = make_service()
        images = add_images(service, 2)

        v3 = manifests.build_v3(service, BASE_URL)

        self.assertEqual(
            v3["thumbnail"][0]["service"][0]["id"], images[0].image_service_url
        )
        self.assertNotIn("start", v3)

    def test_viewing_direction_is_written_only_when_not_the_default(self):
        service = make_service()
        self.assertNotIn("viewingDirection", manifests.build_v3(service, BASE_URL))

        service.viewing_direction = "right-to-left"
        self.assertEqual(
            manifests.build_v3(service, BASE_URL)["viewingDirection"], "right-to-left"
        )
        self.assertEqual(
            manifests.build_v2(service, BASE_URL)["viewingDirection"], "right-to-left"
        )

    def test_behaviors_without_a_presentation_2_hint_are_dropped(self):
        service = Service.objects.create(label={"en": ["x"]}, behavior=["no-nav"])
        self.assertNotIn("viewingHint", manifests.build_v2(service, BASE_URL))


class PlainTextTests(TestCase):
    def test_picks_the_language_then_none_then_the_first(self):
        value = {"fr": ["Registre"], "none": ["42"], "en": ["Ledger", "Book"]}
        self.assertEqual(manifests.plain(value, "en"), "Ledger; Book")
        self.assertEqual(manifests.plain(value, "de"), "42")
        self.assertEqual(manifests.plain({"fr": ["Registre"]}, "de"), "Registre")
        self.assertEqual(manifests.plain({"en": []}, "en"), "")
        self.assertEqual(manifests.plain({}, "en"), "")

    @override_settings(LANGUAGE_CODE="fr")
    def test_presentation_2_defaults_to_the_site_language(self):
        service = Service.objects.create(label={"en": ["Ledger"], "fr": ["Registre"]})
        self.assertEqual(manifests.build_v2(service, BASE_URL)["label"], "Registre")
        self.assertEqual(
            manifests.build_v2(service, BASE_URL, language="en")["label"], "Ledger"
        )

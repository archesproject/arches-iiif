import copy
import io
import uuid

from django.core.management import CommandError, call_command
from django.test import TestCase

from arches.app.models.models import IIIFManifest

from arches_iiif import importer, manifests
from arches_iiif.importer import Status, import_manifests
from arches_iiif.models import FieldDefinition, ImageServer, Section, Service

CORE = "http://localhost:8182/iiif/manifest"
SERVER = "http://localhost:8005/iiifserver/iiif/2"


def core_canvas(number):
    """A canvas the way core's Image Service Manager writes one."""
    canvas_id = f"{CORE}/canvas/{number}.json"
    service = {
        "@context": "http://iiif.io/api/image/2/context.json",
        "@id": f"{SERVER}/page-{number}.jpg",
        "profile": "http://iiif.io/api/image/2/level2.json",
    }
    return {
        "@id": canvas_id,
        "@type": "sc:Canvas",
        "height": 6000,
        "width": 4000,
        "images": [
            {
                "@id": f"{CORE}/annotation/{number}.json",
                "@type": "oa.Annotation",
                "motivation": "unknown",
                "on": canvas_id,
                "resource": {
                    "@id": f"{SERVER}/page-{number}.jpg/full/full/0/default.jpg",
                    "@type": "dctypes:Image",
                    "format": "image/jpeg",
                    "height": 6000,
                    "width": 4000,
                    "service": service,
                },
            }
        ],
        "label": f"page-{number}",
        "license": "TBD",
        "thumbnail": {"@id": "x", "service": service},
    }


def core_manifest(canvas_count=3, **properties):
    globalid = uuid.uuid4()
    manifest = {
        "@context": "http://iiif.io/api/presentation/2/context.json",
        "@type": "sc:Manifest",
        "@id": f"http://localhost:8005/manifest/{globalid}",
        "description": "",
        "label": "Ledger",
        "attribution": "",
        "logo": "",
        "metadata": [],
        "sequences": [
            {
                "@id": f"{CORE}/sequence/TBD.json",
                "@type": "sc:Sequence",
                "canvases": [
                    core_canvas(number) for number in range(1, canvas_count + 1)
                ],
                "label": "Object",
                "startCanvas": "",
            }
        ],
        **properties,
    }
    return IIIFManifest.objects.create(
        label=manifest["label"],
        url=f"/manifest/{globalid}",
        manifest=manifest,
        globalid=globalid,
    )


def canvas_id(number):
    return f"{CORE}/canvas/{number}.json"


def import_one(row, **options):
    (report,) = import_manifests([row], commit=True, **options)
    return report


class CoreManifestTests(TestCase):
    def test_a_core_manifest_becomes_a_service_with_the_same_ids(self):
        row = core_manifest()

        report = import_one(row)

        self.assertEqual((report.status, report.images), (Status.NEW, 3))
        self.assertEqual(report.warnings, [])
        service = Service.objects.get(pk=row.globalid)
        self.assertEqual(service.core_manifest, row)
        self.assertEqual(service.label, {"en": ["Ledger"]})
        self.assertEqual(service.summary, {})
        self.assertIsNone(service.required_statement)
        self.assertEqual(service.rights, "")
        image = service.images.get(position=2)
        self.assertEqual(image.canvas_id, canvas_id(2))
        self.assertEqual(image.image_service_url, f"{SERVER}/page-2.jpg")
        self.assertEqual((image.width, image.height), (4000, 6000))
        self.assertEqual(image.label, {"en": ["page-2"]})

    def test_the_presentation_2_copy_keeps_cores_ids(self):
        """Core's annotations find images by service ID; viewers by canvas ID."""
        row = core_manifest()
        import_one(row)

        generated = manifests.build_v2(
            Service.objects.get(pk=row.globalid), "https://example.org/x"
        )

        def ids(manifest):
            return [
                (canvas["@id"], canvas["images"][0]["resource"]["service"]["@id"])
                for canvas in manifest["sequences"][0]["canvases"]
            ]

        self.assertEqual(ids(generated), ids(row.manifest))

    def test_a_dry_run_writes_nothing(self):
        row = core_manifest()

        (report,) = import_manifests([row])

        self.assertEqual((report.status, report.images), (Status.NEW, 3))
        self.assertFalse(Service.objects.exists())

    def test_imports_every_row_by_default(self):
        core_manifest()
        core_manifest()
        self.assertEqual(len(import_manifests(commit=True)), 2)
        self.assertEqual(Service.objects.count(), 2)


class ReimportTests(TestCase):
    def setUp(self):
        self.row = core_manifest()
        import_one(self.row)

    def change_in_core(self, change):
        manifest = copy.deepcopy(self.row.manifest)
        change(manifest)
        self.row.manifest = manifest
        self.row.save()

    def test_an_unchanged_row_is_left_alone(self):
        service = Service.objects.get(pk=self.row.globalid)
        service.label = {"en": ["Edited here"]}
        service.save()

        report = import_one(self.row)

        self.assertEqual(report.status, Status.UNCHANGED)
        service.refresh_from_db()
        self.assertEqual(service.label, {"en": ["Edited here"]})

    def test_a_row_changed_in_core_is_reported_not_replaced(self):
        self.change_in_core(lambda m: m["sequences"][0]["canvases"].pop())

        report = import_one(self.row)

        self.assertEqual(report.status, Status.CHANGED)
        self.assertEqual(Service.objects.get().images.count(), 3)

    def test_update_replaces_a_row_changed_in_core(self):
        self.change_in_core(lambda m: m["sequences"][0]["canvases"].pop())

        report = import_one(self.row, update=True)

        self.assertEqual((report.status, report.images), (Status.UPDATED, 2))
        self.assertEqual(Service.objects.get().images.count(), 2)
        self.assertEqual(import_one(self.row).status, Status.UNCHANGED)

    def test_a_failed_update_leaves_the_service_as_it_was(self):
        self.change_in_core(lambda m: m["sequences"][0]["canvases"][0].pop("width"))

        report = import_one(self.row, update=True)

        self.assertEqual(report.status, Status.SKIPPED)
        self.assertEqual(report.warnings, ["Could not be read: missing width"])
        self.assertEqual(Service.objects.get().images.count(), 3)


class Presentation2Tests(TestCase):
    """Manifests from elsewhere (packages, other tools) use more of 2.1."""

    def test_descriptive_properties(self):
        row = core_manifest(
            label=[{"@value": "Registre", "@language": "fr"}, "Ledger"],
            description="Accounts",
            attribution="Example Archive",
            license="http://creativecommons.org/licenses/by/4.0/",
            viewingDirection="right-to-left",
            viewingHint=["paged", "top"],
            logo="https://example.org/logo.png",
        )
        row.manifest["sequences"][0]["startCanvas"] = canvas_id(2)
        row.save()

        report = import_one(row)

        service = Service.objects.get()
        self.assertEqual(service.label, {"fr": ["Registre"], "en": ["Ledger"]})
        self.assertEqual(service.summary, {"en": ["Accounts"]})
        self.assertEqual(
            service.required_statement,
            {"label": {"en": ["Attribution"]}, "value": {"en": ["Example Archive"]}},
        )
        self.assertEqual(service.rights, "http://creativecommons.org/licenses/by/4.0/")
        self.assertEqual(service.viewing_direction, "right-to-left")
        self.assertEqual(service.behavior, ["paged"])
        self.assertEqual(service.start_image.position, 2)
        self.assertEqual(
            report.warnings,
            [
                "The viewing hint top has no IIIF 3 behavior; dropped.",
                "The manifest's logo was not imported.",
            ],
        )

    def test_a_license_that_is_not_a_url_is_reported(self):
        row = core_manifest(license="All rights reserved")
        row.manifest["sequences"][0]["canvases"][0]["license"] = "Ask us"
        row.save()

        report = import_one(row)

        self.assertEqual(Service.objects.get().rights, "")
        self.assertEqual(
            report.warnings,
            [
                "The manifest has a license that isn't a URL; it was not imported.",
                "Canvas 1 has a license that isn't a URL; it was not imported.",
            ],
        )

    def test_the_language_option_sets_plain_text_language(self):
        import_one(core_manifest(), language="fr")
        self.assertEqual(Service.objects.get().label, {"fr": ["Ledger"]})

    def test_metadata_becomes_other_fields_shared_across_images(self):
        row = core_manifest(
            metadata=[
                {"label": "Volume", "value": "3"},
                {"label": "Empty", "value": ""},
            ]
        )
        canvases = row.manifest["sequences"][0]["canvases"]
        canvases[0]["metadata"] = [{"label": "Folio", "value": "1r"}]
        canvases[1]["metadata"] = [
            {"label": "Folio", "value": "1v"},
            {"label": "Hand", "value": "B"},
        ]
        row.save()

        import_one(row)

        definitions = FieldDefinition.objects.order_by("level", "position")
        self.assertEqual(
            [(d.level, d.label["en"][0], d.position) for d in definitions],
            [("image", "Folio", 1), ("image", "Hand", 2), ("service", "Volume", 1)],
        )
        folio = definitions.get(label={"en": ["Folio"]})
        self.assertEqual(
            sorted(value.value["en"][0] for value in folio.values.all()), ["1r", "1v"]
        )

    def test_canvases_without_an_image_service_are_left_out(self):
        row = core_manifest(4)
        canvases = row.manifest["sequences"][0]["canvases"]
        canvases[1]["images"] = []
        canvases[2]["images"].append(copy.deepcopy(canvases[2]["images"][0]))
        row.save()

        report = import_one(row)

        self.assertEqual(report.images, 3)
        self.assertEqual(
            list(Service.objects.get().images.values_list("canvas_id", "position")),
            [(canvas_id(1), 1), (canvas_id(3), 2), (canvas_id(4), 3)],
        )
        self.assertEqual(
            report.warnings,
            [
                "Canvas 2 has no IIIF image service; not imported.",
                "Canvas 3 has more than one image; kept the first.",
            ],
        )

    def test_images_are_matched_to_known_image_servers(self):
        ImageServer.objects.create(
            name="Local", kind="local", base_url="http://localhost:8005/iiifserver/"
        )
        server = ImageServer.objects.create(
            name="Core", kind="local", base_url=f"{SERVER}/"
        )

        import_one(core_manifest(1))

        image = Service.objects.get().images.get()
        self.assertEqual((image.image_server, image.file_name), (server, "page-1.jpg"))


class SkippedRowTests(TestCase):
    def assertSkipped(self, row, reason):
        report = import_one(row)
        self.assertEqual((report.status, report.warnings), (Status.SKIPPED, [reason]))
        self.assertFalse(Service.objects.exists())

    def test_rows_that_are_not_presentation_2(self):
        row = core_manifest()
        row.manifest = None
        self.assertSkipped(row, "The row has no manifest.")
        row.manifest = {"type": "Manifest", "items": []}
        self.assertSkipped(row, "Not a IIIF Presentation 2 manifest.")
        row.manifest = {"sequences": []}
        self.assertSkipped(row, "The manifest has no sequence.")

    def test_malformed_values(self):
        self.assertSkipped(
            core_manifest(metadata=["just text"]),
            "Could not be read: 'str' object has no attribute 'get'",
        )

    def test_values_the_models_refuse(self):
        self.assertSkipped(
            core_manifest(viewingDirection="sideways"),
            "Could not be read: Value 'sideways' is not a valid choice.",
        )


class RangeTests(TestCase):
    def import_ranges(self, ranges, canvas_count=6):
        row = core_manifest(canvas_count, structures=ranges)
        report = import_one(row)
        return report, {
            section.range_id: section
            for section in Section.objects.select_related(
                "parent", "first_image", "last_image"
            )
        }

    def span(self, section):
        return (section.first_image.position, section.last_image.position)

    def test_nested_ranges_from_ranges_lists(self):
        report, sections = self.import_ranges(
            [
                {"@id": "r/all", "label": "All", "ranges": ["r/a", "r/b"]},
                {"@id": "r/a", "label": "A", "canvases": [canvas_id(1), canvas_id(2)]},
                {"@id": "r/b", "label": "B", "canvases": [canvas_id(3), canvas_id(4)]},
            ]
        )

        self.assertEqual((report.sections, report.warnings), (3, []))
        self.assertEqual(self.span(sections["r/all"]), (1, 4))
        self.assertEqual(sections["r/a"].parent, sections["r/all"])
        self.assertEqual(sections["r/b"].label, {"en": ["B"]})

    def test_nested_ranges_from_within_and_members(self):
        report, sections = self.import_ranges(
            [
                {
                    "@id": "r/top",
                    "members": [
                        {"@id": canvas_id(1), "@type": "sc:Canvas"},
                        {"@id": "r/mid", "@type": "sc:Range"},
                    ],
                    "metadata": [{"label": "Pages", "value": "1-3"}],
                },
                {"@id": "r/mid", "canvases": [canvas_id(2)]},
                {"@id": "r/low", "within": "r/mid", "canvases": [canvas_id(3)]},
                {"@id": "r/manifest-level", "within": "http://elsewhere"},
                {"label": "no id"},
            ]
        )

        self.assertEqual(self.span(sections["r/top"]), (1, 3))
        self.assertEqual(sections["r/mid"].parent, sections["r/top"])
        self.assertEqual(sections["r/low"].parent, sections["r/mid"])
        self.assertEqual(sections["r/top"].field_values.get().value, {"en": ["1-3"]})
        self.assertEqual(
            report.warnings,
            ["Range r/manifest-level has no imported canvases; not imported."],
        )

    def test_gaps_empty_ranges_and_loops_are_reported(self):
        report, sections = self.import_ranges(
            [
                {"@id": "r/gap", "canvases": [canvas_id(1), canvas_id(3)]},
                {"@id": "r/empty", "canvases": ["unknown"], "ranges": ["r/inner"]},
                {"@id": "r/inner"},
                {"@id": "r/x", "ranges": ["r/y"], "canvases": [canvas_id(5)]},
                {"@id": "r/y", "ranges": ["r/x"]},
            ]
        )

        self.assertEqual(list(sections), ["r/gap"])
        self.assertEqual(self.span(sections["r/gap"]), (1, 3))
        self.assertEqual(
            report.warnings,
            [
                "Range r/gap skips some canvases; imported as one run from image "
                "1 to 3.",
                "Range r/empty has no imported canvases; not imported.",
                "Range r/inner has no imported canvases; not imported.",
                "Range r/x is inside itself; not imported.",
                "Range r/y is inside itself; not imported.",
            ],
        )

    def test_a_range_that_lists_its_parent_again_is_created_once(self):
        report, sections = self.import_ranges(
            [
                {"@id": "r/a", "ranges": ["r/b"], "canvases": [canvas_id(1)]},
                {"@id": "r/b", "ranges": ["r/c"], "canvases": [canvas_id(2)]},
                {"@id": "r/c", "ranges": ["r/b"], "canvases": [canvas_id(3)]},
            ]
        )
        self.assertEqual(report.warnings, [])
        self.assertEqual(sections["r/c"].parent, sections["r/b"])
        self.assertEqual(self.span(sections["r/a"]), (1, 3))


class LanguageMapTests(TestCase):
    def test_plain_tagged_and_mixed_values(self):
        self.assertEqual(importer.language_map("x", "en"), {"en": ["x"]})
        self.assertEqual(importer.language_map(None, "en"), {})
        self.assertEqual(importer.language_map(["", 42], "en"), {"en": ["42"]})
        self.assertEqual(
            importer.language_map(
                [{"@value": "a", "@language": "fr"}, {"@value": "b"}, "c"], "en"
            ),
            {"fr": ["a"], "en": ["b", "c"]},
        )


class CommandTests(TestCase):
    def run_command(self, *args):
        output = io.StringIO()
        call_command("arches_iiif_import", *args, stdout=output)
        return output.getvalue()

    def test_a_dry_run_reports_and_writes_nothing(self):
        row = core_manifest()

        output = self.run_command()

        self.assertIn(
            f"new              {row.globalid}  Ledger  (3 images, 0 sections)", output
        )
        self.assertIn("1 new", output)
        self.assertIn("Dry run: nothing was written.", output)
        self.assertFalse(Service.objects.exists())

    def test_commit_update_and_one_manifest(self):
        row = core_manifest()
        other = core_manifest(1, logo="https://example.org/logo.png")

        output = self.run_command("--commit", "--manifest", str(other.globalid))
        self.assertIn("    - The manifest's logo was not imported.", output)
        self.assertEqual(
            list(Service.objects.values_list("pk", flat=True)), [other.globalid]
        )

        self.run_command("--commit")
        row.manifest["label"] = "Changed"
        row.save()
        output = self.run_command("--commit")
        self.assertIn("use --update to replace them", output)

        output = self.run_command("--commit", "--update", "--language", "en")
        self.assertIn(f"unchanged        {other.globalid}  Ledger  (1 images", output)
        self.assertIn("1 updated", output)

    def test_unknown_globalid_and_empty_table(self):
        with self.assertRaisesMessage(CommandError, "No core manifest with globalid"):
            self.run_command("--manifest", str(uuid.uuid4()))
        self.assertIn("No core manifests found.", self.run_command())

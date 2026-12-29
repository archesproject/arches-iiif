from django.core.exceptions import ValidationError
from django.db import IntegrityError, connection, transaction
from django.db.models import RestrictedError
from django.test import TestCase

from arches.app.models.models import IIIFManifest

from arches_iiif.models import (
    FieldDefinition,
    FieldValue,
    ImageServer,
    PublishedVersion,
    Section,
    Service,
    ServiceImage,
)
from arches_iiif.validators import (
    validate_behaviors,
    validate_language_map,
    validate_required_statement,
)


def make_service(label="Ledger"):
    return Service.objects.create(label={"en": [label]})


def check_deferred_constraints():
    """Check deferred constraints now, as a commit would.

    TestCase never commits, so deferred constraints are otherwise never checked.
    Setting them IMMEDIATE checks what is pending; setting them DEFERRED again
    restores normal behaviour for the rest of the test.
    """
    with connection.cursor() as cursor:
        cursor.execute("SET CONSTRAINTS ALL IMMEDIATE")
        cursor.execute("SET CONSTRAINTS ALL DEFERRED")


def add_images(service, count):
    return [
        ServiceImage.objects.create(
            service=service,
            position=position,
            image_service_url=f"http://localhost:8182/iiif/3/{service.pk}-{position}",
            width=4400,
            height=5900,
        )
        for position in range(1, count + 1)
    ]


class ValidatorTests(TestCase):
    def test_language_map_accepts_several_languages_and_none(self):
        validate_language_map({"en": ["Ledger"], "fr": ["Registre"], "none": ["42"]})
        validate_language_map({})

    def test_language_map_rejects_plain_strings(self):
        for bad in ("Ledger", {"en": "Ledger"}, {"en": [1]}, {"": ["x"]}):
            with self.subTest(bad=bad), self.assertRaises(ValidationError):
                validate_language_map(bad)

    def test_required_statement_needs_label_and_value(self):
        validate_required_statement(None)
        validate_required_statement(
            {"label": {"en": ["Credit"]}, "value": {"en": ["Museum archives"]}}
        )
        with self.assertRaises(ValidationError):
            validate_required_statement({"label": {"en": ["Credit"]}})

    def test_behaviors_must_be_known(self):
        validate_behaviors(["paged", "non-paged"])
        with self.assertRaises(ValidationError):
            validate_behaviors(["sideways"])
        with self.assertRaises(ValidationError):
            validate_behaviors("paged")


class ImageServerTests(TestCase):
    def test_is_shown_by_name(self):
        server = ImageServer(
            name="Local Cantaloupe", kind="local", base_url="http://a/"
        )
        self.assertEqual(str(server), "Local Cantaloupe")

    def test_only_one_default_server(self):
        ImageServer.objects.create(
            name="Local", kind="local", base_url="http://a/iiif/3/", is_default=True
        )
        with self.assertRaises(IntegrityError), transaction.atomic():
            ImageServer.objects.create(
                name="Other", kind="local", base_url="http://b/iiif/3/", is_default=True
            )

    def test_partner_servers_have_no_upload_directory(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            ImageServer.objects.create(
                name="Partner",
                kind="partner",
                base_url="http://partner/iiif/3/",
                upload_directory="/tmp/uploads",
            )


class ServiceImageTests(TestCase):
    def test_images_come_back_in_position_order(self):
        service = make_service()
        first, second, third = add_images(service, 3)
        third.position, first.position = 0, 4
        third.save()
        first.save()

        self.assertEqual(list(service.images.all()), [third, second, first])

    def test_two_images_cannot_share_a_position(self):
        service = make_service()
        add_images(service, 1)
        with self.assertRaises(IntegrityError), transaction.atomic():
            add_images(service, 1)
            check_deferred_constraints()

    def test_positions_can_be_swapped_inside_one_transaction(self):
        service = make_service()
        first, second = add_images(service, 2)
        with transaction.atomic():
            first.position, second.position = 2, 1
            first.save()
            second.save()
            check_deferred_constraints()

        self.assertEqual(list(service.images.all()), [second, first])

    def test_thumbnail_must_be_from_the_same_service(self):
        service, other = make_service(), make_service("Other")
        (foreign_image,) = add_images(other, 1)
        service.thumbnail_image = foreign_image
        with self.assertRaises(ValidationError):
            service.clean()


class SectionTests(TestCase):
    def setUp(self):
        self.service = make_service()
        self.images = add_images(self.service, 10)

    def section(self, first, last, parent=None, label="Section"):
        return Section(
            service=self.service,
            parent=parent,
            label={"en": [label]},
            first_image=self.images[first - 1],
            last_image=self.images[last - 1],
        )

    def test_a_valid_three_level_tree(self):
        volume = self.section(1, 10, label="Vol. 4")
        volume.full_clean()
        volume.save()
        index = self.section(7, 10, parent=volume, label="Index")
        index.full_clean()
        index.save()
        letters = self.section(7, 8, parent=index, label="A–C")
        letters.full_clean()
        letters.save()

        self.assertEqual(list(volume.children.all()), [index])
        self.assertEqual(list(index.children.all()), [letters])

    def test_first_image_must_come_before_last(self):
        with self.assertRaises(ValidationError):
            self.section(5, 3).full_clean()

    def test_images_must_be_in_the_same_service(self):
        (foreign_image,) = add_images(make_service("Other"), 1)
        section = self.section(1, 2)
        section.last_image = foreign_image
        with self.assertRaises(ValidationError):
            section.full_clean()

    def test_edge_checks_wait_until_both_edges_are_set(self):
        section = self.section(1, 2)
        section.last_image = None
        section.clean()

    def test_the_parent_must_be_in_the_same_service(self):
        other_service = make_service("Other")
        other_images = add_images(other_service, 2)
        foreign_parent = Section.objects.create(
            service=other_service,
            first_image=other_images[0],
            last_image=other_images[1],
        )
        with self.assertRaises(ValidationError):
            self.section(1, 2, parent=foreign_parent).full_clean()

    def test_a_smaller_section_must_sit_inside_its_parent(self):
        parent = self.section(3, 6)
        parent.save()
        with self.assertRaises(ValidationError):
            self.section(2, 4, parent=parent).full_clean()

    def test_a_section_cannot_be_inside_itself(self):
        outer = self.section(1, 10)
        outer.save()
        inner = self.section(2, 5, parent=outer)
        inner.save()
        outer.parent = inner
        with self.assertRaises(ValidationError):
            outer.full_clean()

    def test_an_image_that_starts_a_section_cannot_be_deleted(self):
        self.section(2, 4).save()
        with self.assertRaises(RestrictedError):
            self.images[1].delete()

    def test_deleting_the_service_deletes_its_sections_and_images(self):
        parent = self.section(1, 10)
        parent.save()
        self.section(2, 4, parent=parent).save()

        self.service.delete()

        self.assertFalse(Section.objects.exists())
        self.assertFalse(ServiceImage.objects.exists())


class FieldValueTests(TestCase):
    def setUp(self):
        self.service = make_service()
        (self.image,) = add_images(self.service, 1)
        self.image_field = FieldDefinition.objects.create(
            service=self.service, level="image", label={"en": ["Volume"]}, position=1
        )
        self.service_field = FieldDefinition.objects.create(
            service=self.service,
            level="service",
            label={"en": ["Repository"]},
            position=1,
        )

    def test_a_value_targets_at_most_one_section_or_image(self):
        section = Section.objects.create(
            service=self.service, first_image=self.image, last_image=self.image
        )
        with self.assertRaises(IntegrityError), transaction.atomic():
            FieldValue.objects.create(
                definition=self.image_field, image=self.image, section=section
            )

    def test_one_value_per_field_and_image(self):
        FieldValue.objects.create(
            definition=self.image_field, image=self.image, value={"en": ["Vol. 1"]}
        )
        with self.assertRaises(IntegrityError), transaction.atomic():
            FieldValue.objects.create(
                definition=self.image_field, image=self.image, value={"en": ["Vol. 2"]}
            )

    def test_one_value_per_service_level_field(self):
        FieldValue.objects.create(definition=self.service_field)
        with self.assertRaises(IntegrityError), transaction.atomic():
            FieldValue.objects.create(definition=self.service_field)

    def test_value_must_match_its_fields_level(self):
        with self.assertRaises(ValidationError):
            FieldValue(definition=self.image_field).full_clean()
        with self.assertRaises(ValidationError):
            FieldValue(definition=self.service_field, image=self.image).full_clean()

    def test_value_must_be_in_the_fields_service(self):
        (foreign_image,) = add_images(make_service("Other"), 1)
        with self.assertRaises(ValidationError):
            FieldValue(definition=self.image_field, image=foreign_image).full_clean()


class PublishedVersionTests(TestCase):
    def test_version_numbers_are_unique_per_service(self):
        service = make_service()
        PublishedVersion.objects.create(
            service=service, number=1, manifest_v3={}, manifest_v2={}
        )
        PublishedVersion.objects.create(
            service=make_service("Other"), number=1, manifest_v3={}, manifest_v2={}
        )
        with self.assertRaises(IntegrityError), transaction.atomic():
            PublishedVersion.objects.create(
                service=service, number=1, manifest_v3={}, manifest_v2={}
            )


class CoreManifestLinkTests(TestCase):
    def test_deleting_cores_copy_keeps_the_service(self):
        core_manifest = IIIFManifest.objects.create(
            label="Ledger",
            url="/manifest/1",
            manifest={"sequences": [{"canvases": []}]},
        )
        service = Service.objects.create(
            label={"en": ["Ledger"]}, core_manifest=core_manifest
        )

        core_manifest.delete()

        service.refresh_from_db()
        self.assertIsNone(service.core_manifest)

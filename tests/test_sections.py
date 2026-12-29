from django.core.exceptions import ValidationError
from django.test import TestCase

from arches_iiif import sections
from arches_iiif.models import Section
from arches_iiif.ordering import OrderingError

from tests.test_models import add_images, make_service


class SectionTreeTestCase(TestCase):
    """A tree like the design's: Vol. 3 (1-4), Vol. 4 (5-12) with Index (9-12)
    holding A-C (9-10) and D-L (11-12)."""

    def setUp(self):
        self.service = make_service()
        self.images = add_images(self.service, 12)
        self.volume_3 = self.make("Vol. 3", 1, 4)
        self.volume_4 = self.make("Vol. 4", 5, 12)
        self.index = self.make("Index", 9, 12, parent=self.volume_4)
        self.a_to_c = self.make("A-C", 9, 10, parent=self.index)
        self.d_to_l = self.make("D-L", 11, 12, parent=self.index)

    def make(self, label, first, last, parent=None):
        return Section.objects.create(
            service=self.service,
            parent=parent,
            label={"en": [label]},
            first_image=self.images[first - 1],
            last_image=self.images[last - 1],
        )

    def tree(self):
        def label(section):
            return section.label["en"][0]

        return {
            label(section): label(section.parent) if section.parent else None
            for section in Section.objects.filter(service=self.service)
        }


class SectionTreeTests(SectionTreeTestCase):
    def test_sections_in_order_puts_the_longer_first_on_ties(self):
        ordered = sections.sections_in_order(Section.objects.filter(parent=self.index))
        self.assertEqual([s.pk for s in ordered], [self.a_to_c.pk, self.d_to_l.pk])

        index_and_a_to_c = sections.sections_in_order(
            Section.objects.filter(pk__in=[self.a_to_c.pk, self.index.pk])
        )
        self.assertEqual(
            [s.pk for s in index_and_a_to_c], [self.index.pk, self.a_to_c.pk]
        )

    def test_indent_into_the_section_above_growing_it(self):
        grew = sections.indent(self.volume_4)

        self.assertTrue(grew)
        self.assertEqual(self.tree()["Vol. 4"], "Vol. 3")
        self.volume_3.refresh_from_db()
        self.assertEqual(self.volume_3.last_image, self.images[11])

    def test_indent_without_growing(self):
        errata = self.make("Errata", 9, 9, parent=self.index)

        grew = sections.indent(errata)

        self.assertFalse(grew)
        self.assertEqual(self.tree()["Errata"], "A-C")
        self.a_to_c.refresh_from_db()
        self.assertEqual(self.a_to_c.last_image, self.images[9])

    def test_indent_grows_the_end_of_the_section_above(self):
        grew = sections.indent(self.d_to_l)

        self.assertTrue(grew)
        self.a_to_c.refresh_from_db()
        self.assertEqual(self.a_to_c.last_image, self.images[11])

    def test_indent_needs_a_section_above(self):
        with self.assertRaises(OrderingError):
            sections.indent(self.a_to_c)

    def test_outdent_moves_up_one_level(self):
        sections.outdent(self.a_to_c)
        self.assertEqual(self.tree()["A-C"], "Vol. 4")

        sections.outdent(Section.objects.get(pk=self.a_to_c.pk))
        self.assertIsNone(self.tree()["A-C"])

    def test_outdent_at_the_top_is_refused(self):
        with self.assertRaises(OrderingError):
            sections.outdent(self.volume_3)

    def test_delete_keeps_the_smaller_sections_by_default(self):
        sections.delete_section(self.index)

        self.assertEqual(
            self.tree(),
            {"Vol. 3": None, "Vol. 4": None, "A-C": "Vol. 4", "D-L": "Vol. 4"},
        )
        self.assertEqual(len(self.images), self.service.images.count())

    def test_delete_with_everything_inside(self):
        sections.delete_section(self.volume_4, keep_children=False)

        self.assertEqual(self.tree(), {"Vol. 3": None})

    def test_edges_cannot_leave_a_smaller_section_outside(self):
        self.index.last_image = self.images[9]
        with self.assertRaises(ValidationError):
            self.index.full_clean()

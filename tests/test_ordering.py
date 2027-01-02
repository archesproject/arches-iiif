from unittest import mock

from django.test import TestCase

from arches_iiif import ordering
from arches_iiif.models import Section, Service, ServiceImage

from tests.test_models import add_images, check_deferred_constraints, make_service


def positions(service):
    return [
        (image.file_name, image.position)
        for image in ServiceImage.objects.filter(service=service).order_by("position")
    ]


class OrderingTests(TestCase):
    def setUp(self):
        self.service = make_service()
        self.images = add_images(self.service, 4)
        for index, image in enumerate(self.images):
            image.file_name = "abcd"[index]
            image.save()

    def assertOrder(self, expected):
        check_deferred_constraints()
        self.assertEqual(
            positions(self.service),
            [(name, position) for position, name in enumerate(expected, start=1)],
        )

    def new_image(self, name):
        return ServiceImage(
            service=self.service,
            file_name=name,
            image_service_url=f"http://localhost:8182/iiif/3/{name}",
            width=10,
            height=10,
        )

    def test_insert_at_the_end_by_default(self):
        ordering.insert_image(self.new_image("e"))
        self.assertOrder("abcde")

    def test_insert_in_the_middle_shifts_later_images(self):
        ordering.insert_image(self.new_image("e"), position=2)
        self.assertOrder("aebcd")

    def test_insert_past_the_end_goes_last(self):
        ordering.insert_image(self.new_image("e"), position=99)
        self.assertOrder("abcde")

    def test_move_earlier_and_later(self):
        ordering.move_image(self.images[3], 1)
        self.assertOrder("dabc")
        ordering.move_image(ServiceImage.objects.get(file_name="d"), 3)
        self.assertOrder("abdc")

    def test_move_out_of_range_is_refused(self):
        with self.assertRaises(ordering.OrderingError):
            ordering.move_image(self.images[0], 5)

    def test_reorder_sets_the_whole_order(self):
        ordering.reorder_images(
            self.service, [image.pk for image in reversed(self.images)]
        )
        self.assertOrder("dcba")

    def test_reorder_must_list_every_image_once(self):
        ids = [image.pk for image in self.images]
        for bad in (ids[:3], ids + ids[:1], ids[:3] + ids[:1]):
            with self.subTest(bad=bad), self.assertRaises(ordering.OrderingError):
                ordering.reorder_images(self.service, bad)

    def test_delete_closes_the_gap(self):
        ordering.delete_image(self.images[1])
        self.assertOrder("acd")

    def test_an_image_on_a_section_edge_is_not_deleted(self):
        Section.objects.create(
            service=self.service,
            first_image=self.images[1],
            last_image=self.images[2],
        )
        with self.assertRaises(ordering.OrderingError):
            ordering.delete_image(self.images[1])
        self.assertOrder("abcd")

    def test_positions_start_at_one(self):
        with self.assertRaises(ordering.OrderingError):
            ordering.insert_image(self.new_image("e"), position=0)

    def test_an_annotated_image_is_not_deleted(self):
        with mock.patch.object(ordering, "annotated_images") as annotated:
            annotated.return_value.exists.return_value = True
            with self.assertRaises(ordering.OrderingError):
                ordering.delete_image(self.images[0])
        self.assertOrder("abcd")

    def test_a_service_with_annotated_images_is_not_deleted(self):
        with mock.patch.object(ordering, "annotated_images") as annotated:
            annotated.return_value.exists.return_value = True
            with self.assertRaises(ordering.OrderingError):
                ordering.delete_service(self.service)
        self.assertTrue(Service.objects.filter(pk=self.service.pk).exists())

    def test_counts_no_resources_without_annotations(self):
        self.assertEqual(
            ordering.annotated_resource_count(self.service.images.all()), 0
        )

    def test_counts_the_resources_of_several_services_at_once(self):
        other = make_service("Other")
        other_image = add_images(other, 1)[0]
        first, second = self.images[0], self.images[1]
        canvases = ServiceImage.objects.filter(
            pk__in=[first.pk, second.pk, other_image.pk]
        ).values("image_service_url")
        annotations = mock.MagicMock()
        annotations.objects.filter.return_value.values_list.return_value.distinct.return_value = [
            (first.image_service_url, "resource-1"),
            (second.image_service_url, "resource-1"),
            (second.image_service_url, "resource-2"),
            (other_image.image_service_url, "resource-3"),
        ]
        with (
            mock.patch.object(ordering, "annotated_canvases", return_value=canvases),
            mock.patch.object(ordering, "VwAnnotation", annotations),
        ):
            counts = ordering.annotated_resource_counts([self.service.pk, other.pk])

        self.assertEqual(counts, {self.service.pk: 2, other.pk: 1})
        asked = annotations.objects.filter.call_args.kwargs["canvas__in"]
        self.assertEqual(
            sorted(asked),
            sorted(
                [
                    first.image_service_url,
                    second.image_service_url,
                    other_image.image_service_url,
                ]
            ),
        )

    def test_delete_service(self):
        ordering.delete_service(self.service)
        self.assertFalse(Service.objects.filter(pk=self.service.pk).exists())

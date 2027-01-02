from django.contrib.auth.models import AnonymousUser
from django.test import TestCase
from django.urls import reverse

from arches_iiif import ordering, publishing
from arches_iiif.models import FieldDefinition, FieldValue, Section, Service

from tests.test_api import APITestCase
from tests.test_models import add_images, make_service
from tests.test_publishing import publish


def has_changes(service):
    return Service.objects.get(pk=service.pk).has_unpublished_changes


class UnpublishedChangesTests(TestCase):
    def setUp(self):
        self.service = make_service()
        self.images = add_images(self.service, 4)
        publish(self.service)

    def test_publishing_clears_the_mark(self):
        self.assertFalse(has_changes(self.service))

    def test_editing_the_service_sets_it(self):
        self.service.label = {"en": ["Renamed"]}
        self.service.save()
        self.assertTrue(has_changes(self.service))

    def test_saving_only_bookkeeping_leaves_it(self):
        self.service.source_checked_at = None
        self.service.save(update_fields=["source_checked_at"])
        self.assertFalse(has_changes(self.service))

    def test_editing_or_removing_an_image_sets_it(self):
        self.images[0].label = {"en": ["First"]}
        self.images[0].save()
        self.assertTrue(has_changes(self.service))

        publish(self.service)
        ordering.delete_image(self.images[3])
        self.assertTrue(has_changes(self.service))

    def test_a_new_order_sets_it(self):
        ordering.reorder_images(
            self.service, [image.pk for image in reversed(self.images)]
        )
        self.assertTrue(has_changes(self.service))

    def test_a_section_change_sets_it(self):
        section = Section.objects.create(
            service=self.service,
            first_image=self.images[0],
            last_image=self.images[1],
        )
        self.assertTrue(has_changes(self.service))

        publish(self.service)
        section.delete()
        self.assertTrue(has_changes(self.service))

    def test_a_field_or_its_value_sets_it(self):
        field = FieldDefinition.objects.create(
            service=self.service, level="service", label={"en": ["Volume"]}, position=1
        )
        self.assertTrue(has_changes(self.service))

        publish(self.service)
        FieldValue.objects.create(definition=field, value={"en": ["4"]})
        self.assertTrue(has_changes(self.service))

    def test_restoring_an_old_version_sets_it(self):
        self.images[0].label = {"en": ["First"]}
        self.images[0].save()
        publish(self.service)

        publishing.restore(self.service, 1, AnonymousUser())

        self.assertTrue(has_changes(self.service))


class ReorderSectionTests(TestCase):
    def setUp(self):
        self.service = make_service()
        self.images = add_images(self.service, 5)
        self.order = [image.pk for image in self.images]

    def test_an_order_that_puts_a_sections_end_before_its_start_is_refused(self):
        Section.objects.create(
            service=self.service, first_image=self.images[1], last_image=self.images[2]
        )
        with self.assertRaisesMessage(ordering.OrderingError, "last image before"):
            ordering.reorder_images(self.service, list(reversed(self.order)))

    def test_an_order_that_takes_an_inner_section_outside_is_refused(self):
        parent = Section.objects.create(
            service=self.service, first_image=self.images[0], last_image=self.images[3]
        )
        Section.objects.create(
            service=self.service,
            parent=parent,
            first_image=self.images[1],
            last_image=self.images[2],
        )
        # The inner section's last image moves past the parent's last image.
        with self.assertRaisesMessage(ordering.OrderingError, "outside its parent"):
            ordering.move_image(self.images[2], 5)

    def test_an_order_that_only_changes_membership_is_saved(self):
        Section.objects.create(
            service=self.service, first_image=self.images[0], last_image=self.images[2]
        )
        order = [self.order[index] for index in (0, 3, 1, 2, 4)]
        ordering.reorder_images(self.service, order)
        section = Section.objects.get()
        self.assertEqual(
            (section.first_image.position, section.last_image.position), (1, 4)
        )


class ChangesAPITests(APITestCase):
    def test_comparing_the_manifests_corrects_the_mark(self):
        service = make_service()
        images = add_images(service, 1)
        publish(service)
        images[0].label = {"en": ["Renamed"]}
        images[0].save()
        images[0].label = {}
        images[0].save()
        self.assertTrue(has_changes(service))

        response = self.client.get(reverse("api_service_changes", args=[service.pk]))

        self.assertEqual(response.json()["changes"], [])
        self.assertFalse(has_changes(service))

    def test_the_service_shows_the_mark(self):
        service = make_service()
        add_images(service, 1)
        publish(service)
        Service.objects.filter(pk=service.pk).update(has_unpublished_changes=True)

        response = self.client.get(reverse("api_service", args=[service.pk]))

        self.assertTrue(response.json()["has_unpublished_changes"])

    def test_the_library_filters_by_status(self):
        draft = make_service("Draft")
        current = make_service("Up to date")
        add_images(current, 1)
        publish(current)
        waiting = make_service("Edits waiting")
        add_images(waiting, 1)
        publish(waiting)
        Service.objects.filter(pk=waiting.pk).update(has_unpublished_changes=True)
        linked = make_service("Partner's")
        linked.source_url = "https://museum.example/manifest"
        linked.is_linked = True
        linked.save()

        def ids(status):
            body = self.client.get(reverse("api_services"), {"status": status}).json()
            return [service["id"] for service in body["results"]]

        self.assertEqual(ids("draft"), [str(draft.pk)])
        self.assertEqual(ids("current"), [str(current.pk)])
        self.assertEqual(ids("waiting"), [str(waiting.pk)])
        self.assertEqual(ids("linked"), [str(linked.pk)])
        self.assertEqual(len(ids("")), 4)
        self.assertEqual(len(ids("unknown")), 4)

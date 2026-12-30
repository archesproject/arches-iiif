from django.contrib.auth.models import User
from django.test import TransactionTestCase
from django.urls import reverse
from rest_framework.test import APIClient

from arches_iiif.models import FieldDefinition, FieldValue, Section

from tests.test_api import APITestCase
from tests.test_models import add_images, make_service
from tests.test_sections import SectionTreeTestCase


class SectionAPITests(SectionTreeTestCase, APITestCase):
    def setUp(self):
        SectionTreeTestCase.setUp(self)
        APITestCase.setUp(self)

    def sections_url(self):
        return reverse("api_service_sections", args=[self.service.pk])

    def section_url(self, section, action=None):
        name = f"api_service_section_{action}" if action else "api_service_section"
        return reverse(name, args=[self.service.pk, section.pk])

    def test_list_in_tree_order_with_positions(self):
        body = self.client.get(self.sections_url()).json()

        self.assertEqual(
            [
                (s["label"]["en"][0], s["first_position"], s["last_position"])
                for s in body
            ],
            [
                ("Vol. 3", 1, 4),
                ("Vol. 4", 5, 12),
                ("Index", 9, 12),
                ("A-C", 9, 10),
                ("D-L", 11, 12),
            ],
        )

    def test_create_a_smaller_section(self):
        response = self.client.post(
            self.sections_url(),
            {
                "label": {"en": ["Front matter"]},
                "parent": str(self.volume_4.pk),
                "first_image": str(self.images[4].pk),
                "last_image": str(self.images[5].pk),
            },
            format="json",
        )

        self.assertEqual(response.status_code, 201, response.content)
        self.assertEqual(response.json()["first_position"], 5)
        self.assertEqual(self.tree()["Front matter"], "Vol. 4")

    def test_a_section_outside_its_parent_is_refused(self):
        response = self.client.post(
            self.sections_url(),
            {
                "label": {"en": ["Too wide"]},
                "parent": str(self.index.pk),
                "first_image": str(self.images[0].pk),
                "last_image": str(self.images[9].pk),
            },
            format="json",
        )
        self.assertEqual(response.status_code, 400)

    def test_move_an_edge(self):
        response = self.client.patch(
            self.section_url(self.volume_3),
            {"last_image": str(self.images[2].pk)},
            format="json",
        )

        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()["last_position"], 3)

    def test_indent_reports_whether_the_parent_grew(self):
        response = self.client.post(self.section_url(self.volume_4, "indent"))

        self.assertEqual(response.status_code, 200, response.content)
        self.assertTrue(response.json()["parent_grew"])
        self.assertEqual(response.json()["section"]["parent"], str(self.volume_3.pk))

    def test_indent_and_outdent_conflicts(self):
        response = self.client.post(self.section_url(self.volume_3, "indent"))
        self.assertEqual(response.status_code, 409)
        response = self.client.post(self.section_url(self.volume_3, "outdent"))
        self.assertEqual(response.status_code, 409)

    def test_outdent(self):
        response = self.client.post(self.section_url(self.index, "outdent"))

        self.assertEqual(response.status_code, 200, response.content)
        self.assertIsNone(response.json()["parent"])

    def test_delete_keeps_or_removes_the_smaller_sections(self):
        response = self.client.delete(self.section_url(self.index))
        self.assertEqual(response.status_code, 204)
        self.assertEqual(self.tree()["A-C"], "Vol. 4")

        response = self.client.delete(
            self.section_url(self.volume_4) + "?children=delete"
        )
        self.assertEqual(response.status_code, 204)
        self.assertEqual(self.tree(), {"Vol. 3": None})

    def test_delete_with_an_unknown_children_option_is_refused(self):
        response = self.client.delete(
            self.section_url(self.index) + "?children=sometimes"
        )
        self.assertEqual(response.status_code, 400)
        self.assertTrue(Section.objects.filter(pk=self.index.pk).exists())

    def test_replace_the_tree(self):
        response = self.client.put(
            self.sections_url(),
            {
                "sections": [
                    {
                        "key": "part-1",
                        "parent": None,
                        "label": {"en": ["Part 1"]},
                        "first_image": str(self.images[0].pk),
                        "last_image": str(self.images[5].pk),
                    },
                    {
                        "key": "letters",
                        "parent": "part-1",
                        "label": {"en": ["Letters"]},
                        "first_image": str(self.images[0].pk),
                        "last_image": str(self.images[2].pk),
                    },
                ]
            },
            format="json",
        )

        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(
            [
                (s["label"]["en"][0], s["first_position"], s["last_position"])
                for s in response.json()
            ],
            [("Part 1", 1, 6), ("Letters", 1, 3)],
        )
        self.assertEqual(self.tree(), {"Part 1": None, "Letters": "Part 1"})

    def test_replace_keeps_extra_properties_to_show_them(self):
        extra = {"seeAlso": [{"id": "https://example.org/a", "type": "Dataset"}]}
        self.client.put(
            self.sections_url(),
            {
                "sections": [
                    {
                        "key": "part-1",
                        "parent": None,
                        "label": {"en": ["Part 1"]},
                        "first_image": str(self.images[0].pk),
                        "last_image": str(self.images[1].pk),
                        "extra_properties": extra,
                    }
                ]
            },
            format="json",
        )

        response = self.client.get(self.sections_url())

        self.assertEqual(response.json()[0]["extra_properties"], extra)

    def test_replace_names_the_section_at_fault(self):
        response = self.client.put(
            self.sections_url(),
            {
                "sections": [
                    {
                        "key": "a",
                        "first_image": str(self.images[0].pk),
                        "last_image": str(self.images[1].pk),
                    },
                    {
                        "key": "b",
                        "parent": "a",
                        "first_image": str(self.images[0].pk),
                        "last_image": str(self.images[5].pk),
                    },
                ]
            },
            format="json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn("sections[1]", response.json())
        self.assertEqual(len(self.tree()), 5)

    def test_replace_reports_a_problem_with_the_whole_tree(self):
        section = {
            "key": "a",
            "id": str(self.index.pk),
            "first_image": str(self.images[0].pk),
            "last_image": str(self.images[1].pk),
        }
        response = self.client.put(
            self.sections_url(),
            {"sections": [section, {**section, "key": "b"}]},
            format="json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn("sections", response.json())

    def test_replace_needs_a_well_formed_tree(self):
        response = self.client.put(
            self.sections_url(), {"sections": [{"key": "a"}]}, format="json"
        )
        self.assertEqual(response.status_code, 400)


class FieldAPITests(APITestCase):
    def setUp(self):
        super().setUp()
        self.service = make_service()
        self.images = add_images(self.service, 3)

    def fields_url(self):
        return reverse("api_service_fields", args=[self.service.pk])

    def values_url(self):
        return reverse("api_service_field_values", args=[self.service.pk])

    def add_field(self, level, label):
        response = self.client.post(
            self.fields_url(), {"level": level, "label": {"en": [label]}}, format="json"
        )
        self.assertEqual(response.status_code, 201, response.content)
        return response.json()

    def put_value(self, definition, value, **target):
        return self.client.put(
            self.values_url(),
            {"definition": definition["id"], "value": value, **target},
            format="json",
        )

    def test_fields_are_numbered_per_level(self):
        volume = self.add_field("image", "Volume")
        folio = self.add_field("image", "Folio")
        repository = self.add_field("service", "Repository")

        self.assertEqual(
            [volume["position"], folio["position"], repository["position"]],
            [1, 2, 1],
        )

    def test_set_change_and_clear_an_image_value(self):
        volume = self.add_field("image", "Volume")
        image = str(self.images[0].pk)

        response = self.put_value(volume, {"en": ["Vol. 1"]}, image=image)
        self.assertEqual(response.status_code, 201, response.content)
        response = self.put_value(volume, {"en": ["Vol. 2"]}, image=image)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(FieldValue.objects.get().value, {"en": ["Vol. 2"]})

        response = self.put_value(volume, {}, image=image)
        self.assertEqual(response.status_code, 204)
        self.assertFalse(FieldValue.objects.exists())

    def test_filled_count_counts_images_with_a_value(self):
        volume = self.add_field("image", "Volume")
        for image in self.images[:2]:
            self.put_value(volume, {"en": ["Vol. 1"]}, image=str(image.pk))

        fields = self.client.get(self.fields_url()).json()

        self.assertEqual(fields[0]["filled_count"], 2)

    def test_list_values_for_one_image(self):
        volume = self.add_field("image", "Volume")
        folio = self.add_field("image", "Folio")
        image = str(self.images[0].pk)
        self.put_value(volume, {"en": ["Vol. 1"]}, image=image)
        self.put_value(folio, {"none": ["f. 1"]}, image=image)
        self.put_value(volume, {"en": ["Vol. 1"]}, image=str(self.images[1].pk))

        body = self.client.get(self.values_url(), {"image": image}).json()

        self.assertEqual(
            [value["value"] for value in body["results"]],
            [{"en": ["Vol. 1"]}, {"none": ["f. 1"]}],
        )

    def test_a_value_must_match_its_fields_level(self):
        repository = self.add_field("service", "Repository")
        response = self.put_value(
            repository, {"en": ["Archives"]}, image=str(self.images[0].pk)
        )
        self.assertEqual(response.status_code, 400)

    def test_a_field_from_another_service_is_refused(self):
        other = make_service("Other")
        foreign = FieldDefinition.objects.create(
            service=other, level="service", label={"en": ["X"]}, position=1
        )
        response = self.put_value({"id": str(foreign.pk)}, {"en": ["Y"]})
        self.assertEqual(response.status_code, 400)
        self.assertIn("definition", response.json())

    def test_rename_but_not_change_level(self):
        volume = self.add_field("image", "Volume")
        url = reverse("api_service_field", args=[self.service.pk, volume["id"]])

        response = self.client.patch(url, {"label": {"en": ["Vol."]}}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["label"], {"en": ["Vol."]})

        response = self.client.patch(url, {"level": "section"}, format="json")
        self.assertEqual(response.status_code, 400)


class OutsideATransactionTests(TransactionTestCase):
    """Requests in production don't run inside a transaction, but TestCase
    wraps every test in one, which hides code that needs a transaction
    (select_for_update). These run the row-locking endpoints without one."""

    def setUp(self):
        self.client = APIClient()
        self.client.force_authenticate(
            User.objects.create_superuser("iiif-tx-admin", password="x")
        )
        self.service = make_service()
        self.images = add_images(self.service, 2)

    def test_locking_endpoints_work_without_a_surrounding_transaction(self):
        service_id = self.service.pk
        responses = [
            self.client.post(
                reverse("api_service_fields", args=[service_id]),
                {"level": "image", "label": {"en": ["Volume"]}},
                format="json",
            ),
            self.client.post(
                reverse("api_service_images", args=[service_id]),
                {"image_service_url": "http://iiif/3/new", "width": 1, "height": 1},
                format="json",
            ),
            self.client.patch(
                reverse("api_service_image", args=[service_id, self.images[0].pk]),
                {"position": 2},
                format="json",
            ),
            self.client.post(
                reverse("api_service_images_reorder", args=[service_id]),
                {
                    "image_ids": [
                        str(pk)
                        for pk in self.service.images.values_list("pk", flat=True)
                    ]
                },
                format="json",
            ),
        ]
        section = Section.objects.create(
            service=self.service,
            first_image=self.images[0],
            last_image=self.images[1],
        )
        responses += [
            self.client.post(
                reverse("api_service_section_outdent", args=[service_id, section.pk])
            ),
            self.client.delete(
                reverse("api_service_section", args=[service_id, section.pk])
            ),
            self.client.delete(reverse("api_service", args=[service_id])),
        ]

        self.assertEqual(
            [response.status_code for response in responses],
            [201, 201, 200, 204, 409, 204, 204],
        )

from django.test import SimpleTestCase
from django.urls import reverse

from arches_iiif.manifests import build_v2, build_v3
from arches_iiif.models import Section
from arches_iiif.summary_html import clean_summary, clean_summary_text

from tests.test_api import APITestCase
from tests.test_manifests import validate_v2, validate_v3
from tests.test_models import add_images, make_service

BASE_URL = "http://testserver/iiif/services/s1"
FORMATTED = 'Letters <b>and</b> <i>bills</i>, see <a href="https://museum.example">the museum</a>'
CLEANED = (
    '<p>Letters <b>and</b> <i>bills</i>, see <a href="https://museum.example">'
    "the museum</a></p>"
)


class CleanSummaryTextTests(SimpleTestCase):
    def test_plain_text_is_left_alone(self):
        for text in ["Plain & simple", "Less < more", "", "1 > 0"]:
            with self.subTest(text=text):
                self.assertEqual(clean_summary_text(text), text)

    def test_html_that_doesnt_start_and_end_with_a_tag_is_wrapped(self):
        self.assertEqual(clean_summary_text(FORMATTED), CLEANED)

    def test_html_that_starts_and_ends_with_a_tag_is_kept(self):
        text = "<p>One</p><p>Two<br>lines</p>"
        self.assertEqual(clean_summary_text(text), text)

    def test_other_tags_go_but_keep_their_text(self):
        self.assertEqual(
            clean_summary_text('<p class="x">A <span style="c">b</span> c</p>'),
            "<p>A b c</p>",
        )

    def test_strong_and_em_become_b_and_i(self):
        self.assertEqual(
            clean_summary_text("<strong>A</strong> <em>b</em>"),
            "<b>A</b> <i>b</i>",
        )

    def test_scripts_and_styles_go_with_their_content(self):
        self.assertEqual(
            clean_summary_text(
                "<script>alert(1)</script>Hi<style>p {}</style> <b>there</b>"
            ),
            "<p>Hi <b>there</b></p>",
        )

    def test_tags_inside_a_dropped_element_go_too(self):
        self.assertEqual(
            clean_summary_text(
                "<template><b>hidden</b><br></template>shown <i>here</i>"
            ),
            "<p>shown <i>here</i></p>",
        )

    def test_unsafe_links_lose_their_tag_and_attributes(self):
        self.assertEqual(
            clean_summary_text(
                '<a href="javascript:alert(1)">x</a> <a>y</a> '
                '<a href="mailto:a@museum.example" onclick="z">mail</a>'
            ),
            '<p>x y <a href="mailto:a@museum.example">mail</a></p>',
        )

    def test_a_broken_address_is_not_a_link(self):
        self.assertEqual(
            clean_summary_text('<a href="http://[broken">x</a> <b>y</b>'),
            "<p>x <b>y</b></p>",
        )

    def test_addresses_and_text_are_escaped(self):
        self.assertEqual(
            clean_summary_text('<a href="https://e.org/?a=1&b=2">A &amp; B</a>'),
            '<a href="https://e.org/?a=1&amp;b=2">A &amp; B</a>',
        )

    def test_html_with_no_tags_left_is_plain_text_again(self):
        self.assertEqual(
            clean_summary_text("<span>Fish &amp; chips</span><!-- note -->"),
            "Fish & chips",
        )

    def test_tags_are_nested_and_closed(self):
        self.assertEqual(
            clean_summary_text("<b>open <i>both</b> rest </i></a><p>end"),
            "<b>open <i>both</i></b> rest <p>end</p>",
        )
        self.assertEqual(
            clean_summary_text('<a href="https://e.org"><b>x</a>y'),
            '<p><a href="https://e.org"><b>x</b></a>y</p>',
        )
        self.assertEqual(
            clean_summary_text("<a>x<b>y</a>z</b>"),
            "<p>x<b>y</b>z</p>",
        )

    def test_self_closed_breaks_are_kept(self):
        self.assertEqual(
            clean_summary_text("<p>A<br/>B<img src='x'/></p>"),
            "<p>A<br>B</p>",
        )


class CleanSummaryTests(SimpleTestCase):
    def test_every_string_in_every_language_is_cleaned(self):
        self.assertEqual(
            clean_summary({"en": [FORMATTED, "Plain"], "fr": ["<em>Lettres</em>"]}),
            {"en": [CLEANED, "Plain"], "fr": ["<i>Lettres</i>"]},
        )

    def test_what_isnt_a_language_map_is_left_for_the_check(self):
        for value in ["text", None, {"en": "text"}, {"en": [1]}]:
            with self.subTest(value=value):
                self.assertEqual(clean_summary(value), value)


class SummaryManifestTests(APITestCase):
    def test_both_versions_carry_the_same_html(self):
        service = make_service()
        add_images(service, 1)
        service.summary = {"en": [CLEANED]}
        service.save()

        manifest_v3 = build_v3(service, BASE_URL)
        manifest_v2 = build_v2(service, BASE_URL)

        self.assertEqual(manifest_v3["summary"], {"en": [CLEANED]})
        self.assertEqual(manifest_v2["description"], CLEANED)
        validate_v3(manifest_v3)
        validate_v2(manifest_v2)


class SummaryAPITests(APITestCase):
    def setUp(self):
        super().setUp()
        self.service = make_service()
        self.images = add_images(self.service, 2)

    def test_a_service_summary_is_cleaned_when_saved(self):
        response = self.client.patch(
            reverse("api_service", args=[self.service.pk]),
            {"summary": {"en": [FORMATTED + "<script>x</script>"]}},
            format="json",
        )

        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()["summary"], {"en": [CLEANED]})
        self.service.refresh_from_db()
        self.assertEqual(self.service.summary, {"en": [CLEANED]})

    def test_an_image_summary_is_cleaned_when_saved(self):
        response = self.client.patch(
            reverse("api_service_image", args=[self.service.pk, self.images[0].pk]),
            {"summary": {"en": ["<strong>Recto</strong>"]}},
            format="json",
        )

        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()["summary"], {"en": ["<b>Recto</b>"]})

    def test_a_section_summary_is_cleaned_when_saved(self):
        section = Section.objects.create(
            service=self.service,
            label={"en": ["Part 1"]},
            first_image=self.images[0],
            last_image=self.images[1],
        )

        response = self.client.patch(
            reverse("api_service_section", args=[self.service.pk, section.pk]),
            {"summary": {"en": ["<em>Letters</em>"]}},
            format="json",
        )

        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()["summary"], {"en": ["<i>Letters</i>"]})

    def test_a_section_tree_summary_is_cleaned_when_saved(self):
        response = self.client.put(
            reverse("api_service_sections", args=[self.service.pk]),
            {
                "sections": [
                    {
                        "key": "part-1",
                        "label": {"en": ["Part 1"]},
                        "summary": {"en": ["<em>Letters</em>"]},
                        "first_image": str(self.images[0].pk),
                        "last_image": str(self.images[1].pk),
                    }
                ]
            },
            format="json",
        )

        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(
            Section.objects.get(service=self.service).summary,
            {"en": ["<i>Letters</i>"]},
        )

    def test_a_summary_that_isnt_a_language_map_is_still_refused(self):
        response = self.client.patch(
            reverse("api_service", args=[self.service.pk]),
            {"summary": {"en": "<b>x</b>"}},
            format="json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn("summary", response.json())

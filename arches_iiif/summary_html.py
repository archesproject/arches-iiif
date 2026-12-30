"""Summaries with bold, italic and links, as IIIF allows them.

IIIF lets a summary be HTML when it starts with "<" and ends with ">"; any
other value is plain text. arches-iiif keeps a small part of the HTML IIIF
allows: b, i, a (with an http, https or mailto href), br and p. Saving a
summary cleans it here: other tags go but keep their text, strong and em
become b and i, and script-like elements go with their content. HTML that
doesn't start and end with a tag is wrapped in a p, so viewers read it as
HTML.
"""

import html
import re
from html.parser import HTMLParser
from urllib.parse import urlsplit

KEPT_TAGS = {"b", "i", "a", "br", "p"}
RENAMED_TAGS = {"strong": "b", "em": "i"}
VOID_TAGS = {"br"}
# Elements whose content is not text a reader should see.
DROPPED_WITH_CONTENT = {
    "script",
    "style",
    "iframe",
    "object",
    "template",
    "noscript",
    "textarea",
    "title",
}
LINK_SCHEMES = {"http", "https", "mailto"}
MARKUP = re.compile(r"<\s*/?\s*[a-zA-Z!]")
TAG = re.compile(r"<[^>]*>")


def has_markup(text):
    return bool(MARKUP.search(text))


def safe_href(value):
    try:
        scheme = urlsplit((value or "").strip()).scheme.lower()
    except ValueError:
        return None
    return value.strip() if scheme in LINK_SCHEMES else None


class SummaryCleaner(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts = []
        # The kept tags open now, innermost last; None for an <a> that was
        # dropped, so its end tag is dropped too.
        self.open_tags = []
        self.dropped_depth = 0

    def handle_starttag(self, tag, attrs):
        if tag in DROPPED_WITH_CONTENT:
            self.dropped_depth += 1
            return
        if self.dropped_depth:
            return
        tag = RENAMED_TAGS.get(tag, tag)
        if tag not in KEPT_TAGS:
            return
        if tag in VOID_TAGS:
            self.parts.append(f"<{tag}>")
            return
        if tag == "a":
            href = safe_href(dict(attrs).get("href"))
            if href is None:
                self.open_tags.append(None)
                return
            self.parts.append(f'<a href="{html.escape(href, quote=True)}">')
        else:
            self.parts.append(f"<{tag}>")
        self.open_tags.append(tag)

    def handle_startendtag(self, tag, attrs):
        tag = RENAMED_TAGS.get(tag, tag)
        if not self.dropped_depth and tag in VOID_TAGS:
            self.parts.append(f"<{tag}>")

    def handle_endtag(self, tag):
        if tag in DROPPED_WITH_CONTENT:
            self.dropped_depth = max(self.dropped_depth - 1, 0)
            return
        if self.dropped_depth:
            return
        tag = RENAMED_TAGS.get(tag, tag)
        if tag not in KEPT_TAGS or tag in VOID_TAGS:
            return
        # A dropped <a> is open as None, and its end tag closes it.
        closes = (None, "a") if tag == "a" else (tag,)
        if not any(current in closes for current in self.open_tags):
            return
        # Close what is open inside it first, so the HTML stays nested.
        while self.open_tags:
            current = self.open_tags.pop()
            if current is not None:
                self.parts.append(f"</{current}>")
            if current in closes:
                break

    def handle_data(self, data):
        if not self.dropped_depth:
            self.parts.append(html.escape(data, quote=False))

    def cleaned(self):
        self.close()
        closing = [f"</{tag}>" for tag in reversed(self.open_tags) if tag]
        return "".join(self.parts + closing)


def clean_summary_text(text):
    """One summary string, cleaned. Plain text is returned as it is."""
    if not has_markup(text):
        return text
    cleaner = SummaryCleaner()
    cleaner.feed(text)
    cleaned = cleaner.cleaned().strip()
    if not TAG.search(cleaned):
        # Nothing kept is a tag, so it is plain text again.
        return html.unescape(cleaned)
    if not (cleaned.startswith("<") and cleaned.endswith(">")):
        cleaned = f"<p>{cleaned}</p>"
    return cleaned


def clean_summary(value):
    """A summary language map with each string cleaned. Anything that isn't
    a language map is left for the language map check to refuse."""
    if not isinstance(value, dict):
        return value
    return {
        language: (
            [
                clean_summary_text(text) if isinstance(text, str) else text
                for text in strings
            ]
            if isinstance(strings, list)
            else strings
        )
        for language, strings in value.items()
    }

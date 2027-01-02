"""The library's list of services: its search, filters and orders.

The "Used by" list on the image servers page shares the orders and the
title search.
"""

import uuid

from django.db.models import Case, Exists, OuterRef, Q, TextField, Value, When
from django.db.models.expressions import RawSQL
from django.db.models.fields.json import KT
from django.db.models.functions import Coalesce, Lower, NullIf
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from django.utils.translation import get_language, gettext_lazy as _
from rest_framework.exceptions import ValidationError

from arches_iiif.models import Service, ServiceImage

# The order a list starts in, and the one a service's previous and next
# follow.
DEFAULT_ORDER = "edited"

# Shorter searches match titles and summaries only: "a" is in most of the
# status and source words.
MIN_WORD_SEARCH = 3

SERVICE_TABLE = Service._meta.db_table

# The states the library's status line shows, one each. published_version
# is annotated by services_with_summary().
STATUSES = {
    "draft": Q(is_linked=False, published_version__isnull=True),
    "waiting": Q(
        is_linked=False, published_version__isnull=False, has_unpublished_changes=True
    ),
    "current": Q(
        is_linked=False,
        published_version__isnull=False,
        has_unpublished_changes=False,
    ),
    "linked": Q(is_linked=True),
}

# Where a service came from, as its card says.
SOURCES = {
    "hosted": Q(source_url=""),
    "linked": Q(is_linked=True),
    "copy": ~Q(source_url="") & Q(is_linked=False),
}

# The Source filter: made here, or from partners (linked or copied).
SOURCE_FILTERS = {
    "hosted": SOURCES["hosted"],
    "remote": ~Q(source_url=""),
}

# The words the library shows for each status and source, as its filters,
# cards and list say them. A search within one of them finds those services.
STATUS_WORDS = {
    "draft": (_("Draft"), _("not published yet")),
    "waiting": (_("Published, edits waiting"),),
    "current": (_("Published, up to date"),),
    "linked": (_("Follows a partner"), _("Follows the partner’s manifest")),
}
SOURCE_WORDS = {
    "hosted": (_("Hosted here"),),
    "linked": (_("Linked to a partner"), _("Remote (imported)")),
    "copy": (_("Partner copy"), _("Remote (imported)")),
}


def language_map_text(column):
    """Every text in a language map, without its language keys."""
    return RawSQL(
        f"""(SELECT string_agg(text, ' ')
            FROM jsonb_each("{SERVICE_TABLE}"."{column}") AS entry(language, texts),
                jsonb_array_elements_text(entry.texts) AS text)""",
        (),
        output_field=TextField(),
    )


def title_key():
    """A service's title as the library shows it, lower-cased for sorting.

    Like textIn() in the frontend: the page's language, then no language,
    then the first language filled in.
    """
    first_text = RawSQL(
        f"""(SELECT entry.texts ->> 0
            FROM jsonb_each("{SERVICE_TABLE}"."label") AS entry(language, texts)
            WHERE jsonb_array_length(entry.texts) > 0
            LIMIT 1)""",
        (),
        output_field=TextField(),
    )
    return Lower(
        Coalesce(
            NullIf(KT(f"label__{get_language()}__0"), Value("")),
            NullIf(KT("label__none__0"), Value("")),
            first_text,
            Value(""),
            output_field=TextField(),
        )
    )


def ordered(services, order):
    """Services in one of the lists' orders; the default for any other.

    Untitled services come after the titled ones either way round.
    """
    if order in ("title", "title-desc"):
        services = services.annotate(
            title_sort=title_key(),
            is_untitled=Case(When(title_sort="", then=1), default=0),
        )
    fields = {
        "edited": ("-updated_at",),
        "title": ("is_untitled", "title_sort"),
        "title-desc": ("is_untitled", "-title_sort"),
        "newest": ("-created_at",),
        "oldest": ("created_at",),
        "images": ("-image_count", "-updated_at"),
    }.get(order, ("-updated_at",))
    return services.order_by(*fields, "pk")


def _words_matching(text, words):
    found = text.casefold()
    return [
        key
        for key, labels in words.items()
        if any(found in str(label).casefold() for label in labels)
    ]


def searched(services, text):
    """Services whose title or summary has the text, or whose status or
    source is named by it. Needs services_with_summary()'s annotations.

    The texts are matched on the services alone: on the list's query, which
    joins every image and section for its counts, they would be read again
    for each of those rows.
    """
    by_text = Service.objects.annotate(
        label_text=language_map_text("label"),
        summary_text=language_map_text("summary"),
    ).filter(Q(label_text__icontains=text) | Q(summary_text__icontains=text))
    matches = Q(pk__in=by_text.values("pk"))
    if len(text) >= MIN_WORD_SEARCH:
        for status in _words_matching(text, STATUS_WORDS):
            matches |= STATUSES[status]
        for source in _words_matching(text, SOURCE_WORDS):
            matches |= SOURCES[source]
    return services.filter(matches)


def titled(services, text):
    """Services whose title has the text."""
    by_title = Service.objects.annotate(label_text=language_map_text("label")).filter(
        label_text__icontains=text
    )
    return services.filter(pk__in=by_title.values("pk"))


def using_server(services, server_id):
    """Services set to the server, or with images on it."""
    on_server = ServiceImage.objects.filter(
        service=OuterRef("pk"), image_server_id=server_id
    )
    return services.filter(Q(image_server_id=server_id) | Exists(on_server))


def server_param(params, name="server"):
    """A server id from the query, or None. A malformed one is refused."""
    value = params.get(name, "").strip()
    if not value:
        return None
    try:
        return uuid.UUID(value)
    except ValueError:
        raise ValidationError({name: [_("Not an image server id.")]})


def datetime_param(params, name):
    """A date and time from the query, or None. A malformed one is refused."""
    value = params.get(name, "").strip()
    if not value:
        return None
    parsed = parse_datetime(value)
    if parsed is None:
        raise ValidationError({name: [_("Not a date and time.")]})
    return timezone.make_aware(parsed) if timezone.is_naive(parsed) else parsed


def filtered(services, params):
    """The library's list as its search, filters and order ask."""
    search = params.get("search", "").strip()
    if search:
        services = searched(services, search)
    source = params.get("source", "")
    if source in SOURCE_FILTERS:
        services = services.filter(SOURCE_FILTERS[source])
    status = params.get("status", "")
    if status in STATUSES:
        services = services.filter(STATUSES[status])
    server = server_param(params)
    if server is not None:
        services = using_server(services, server)
    edited_since = datetime_param(params, "edited_since")
    if edited_since is not None:
        services = services.filter(updated_at__gte=edited_since)
    return ordered(services, params.get("order", DEFAULT_ORDER))

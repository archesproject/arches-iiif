"""The library's list of services: its search, filters and orders.

The "Used by" list on the image servers page shares the orders and the
title search.
"""

import uuid

from django.db.models import (
    BooleanField,
    Case,
    Count,
    Exists,
    IntegerField,
    OuterRef,
    Q,
    Subquery,
    TextField,
    Value,
    When,
)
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


def count_of(rows):
    """How many of a service's rows there are (rows filtered on
    service=OuterRef("pk")), as a subquery.

    A subquery rather than Count() over a join: the join groups every
    image and section of every service matched, before the page is taken,
    while Postgres works a subquery out only for the rows it returns, unless
    they are ordered or filtered by it.
    """
    counted = (
        rows.order_by().values("service").annotate(count=Count("pk")).values("count")
    )
    return Coalesce(Subquery(counted, output_field=IntegerField()), 0)


def texts_contain(columns, text):
    """Whether any text in these language-map columns contains the text,
    ignoring case: their texts, never their language keys.

    A JSON path test on each service's own row ("q" takes the text
    literally, "i" ignores case): tens of milliseconds for thousands of
    services, where taking the texts out of every map took seconds.
    """
    quoted = text.replace("\\", "\\\\").replace('"', '\\"')
    path = f'$.*[*] ? (@ like_regex "{quoted}" flag "iq")'
    tests = " OR ".join(
        f'"{SERVICE_TABLE}"."{column}" @? %s::jsonpath' for column in columns
    )
    return RawSQL(f"({tests})", (path,) * len(columns), output_field=BooleanField())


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

    """
    matches = Q(text_matches=True)
    if len(text) >= MIN_WORD_SEARCH:
        for status in _words_matching(text, STATUS_WORDS):
            matches |= STATUSES[status]
        for source in _words_matching(text, SOURCE_WORDS):
            matches |= SOURCES[source]
    return services.alias(
        text_matches=texts_contain(("label", "summary"), text)
    ).filter(matches)


def titled(services, text):
    """Services whose title has the text."""
    return services.alias(title_matches=texts_contain(("label",), text)).filter(
        title_matches=True
    )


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

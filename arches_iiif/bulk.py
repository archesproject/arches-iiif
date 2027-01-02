"""Publish or delete many services at once, from the library's selection.

A selection is either services by id, or every service the library's
filters match (less any unticked). summary() says, for each action, which
of them it would act on and why it would skip the rest; the library shows
that on its buttons and in its confirm dialog. run() then acts on a batch
of ids. The page sends the batches one after another, so it can show
progress and stop between them.
"""

from django.utils.translation import gettext_lazy as _

from arches_iiif import checks, library, ordering, publishing
from arches_iiif.models import Service

ACTIONS = ("publish", "delete")

# The most services one request acts on.
BATCH_SIZE = 25

SKIPPED_REASONS = {
    "linked": _("It follows a partner's manifest, so it can't be published here."),
    "gone": _("It was already deleted."),
}


def selected(services, selection):
    """The services a selection names. services: services_with_summary(),
    which the library's status filters need."""
    if "ids" in selection:
        return services.filter(pk__in=selection["ids"])
    matching = library.filtered(services, selection["filters"])
    return matching.exclude(pk__in=selection.get("exclude", []))


def _publish_skip(row):
    """Why publishing would skip a service, or None to publish it."""
    if row["is_linked"]:
        return "linked"
    if row["published_version"] is not None and not row["has_unpublished_changes"]:
        return "up_to_date"
    if row["image_count"] == 0:
        return "no_images"
    if not checks.has_words(row["label"]):
        return "no_title"
    return None


def summary(services):
    """What each action would do to the services.

    {"count", "publish": {"ids", "skipped": {reason: count}},
    "delete": {"ids", "drafts", "published", "linked",
    "skipped": {"annotated": count}}}. Ids come in the library's default
    order, so a run goes through them as the list shows them.
    """
    rows = list(
        library.ordered(services, library.DEFAULT_ORDER).values(
            "pk",
            "is_linked",
            "published_version",
            "has_unpublished_changes",
            "image_count",
            "label",
        )
    )
    annotated = ordering.annotation_counts([row["pk"] for row in rows])
    publish = {"ids": [], "skipped": {}}
    delete = {
        "ids": [],
        "drafts": 0,
        "published": 0,
        "linked": 0,
        "skipped": {"annotated": 0},
    }
    for row in rows:
        reason = _publish_skip(row)
        if reason is None:
            publish["ids"].append(row["pk"])
        else:
            publish["skipped"][reason] = publish["skipped"].get(reason, 0) + 1
        if row["pk"] in annotated:
            delete["skipped"]["annotated"] += 1
            continue
        delete["ids"].append(row["pk"])
        if row["is_linked"]:
            delete["linked"] += 1
        elif row["published_version"] is None:
            delete["drafts"] += 1
        else:
            delete["published"] += 1
    return {"count": len(rows), "publish": publish, "delete": delete}


def _publish(service, user, request):
    if service.is_linked:
        raise publishing.NotPublishable(str(SKIPPED_REASONS["linked"]))
    publishing.publish(service, user, publishing.public_root(request, service.pk))


def run(action, ids, user, request):
    """Act on each service in turn: {"done": [ids], "failed": [{"id",
    "label", "reason"}]}. One that fails doesn't stop the others."""
    services = Service.objects.in_bulk(ids)
    done = []
    failed = []
    for service_id in ids:
        service = services.get(service_id)
        if service is None:
            failed.append(
                {"id": service_id, "label": {}, "reason": SKIPPED_REASONS["gone"]}
            )
            continue
        try:
            if action == "publish":
                _publish(service, user, request)
            else:
                ordering.delete_service(service)
        except Service.DoesNotExist:
            # Deleted by someone else since the batch was read.
            failed.append(
                {"id": service_id, "label": {}, "reason": SKIPPED_REASONS["gone"]}
            )
            continue
        except (publishing.NotPublishable, ordering.OrderingError) as error:
            failed.append(
                {"id": service_id, "label": service.label, "reason": str(error)}
            )
            continue
        done.append(service_id)
    return {"done": done, "failed": failed}

"""Changes to a service's section tree that touch more than one section.

Single-section edits (label, edges, parent) go through the serializer and
Section.clean(). Indent, outdent, delete and replacing the whole tree change
several sections at once, so they live here and lock the service first, like
ordering.py.
"""

from django.core.exceptions import ValidationError
from django.db import transaction
from django.db.models import F
from django.utils.translation import gettext as _

from arches_iiif.models import FieldDefinition, FieldValue, Section
from arches_iiif.ordering import OrderingError, lock_service
from arches_iiif.validators import validate_language_map

# The section fields a replacement can set, besides its parent and edges.
REPLACED_FIELDS = (
    "label",
    "summary",
    "rights",
    "required_statement",
    "nav_date",
    "behavior",
    "extra_properties",
    "range_id",
    "linked_resource_id",
)


class SectionTreeError(Exception):
    """A replacement tree that can't be saved, with the entry at fault.

    index is the entry's place in the request, or None for the tree as a
    whole; messages are what was wrong with it.
    """

    def __init__(self, index, messages):
        super().__init__(messages)
        self.index = index
        self.messages = messages


def sections_in_order(queryset):
    """Order sections by first image; when two start together, longer first."""
    return queryset.annotate(
        first_position=F("first_image__position"),
        last_position=F("last_image__position"),
    ).order_by("first_position", "-last_position", "created_at")


def previous_sibling(section):
    siblings = list(
        sections_in_order(
            Section.objects.filter(
                service_id=section.service_id, parent_id=section.parent_id
            )
        )
    )
    index = next(i for i, sibling in enumerate(siblings) if sibling.pk == section.pk)
    return siblings[index - 1] if index > 0 else None


@transaction.atomic
def indent(section):
    """Put a section inside the section just above it at the same level.

    That section grows to hold it if needed. Returns True if it grew.
    """
    lock_service(section.service_id)
    new_parent = previous_sibling(section)
    if new_parent is None:
        raise OrderingError(_("There is no section just above this one to put it in."))

    # Siblings are ordered by first image, so the one above never starts
    # later than this one: only its end can need to grow.
    grew = section.last_image.position > new_parent.last_image.position
    if grew:
        new_parent.last_image = section.last_image
        new_parent.save(update_fields=["last_image", "updated_at"])

    section.parent = new_parent
    section.save(update_fields=["parent", "updated_at"])
    return grew


@transaction.atomic
def outdent(section):
    """Move a section up a level, next to the section it was inside."""
    lock_service(section.service_id)
    if section.parent_id is None:
        raise OrderingError(_("This section is already at the top level."))
    section.parent_id = section.parent.parent_id
    section.save(update_fields=["parent", "updated_at"])


@transaction.atomic
def delete_section(section, keep_children=True):
    """Delete a section. Its images stay in the service.

    keep_children moves the sections directly inside it up a level;
    otherwise everything inside it is deleted too.
    """
    lock_service(section.service_id)
    if keep_children:
        section.children.update(parent_id=section.parent_id)
    section.delete()


def _parents_first(entries):
    """The entries' indexes, each parent before the sections inside it."""
    indexes_by_key = {}
    for index, entry in enumerate(entries):
        if entry["key"] in indexes_by_key:
            raise SectionTreeError(index, [_("Each section needs its own key.")])
        indexes_by_key[entry["key"]] = index

    ordered = []
    placed = set()

    def place(index, path):
        if index in placed:
            return
        if index in path:
            raise SectionTreeError(index, [_("A section can't be inside itself.")])
        parent_key = entries[index].get("parent")
        if parent_key is not None:
            if parent_key not in indexes_by_key:
                raise SectionTreeError(
                    index, [_("Its parent isn't one of the sections sent.")]
                )
            place(indexes_by_key[parent_key], path | {index})
        placed.add(index)
        ordered.append(index)

    for index in range(len(entries)):
        place(index, set())
    return ordered


def _messages(error):
    return (
        [message for messages in error.message_dict.values() for message in messages]
        if hasattr(error, "error_dict")
        else error.messages
    )


@transaction.atomic
def replace_sections(service, entries):
    """Replace all of a service's sections with a new tree, or change nothing.

    Each entry has a key, the key of its parent (or None), its first and
    last image ids, optionally its own id (to bring back a section with the
    same id and range, as Undo does), the fields in REPLACED_FIELDS, and
    field_values: its Other field values as {definition, value}. The old
    sections and their values go. Raises SectionTreeError for the first entry
    that can't be saved; nothing is saved then.
    """
    lock_service(service.pk)
    images = {image.pk: image for image in service.images.all()}
    definitions = {
        definition.pk: definition
        for definition in FieldDefinition.objects.filter(
            service=service, level=FieldDefinition.Level.SECTION
        )
    }
    order = _parents_first(entries)

    ids = [entry["id"] for entry in entries if entry.get("id")]
    if len(ids) != len(set(ids)):
        raise SectionTreeError(None, [_("Two sections have the same id.")])
    if Section.objects.filter(pk__in=ids).exclude(service=service).exists():
        raise SectionTreeError(None, [_("A section id belongs to another service.")])

    Section.objects.filter(service=service).delete()

    created = {}
    for index in order:
        entry = entries[index]
        first_image = images.get(entry["first_image"])
        last_image = images.get(entry["last_image"])
        if first_image is None or last_image is None:
            raise SectionTreeError(index, [_("The image must belong to this service.")])
        section = Section(
            service=service,
            parent=created.get(entry.get("parent")),
            first_image=first_image,
            last_image=last_image,
            **{name: entry[name] for name in REPLACED_FIELDS if name in entry},
        )
        if entry.get("id"):
            section.id = entry["id"]
        try:
            # An untitled section is allowed, as when it is imported or
            # added through the API, so the label is only checked as a
            # language map.
            validate_language_map(section.label)
            section.full_clean(exclude=["label"], validate_unique=False)
        except ValidationError as error:
            raise SectionTreeError(index, _messages(error))
        section.save()
        created[entry["key"]] = section

        for field_value in entry.get("field_values", []):
            definition = definitions.get(field_value["definition"])
            if definition is None:
                raise SectionTreeError(
                    index, [_("The field must be a section field of this service.")]
                )
            value = FieldValue(
                definition=definition, section=section, value=field_value["value"]
            )
            try:
                value.full_clean(validate_unique=False)
            except ValidationError as error:
                raise SectionTreeError(index, _messages(error))
            value.save()

    return list(created.values())

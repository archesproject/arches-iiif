import copy
from collections import defaultdict

from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.utils.translation import gettext as _
from rest_framework import serializers

from arches_iiif import bulk, ordering, providers, publishing, zoom
from arches_iiif.summary_html import clean_summary
from arches_iiif.models import (
    FieldDefinition,
    FieldValue,
    ImageServer,
    PublishedVersion,
    Section,
    Service,
    ServiceImage,
)
from arches_iiif.validators import validate_language_map

DESCRIPTIVE_FIELDS = [
    "label",
    "summary",
    "rights",
    "required_statement",
    "nav_date",
    "behavior",
]


class ModelCleanMixin:
    """Run the model's clean() during validation.

    DRF runs field validators but not Model.clean(), which holds the checks
    that span several fields (for example, "the image must be in this
    service"). Extra attributes the view sets on save are passed in context.
    """

    def validate(self, attrs):
        attrs = super().validate(attrs)
        instance = copy.copy(self.instance) if self.instance else self.Meta.model()
        for name, value in {
            **self.context.get("instance_attrs", {}),
            **attrs,
        }.items():
            setattr(instance, name, value)
        try:
            instance.clean()
        except DjangoValidationError as error:
            raise serializers.ValidationError(
                error.message_dict if hasattr(error, "error_dict") else error.messages
            )
        return attrs


class CleanSummaryMixin:
    """Keep only the HTML IIIF summaries may have (see summary_html)."""

    def validate_summary(self, value):
        return clean_summary(value)


class ImageServerSerializer(ModelCleanMixin, serializers.ModelSerializer):
    # Declared, so DRF doesn't refuse a second default: save() moves it.
    is_default = serializers.BooleanField(required=False)
    status = serializers.SerializerMethodField()
    service_count = serializers.SerializerMethodField()
    image_count = serializers.SerializerMethodField()

    class Meta:
        model = ImageServer
        fields = [
            "id",
            "name",
            "kind",
            "base_url",
            "internal_url",
            "api_version",
            "upload_directory",
            "is_default",
            "sample_image",
            "owner",
            "contact",
            "last_check",
            "last_checked_at",
            "status",
            "service_count",
            "image_count",
        ]
        read_only_fields = ["last_check", "last_checked_at"]

    def get_status(self, server):
        """online, offline, or unknown before its first test."""
        if not server.last_check:
            return "unknown"
        codes = {check["code"] for check in server.last_check}
        return "offline" if "unreachable" in codes else "online"

    def get_service_count(self, server):
        return server.services_using().count()

    def get_image_count(self, server):
        return server.images.count()

    @transaction.atomic
    def save(self, **kwargs):
        # One server is the default: choosing another moves it.
        if self.validated_data.get("is_default"):
            others = ImageServer.objects.filter(is_default=True)
            if self.instance is not None:
                others = others.exclude(pk=self.instance.pk)
            others.update(is_default=False)
        return super().save(**kwargs)


# Context keys for what a page of services looks up once for all of them.
SOURCE_SERVERS = "source_servers_by_service"
ANNOTATIONS = "annotations_by_service"


def server_brief(server):
    return {
        "id": server.pk,
        "name": server.name,
        "kind": server.kind,
        "owner": server.owner,
    }


def page_lookups(services):
    """What ServiceSerializer would otherwise ask for once per service, for a
    page of them: a few queries, however many services."""
    partner_ids = [service.pk for service in services if service.source_url]
    servers_of = defaultdict(list)
    if partner_ids:
        pairs = (
            ServiceImage.objects.filter(
                service_id__in=partner_ids, image_server__isnull=False
            )
            .values_list("service_id", "image_server_id")
            # Without the images' own order, which would keep a row each.
            .order_by()
            .distinct()
        )
        pairs = list(pairs)
        servers = ImageServer.objects.in_bulk({server_id for _, server_id in pairs})
        for service_id, server_id in pairs:
            servers_of[service_id].append(servers[server_id])
    return {
        SOURCE_SERVERS: servers_of,
        ANNOTATIONS: ordering.annotation_counts([service.pk for service in services]),
    }


class ServerServiceSerializer(serializers.ModelSerializer):
    """A service that uses a server, for the server's page. image_count is
    annotated: how many of its images are on that server."""

    image_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = Service
        fields = ["id", "label", "image_count", "created_at"]


class ServerCheckSerializer(serializers.Serializer):
    """An image server to test before adding it."""

    kind = serializers.ChoiceField(choices=ImageServer.Kind.choices)
    url = serializers.URLField()
    internal_url = serializers.URLField(required=False, allow_blank=True, default="")
    upload_directory = serializers.CharField(
        required=False, allow_blank=True, default=""
    )


class ServiceSerializer(
    CleanSummaryMixin, ModelCleanMixin, serializers.ModelSerializer
):
    image_count = serializers.IntegerField(read_only=True)
    section_count = serializers.IntegerField(read_only=True)
    cover_image_service_url = serializers.CharField(read_only=True, allow_null=True)
    published_version = serializers.IntegerField(read_only=True, allow_null=True)
    published_at = serializers.DateTimeField(read_only=True, allow_null=True)
    manifest_url = serializers.SerializerMethodField()
    manifest_v2_url = serializers.SerializerMethodField()
    source_servers = serializers.SerializerMethodField()
    site_provider = serializers.SerializerMethodField()
    max_zoom = serializers.SerializerMethodField()
    annotations = serializers.SerializerMethodField()

    class Meta:
        model = Service
        fields = [
            "id",
            *DESCRIPTIVE_FIELDS,
            "provider",
            "site_provider",
            "max_zoom",
            "viewing_direction",
            "image_server",
            "thumbnail_image",
            "start_image",
            "image_count",
            "section_count",
            "cover_image_service_url",
            "published_version",
            "published_at",
            "has_unpublished_changes",
            "annotations",
            "manifest_url",
            "manifest_v2_url",
            "source_url",
            "is_linked",
            "source_version",
            "source_servers",
            "source_checked_at",
            "source_updated_at",
            "created_at",
            "updated_at",
        ]
        # A partner's service gets these when it is added (partners.py).
        read_only_fields = [
            "has_unpublished_changes",
            "source_url",
            "is_linked",
            "source_version",
            "source_checked_at",
            "source_updated_at",
            "created_at",
            "updated_at",
        ]

    def validate_provider(self, value):
        try:
            providers.validate_provider(value)
        except DjangoValidationError as error:
            raise serializers.ValidationError(error.messages)
        return value

    def get_site_provider(self, service):
        """The provider a service without its own gets (ARCHES_IIIF_PROVIDER),
        or None."""
        return providers.site_provider()

    def get_max_zoom(self, service):
        """How far viewers may zoom, as a multiple of full size (IIIF_MAX_ZOOM).
        The same for every service."""
        return zoom.max_zoom()

    def get_annotations(self, service):
        """How many of its images have core annotations, and in how many
        resources. While any do, the service can't be deleted. A list's
        counts come in its context (page_lookups())."""
        counts = self.context.get(ANNOTATIONS)
        if counts is None:
            counts = ordering.annotation_counts([service.pk])
        return counts.get(service.pk, {"image_count": 0, "resource_count": 0})

    def get_source_servers(self, service):
        """For a partner's service, the image servers its images are on:
        who hosts them. Empty for a service made here. A list's come in its
        context (page_lookups())."""
        if not service.source_url:
            return []
        listed = self.context.get(SOURCE_SERVERS)
        if listed is not None:
            servers = listed.get(service.pk, [])
        else:
            servers = ImageServer.objects.filter(images__service=service).distinct()
        return [
            server_brief(server)
            for server in sorted(servers, key=lambda server: server.name)
        ]

    def get_manifest_url(self, service):
        return publishing.manifest_url(self.context["request"], service.pk)

    def get_manifest_v2_url(self, service):
        return publishing.manifest_url(self.context["request"], service.pk, 2)


class PartnerCheckSerializer(serializers.Serializer):
    """What was pasted: a manifest's address, or a IIIF link to one."""

    url = serializers.CharField()


class PartnerServiceSerializer(PartnerCheckSerializer):
    mode = serializers.ChoiceField(choices=["link", "copy"])


class ImageAddressesSerializer(serializers.Serializer):
    """Image addresses to check: image services, their info.json, or image
    requests."""

    # Blank lines are allowed here and skipped, so the user hears one reason.
    urls = serializers.ListField(
        child=serializers.CharField(allow_blank=True), allow_empty=False
    )


class ImageAddressSerializer(serializers.Serializer):
    url = serializers.CharField()
    label = serializers.JSONField(required=False, validators=[validate_language_map])


class ImageAddressesAddSerializer(serializers.Serializer):
    """Images to add by address, each with its starting label, and the
    fields every one starts with."""

    images = ImageAddressSerializer(many=True, allow_empty=False)
    after_position = serializers.IntegerField(
        required=False,
        allow_null=True,
        min_value=0,
        help_text=_("Add after the image at this position; omit to add at the end."),
    )
    rights = serializers.URLField(required=False, allow_blank=True)
    nav_date = serializers.DateTimeField(required=False, allow_null=True)


class ManifestImagesSerializer(PartnerCheckSerializer):
    """Canvases of another manifest to add to a service, by number from 1."""

    canvases = serializers.ListField(
        child=serializers.IntegerField(min_value=1), allow_empty=False
    )
    after_position = serializers.IntegerField(
        required=False,
        allow_null=True,
        min_value=0,
        help_text=_("Add after the image at this position; omit to add at the end."),
    )


class BulkSelectionSerializer(serializers.Serializer):
    """Services by id, or every one the library's filters match less those
    in exclude. filters are the library list's query parameters."""

    ids = serializers.ListField(child=serializers.UUIDField(), required=False)
    filters = serializers.DictField(
        child=serializers.CharField(allow_blank=True), required=False
    )
    exclude = serializers.ListField(
        child=serializers.UUIDField(), required=False, default=list
    )

    def validate(self, data):
        if ("ids" in data) == ("filters" in data):
            raise serializers.ValidationError(_("Send either ids or filters."))
        return data


class BulkBatchSerializer(serializers.Serializer):
    ids = serializers.ListField(
        child=serializers.UUIDField(), allow_empty=False, max_length=bulk.BATCH_SIZE
    )


class PublishSerializer(serializers.Serializer):
    note = serializers.CharField(required=False, allow_blank=True, default="")


class PublishedVersionSerializer(serializers.ModelSerializer):
    published_by = serializers.SerializerMethodField()

    class Meta:
        model = PublishedVersion
        fields = [
            "id",
            "number",
            "note",
            "restored_from",
            "published_by",
            "published_at",
        ]
        read_only_fields = fields

    def get_published_by(self, version):
        user = version.published_by
        if user is None:
            return None
        return user.get_full_name() or user.get_username()


class PublishedVersionDetailSerializer(PublishedVersionSerializer):
    class Meta(PublishedVersionSerializer.Meta):
        fields = PublishedVersionSerializer.Meta.fields + [
            "manifest_v3",
            "manifest_v2",
        ]
        read_only_fields = fields


class ServiceImageSerializer(
    CleanSummaryMixin, ModelCleanMixin, serializers.ModelSerializer
):
    position = serializers.IntegerField(
        required=False,
        min_value=1,
        help_text=_("1-based. On create, omit to add at the end."),
    )

    class Meta:
        model = ServiceImage
        fields = [
            "id",
            "position",
            *DESCRIPTIVE_FIELDS,
            "canvas_id",
            "image_service_url",
            "image_server",
            "file_name",
            "width",
            "height",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["canvas_id", "created_at", "updated_at"]

    def validate_image_service_url(self, value):
        if self.instance is not None and value != self.instance.image_service_url:
            raise serializers.ValidationError(
                _(
                    "An image's service ID can't change: annotations refer to "
                    "images by it."
                )
            )
        return value


class ImageUploadSerializer(serializers.Serializer):
    """A multipart upload: the file, where it goes, and starting fields.

    Fields are sent as form fields, so the label is a JSON-encoded language
    map.
    """

    file = serializers.FileField()
    position = serializers.IntegerField(
        required=False,
        min_value=1,
        help_text=_("1-based. Omit to add at the end."),
    )
    image_server = serializers.PrimaryKeyRelatedField(
        queryset=ImageServer.objects.all(),
        required=False,
        help_text=_("Omit to use the default image server."),
    )
    label = serializers.JSONField(
        binary=True, required=False, validators=[validate_language_map]
    )
    rights = serializers.URLField(required=False, allow_blank=True)
    nav_date = serializers.DateTimeField(required=False, allow_null=True)


class ReorderSerializer(serializers.Serializer):
    image_ids = serializers.ListField(child=serializers.UUIDField(), allow_empty=True)


class SectionSerializer(
    CleanSummaryMixin, ModelCleanMixin, serializers.ModelSerializer
):
    first_position = serializers.IntegerField(read_only=True)
    last_position = serializers.IntegerField(read_only=True)

    class Meta:
        model = Section
        fields = [
            "id",
            "parent",
            *DESCRIPTIVE_FIELDS,
            "first_image",
            "last_image",
            "first_position",
            "last_position",
            "range_id",
            "linked_resource",
            "extra_properties",
            "created_at",
            "updated_at",
        ]
        # extra_properties are shown so a replacement tree (Undo) can send
        # them back; they are only set by imports and replacements.
        read_only_fields = [
            "range_id",
            "extra_properties",
            "created_at",
            "updated_at",
        ]


class SectionFieldValueEntrySerializer(serializers.Serializer):
    definition = serializers.UUIDField()
    value = serializers.JSONField()


class SectionTreeEntrySerializer(CleanSummaryMixin, serializers.Serializer):
    """One section of a replacement tree (see sections.replace_sections).

    Only the shape is checked here; the model checks the values when the
    tree is saved.
    """

    key = serializers.CharField(
        help_text=_("Names this entry for the entries inside it.")
    )
    parent = serializers.CharField(
        allow_null=True,
        required=False,
        help_text=_("The key of the entry it is inside; null at the top level."),
    )
    id = serializers.UUIDField(
        required=False,
        help_text=_("Brings back a section with this id, as Undo does."),
    )
    first_image = serializers.UUIDField()
    last_image = serializers.UUIDField()
    label = serializers.JSONField(required=False)
    summary = serializers.JSONField(required=False)
    rights = serializers.CharField(allow_blank=True, required=False)
    required_statement = serializers.JSONField(allow_null=True, required=False)
    nav_date = serializers.DateTimeField(allow_null=True, required=False)
    behavior = serializers.JSONField(required=False)
    extra_properties = serializers.JSONField(required=False)
    range_id = serializers.CharField(allow_blank=True, required=False)
    linked_resource = serializers.UUIDField(
        allow_null=True, required=False, source="linked_resource_id"
    )
    field_values = SectionFieldValueEntrySerializer(many=True, required=False)


class SectionTreeSerializer(serializers.Serializer):
    sections = SectionTreeEntrySerializer(many=True, allow_empty=True)


class FieldDefinitionSerializer(serializers.ModelSerializer):
    filled_count = serializers.IntegerField(
        read_only=True,
        help_text=_("How many sections or images have a value for this field."),
    )

    class Meta:
        model = FieldDefinition
        fields = [
            "id",
            "level",
            "label",
            "position",
            "filled_count",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["position", "created_at", "updated_at"]

    def validate_level(self, value):
        if self.instance is not None and value != self.instance.level:
            raise serializers.ValidationError(
                _("A field's level can't change. Add a new field instead.")
            )
        return value


class FieldValueSerializer(ModelCleanMixin, serializers.ModelSerializer):
    class Meta:
        model = FieldValue
        fields = ["id", "definition", "section", "image", "value"]
        # Uniqueness is handled by the upsert, not by rejecting duplicates.
        validators = []

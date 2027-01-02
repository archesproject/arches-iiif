"""Image services and the parts a IIIF manifest is generated from.

See docs/decisions/0002-structured-data-model.md. Multilingual text is stored
as IIIF language maps (docs/decisions/0007-language-maps.md).
"""

import uuid

from django.contrib.auth.models import User
from django.core.exceptions import ValidationError
from django.db import models
from django.db.models import Q
from django.utils.translation import gettext_lazy as _

from arches.app.models.models import IIIFManifest, ResourceInstance

from arches_iiif.validators import (
    validate_behaviors,
    validate_language_map,
    validate_required_statement,
)


class ViewingDirection(models.TextChoices):
    LEFT_TO_RIGHT = "left-to-right", _("Left to right")
    RIGHT_TO_LEFT = "right-to-left", _("Right to left")
    TOP_TO_BOTTOM = "top-to-bottom", _("Top to bottom")
    BOTTOM_TO_TOP = "bottom-to-top", _("Bottom to top")


class TimestampedModel(models.Model):
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True


class DescribedModel(TimestampedModel):
    """Fields shared by services, sections and images (IIIF descriptive properties)."""

    label = models.JSONField(default=dict, validators=[validate_language_map])
    summary = models.JSONField(
        default=dict, blank=True, validators=[validate_language_map]
    )
    rights = models.URLField(
        blank=True,
        help_text=_("A Creative Commons or RightsStatements.org URI."),
    )
    required_statement = models.JSONField(
        null=True, blank=True, validators=[validate_required_statement]
    )
    nav_date = models.DateTimeField(null=True, blank=True)
    behavior = models.JSONField(
        default=list, blank=True, validators=[validate_behaviors]
    )
    extra_properties = models.JSONField(
        default=dict,
        blank=True,
        help_text=_(
            "IIIF properties that are not modelled here, kept as imported and "
            "written back into generated manifests."
        ),
    )

    class Meta:
        abstract = True


class ImageServer(TimestampedModel):
    """A IIIF Image API server that image services take their images from."""

    class Kind(models.TextChoices):
        LOCAL = "local", _("Local")
        PARTNER = "partner", _("Partner")

    class ApiVersion(models.TextChoices):
        V2 = "2", _("Image API 2")
        V3 = "3", _("Image API 3")

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.TextField()
    kind = models.CharField(max_length=16, choices=Kind.choices)
    base_url = models.URLField(
        help_text=_(
            "Image API base URL that viewers and manifests use, for example "
            "https://arches.example.org/iiifserver/iiif/3/"
        )
    )
    internal_url = models.URLField(
        blank=True,
        help_text=_(
            "How Arches reaches the server, if not at its base URL, for "
            "example http://localhost:8182/iiif/3/. Used to test it."
        ),
    )
    api_version = models.CharField(
        max_length=1, choices=ApiVersion.choices, default=ApiVersion.V3
    )
    upload_directory = models.TextField(
        blank=True,
        help_text=_("Local servers only: where uploaded files are written."),
    )
    is_default = models.BooleanField(
        default=False, help_text=_("Used for new uploads when none is chosen.")
    )
    sample_image = models.URLField(
        blank=True,
        help_text=_(
            "An image to test the server with until it has images of its own: "
            "the one given when it was added."
        ),
    )
    owner = models.TextField(
        blank=True, help_text=_("Partner servers: the organization that runs it.")
    )
    contact = models.TextField(
        blank=True, help_text=_("Partner servers: who to ask about changes.")
    )
    last_check = models.JSONField(
        null=True,
        blank=True,
        help_text=_("The last connection test's checks (see server_checks.py)."),
    )
    last_checked_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["is_default"],
                condition=Q(is_default=True),
                name="arches_iiif_one_default_image_server",
            ),
            models.CheckConstraint(
                condition=Q(kind="local") | Q(upload_directory=""),
                name="arches_iiif_only_local_servers_take_uploads",
            ),
        ]

    def __str__(self):
        return self.name

    def clean(self):
        super().clean()
        if self.kind == self.Kind.PARTNER:
            errors = {}
            if self.upload_directory:
                errors["upload_directory"] = _(
                    "Arches doesn't upload to a partner's server."
                )
            if self.is_default:
                errors["is_default"] = _("New uploads can't go to a partner's server.")
            if errors:
                raise ValidationError(errors)

    def services_using(self):
        """Services set to this server, or with images on it."""
        on_server = ServiceImage.objects.filter(
            service=models.OuterRef("pk"), image_server=self
        )
        return Service.objects.filter(Q(image_server=self) | models.Exists(on_server))


class Service(DescribedModel):
    """An image service: an ordered set of images published as one manifest."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    provider = models.JSONField(null=True, blank=True)
    viewing_direction = models.CharField(
        max_length=16,
        choices=ViewingDirection.choices,
        default=ViewingDirection.LEFT_TO_RIGHT,
    )
    image_server = models.ForeignKey(
        ImageServer,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="services",
        help_text=_("Where new uploads for this service go."),
    )
    thumbnail_image = models.ForeignKey(
        "ServiceImage",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="+",
        help_text=_("The cover image. Defaults to the first image."),
    )
    start_image = models.ForeignKey(
        "ServiceImage",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="+",
        help_text=_("The image viewers open at. Defaults to the first image."),
    )
    core_manifest = models.OneToOneField(
        IIIFManifest,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="arches_iiif_service",
        help_text=_(
            "Core's copy of this service (iiif_manifests), kept up to date on "
            "publish so core's viewer and annotations keep working."
        ),
    )
    core_manifest_hash = models.CharField(
        max_length=64,
        blank=True,
        help_text=_(
            "SHA-256 of core's manifest when it was last imported, so a re-import "
            "can tell whether it has changed in core since."
        ),
    )
    created_by = models.ForeignKey(
        User, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    source_url = models.URLField(
        max_length=2048,
        blank=True,
        help_text=_(
            "The partner's manifest this service was read from, for a linked "
            "service or a copy of one."
        ),
    )
    is_linked = models.BooleanField(
        default=False,
        help_text=_(
            "Follows the partner's manifest and is read only here; Check now "
            "reads it again. Making an editable copy clears it."
        ),
    )
    source_hash = models.CharField(
        max_length=64,
        blank=True,
        help_text=_("SHA-256 of the partner's manifest when it was last read."),
    )
    source_version = models.CharField(
        max_length=1,
        blank=True,
        help_text=_(
            "The IIIF Presentation API version of the partner's manifest: 2 or 3."
        ),
    )
    source_checked_at = models.DateTimeField(
        null=True,
        blank=True,
        help_text=_("When the partner's manifest was last fetched."),
    )
    source_updated_at = models.DateTimeField(
        null=True,
        blank=True,
        help_text=_("When the partner's manifest was last read in, new or changed."),
    )
    has_unpublished_changes = models.BooleanField(
        default=False,
        help_text=_(
            "Whether edits have been saved since the live version was published. "
            "Set by every edit (signals.py), cleared by publishing, and corrected "
            "whenever the Publish tab compares the manifests."
        ),
    )

    def clean(self):
        super().clean()
        if self.is_linked and not self.source_url:
            raise ValidationError(
                {"is_linked": _("A linked service needs its partner's address.")}
            )
        for field_name in ("thumbnail_image", "start_image"):
            image = getattr(self, field_name)
            if image is not None and image.service_id != self.pk:
                raise ValidationError(
                    {field_name: _("The image must belong to this service.")}
                )


class ServiceImage(DescribedModel):
    """One image in a service: a IIIF canvas with one image on it."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    service = models.ForeignKey(
        Service, on_delete=models.CASCADE, related_name="images"
    )
    position = models.PositiveIntegerField()
    canvas_id = models.TextField(
        blank=True,
        help_text=_("The canvas URI. Kept from imported manifests; else generated."),
    )
    image_service_url = models.TextField(
        help_text=_(
            "The image's IIIF Image API service ID. Core's annotations refer "
            "to images by this value, so it never changes once set."
        )
    )
    image_server = models.ForeignKey(
        ImageServer,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="images",
    )
    file_name = models.TextField(blank=True)
    width = models.PositiveIntegerField()
    height = models.PositiveIntegerField()

    class Meta:
        ordering = ["service", "position"]
        constraints = [
            # Deferred so a reorder can swap positions inside one transaction.
            models.UniqueConstraint(
                fields=["service", "position"],
                name="arches_iiif_unique_image_position",
                deferrable=models.Deferrable.DEFERRED,
            ),
        ]


class Section(DescribedModel):
    """A IIIF range: a run of consecutive images, possibly inside another section.

    A section runs from its first image to its last image in the service's
    order, so it moves with its images when they are reordered. Sections are
    ordered by their first image; when two start on the same image, the
    longer one comes first.

    An image that starts or ends a section can't be deleted until the section's
    edge has been moved (on_delete=RESTRICT); deleting the whole service is fine.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    service = models.ForeignKey(
        Service, on_delete=models.CASCADE, related_name="sections"
    )
    parent = models.ForeignKey(
        "self",
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name="children",
    )
    first_image = models.ForeignKey(
        ServiceImage, on_delete=models.RESTRICT, related_name="+"
    )
    last_image = models.ForeignKey(
        ServiceImage, on_delete=models.RESTRICT, related_name="+"
    )
    range_id = models.TextField(
        blank=True,
        help_text=_("The range URI. Kept from imported manifests; else generated."),
    )
    linked_resource = models.ForeignKey(
        ResourceInstance,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="+",
    )

    def clean(self):
        super().clean()
        errors = {}
        for field_name in ("first_image", "last_image"):
            image = getattr(self, field_name, None)
            if image is not None and image.service_id != self.service_id:
                errors[field_name] = _("The image must belong to this service.")
        if errors:
            raise ValidationError(errors)
        if self.first_image_id is None or self.last_image_id is None:
            return

        if self.first_image.position > self.last_image.position:
            raise ValidationError(
                _("A section's first image must come before its last image.")
            )

        if self.parent_id is not None:
            self._clean_parent()
        self._clean_children()

    def _clean_children(self):
        outside = Section.objects.filter(parent_id=self.pk).filter(
            Q(first_image__position__lt=self.first_image.position)
            | Q(last_image__position__gt=self.last_image.position)
        )
        if outside.exists():
            raise ValidationError(
                _(
                    "A smaller section inside this one would fall outside its "
                    "images. Move or remove that section first."
                )
            )

    def _clean_parent(self):
        if self.parent.service_id != self.service_id:
            raise ValidationError({"parent": _("The parent must be in this service.")})

        ancestor = self.parent
        while ancestor is not None:
            if ancestor.pk == self.pk:
                raise ValidationError(
                    {"parent": _("A section can't be inside itself.")}
                )
            ancestor = ancestor.parent

        if (
            self.first_image.position < self.parent.first_image.position
            or self.last_image.position > self.parent.last_image.position
        ):
            raise ValidationError(_("A section has to sit inside its parent's images."))


class FieldDefinition(TimestampedModel):
    """An "Other field" (IIIF metadata label) used at one level of a service.

    Image-level definitions are shared by every image in the service, so the
    same field (for example "Volume") can be filled in and counted across them.
    """

    class Level(models.TextChoices):
        SERVICE = "service", _("Service")
        SECTION = "section", _("Section")
        IMAGE = "image", _("Image")

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    service = models.ForeignKey(
        Service, on_delete=models.CASCADE, related_name="field_definitions"
    )
    level = models.CharField(max_length=16, choices=Level.choices)
    label = models.JSONField(default=dict, validators=[validate_language_map])
    position = models.PositiveIntegerField()

    class Meta:
        ordering = ["service", "level", "position"]
        constraints = [
            models.UniqueConstraint(
                fields=["service", "level", "position"],
                name="arches_iiif_unique_field_position",
                deferrable=models.Deferrable.DEFERRED,
            ),
        ]


class FieldValue(TimestampedModel):
    """The value of an Other field for the service, one section or one image."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    definition = models.ForeignKey(
        FieldDefinition, on_delete=models.CASCADE, related_name="values"
    )
    section = models.ForeignKey(
        Section,
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name="field_values",
    )
    image = models.ForeignKey(
        ServiceImage,
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name="field_values",
    )
    value = models.JSONField(default=dict, validators=[validate_language_map])

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=Q(section__isnull=True) | Q(image__isnull=True),
                name="arches_iiif_field_value_has_one_target",
            ),
            models.UniqueConstraint(
                fields=["definition", "section", "image"],
                name="arches_iiif_one_value_per_field_and_target",
                nulls_distinct=False,
            ),
        ]

    def clean(self):
        super().clean()
        level = self.definition.level
        expected = {
            FieldDefinition.Level.SERVICE: (self.section_id is None)
            and (self.image_id is None),
            FieldDefinition.Level.SECTION: self.section_id is not None,
            FieldDefinition.Level.IMAGE: self.image_id is not None,
        }[level]
        if not expected:
            raise ValidationError(
                _("This value doesn't match its field's level (%(level)s).")
                % {"level": level}
            )

        target = self.section or self.image
        if target is not None and target.service_id != self.definition.service_id:
            raise ValidationError(_("The value must be in the field's service."))


class PublishedVersion(models.Model):
    """A frozen, numbered copy of a service's generated manifests."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    service = models.ForeignKey(
        Service, on_delete=models.CASCADE, related_name="published_versions"
    )
    number = models.PositiveIntegerField()
    manifest_v3 = models.JSONField()
    manifest_v2 = models.JSONField()
    note = models.TextField(blank=True)
    # The version whose manifests this one publishes again, if it was a
    # restore.
    restored_from = models.PositiveIntegerField(null=True, blank=True)
    published_by = models.ForeignKey(
        User, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    published_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["service", "-number"]
        constraints = [
            models.UniqueConstraint(
                fields=["service", "number"],
                name="arches_iiif_unique_version_number",
            ),
        ]

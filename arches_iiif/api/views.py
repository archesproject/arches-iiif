from django.conf import settings
from django.db.models import Count, Max, OuterRef, Q, Subquery
from django.db.models.functions import Coalesce
from django.db import transaction
from django.http import Http404, JsonResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.views import View
from django.utils.translation import gettext_lazy as _
from rest_framework import generics, status
from rest_framework.exceptions import APIException, ValidationError
from rest_framework.pagination import LimitOffsetPagination
from rest_framework.parsers import MultiPartParser
from rest_framework.permissions import (
    SAFE_METHODS,
    BasePermission,
    DjangoModelPermissions,
)
from rest_framework.response import Response
from rest_framework.views import APIView

from arches.app.models.models import Plugin

from arches_iiif import (
    bulk,
    checks,
    image_urls,
    library,
    manifest_images,
    ordering,
    partners,
    publishing,
    server_checks,
    uploads,
)
from arches_iiif.api.serializers import (
    BulkBatchSerializer,
    BulkSelectionSerializer,
    FieldDefinitionSerializer,
    FieldValueSerializer,
    ImageServerSerializer,
    ImageAddressesAddSerializer,
    ImageAddressesSerializer,
    ImageUploadSerializer,
    ManifestImagesSerializer,
    PartnerCheckSerializer,
    PartnerServiceSerializer,
    PublishedVersionDetailSerializer,
    ServerCheckSerializer,
    PublishedVersionSerializer,
    PublishSerializer,
    ReorderSerializer,
    SectionSerializer,
    ServerServiceSerializer,
    SectionTreeSerializer,
    ServiceImageSerializer,
    ServiceSerializer,
    page_lookups,
)
from arches_iiif.constants import PLUGIN_SLUG
from arches_iiif.manifests import build_v2, build_v3
from arches_iiif import sections as section_tree
from arches_iiif.models import (
    FieldDefinition,
    FieldValue,
    ImageServer,
    PublishedVersion,
    Section,
    Service,
    ServiceImage,
)


class CanUseImageServices(BasePermission):
    """The same rule as core's plugin pages: the user can view the plugin."""

    def has_permission(self, request, view):
        plugin = Plugin.objects.filter(slug=PLUGIN_SLUG).first()
        return plugin is not None and request.user.has_perm("view_plugin", plugin)


class Conflict(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_detail = _("This change conflicts with the service's current state.")
    default_code = "conflict"


LINKED_READ_ONLY = _(
    "This service follows a partner's manifest, so it can't be changed here. "
    "Make an editable copy to change it."
)


class LinkedServicesAreReadOnly(BasePermission):
    """A linked service follows its partner: nothing in it can be changed
    here, though it can be removed. Make an editable copy first."""

    def has_permission(self, request, view):
        if request.method in SAFE_METHODS or not hasattr(view, "get_service"):
            return True
        if view.get_service().is_linked:
            raise Conflict(LINKED_READ_ONLY)
        return True

    def has_object_permission(self, request, view, obj):
        if request.method in SAFE_METHODS or request.method == "DELETE":
            return True
        if isinstance(obj, Service) and obj.is_linked:
            raise Conflict(LINKED_READ_ONLY)
        return True


class ServicePagination(LimitOffsetPagination):
    default_limit = 50
    max_limit = 500


class ImagePagination(LimitOffsetPagination):
    default_limit = 100
    max_limit = 500


class ImageServicesAPIView:
    permission_classes = [CanUseImageServices]


class ManagesImageServers(DjangoModelPermissions):
    """Reading needs only the plugin; adding, changing and removing a server
    need Django's add, change and delete permissions on image servers.
    Superusers have them; a site can grant them to a group."""


def site_origin(request):
    return request.build_absolute_uri("/").rstrip("/")


class ImageServerListView(ImageServicesAPIView, generics.ListCreateAPIView):
    """Image servers, the default first. Adding one needs the add permission.

    The first local server added becomes the default for uploads.
    """

    permission_classes = [CanUseImageServices, ManagesImageServers]
    queryset = ImageServer.objects.order_by("-is_default", "kind", "name")
    serializer_class = ImageServerSerializer
    pagination_class = None

    def perform_create(self, serializer):
        is_first_local = (
            serializer.validated_data["kind"] == ImageServer.Kind.LOCAL
            and not ImageServer.objects.filter(is_default=True).exists()
        )
        serializer.save(**({"is_default": True} if is_first_local else {}))


class ImageServerDetailView(
    ImageServicesAPIView, generics.RetrieveUpdateDestroyAPIView
):
    """One server, with the services that use it.

    A server that services or images use can't be removed: their images would
    lose their server.
    """

    permission_classes = [CanUseImageServices, ManagesImageServers]
    queryset = ImageServer.objects.all()
    serializer_class = ImageServerSerializer
    http_method_names = ["get", "patch", "delete"]

    def perform_destroy(self, server):
        if server.services_using().exists():
            raise Conflict(_("Move its services to another server before removing it."))
        server.delete()


class ServerServicePagination(LimitOffsetPagination):
    default_limit = 25
    max_limit = 100


class ImageServerServicesView(ImageServicesAPIView, generics.ListAPIView):
    """The services that use a server, a page at a time: those set to it or
    with images on it, each with how many of its images are there."""

    serializer_class = ServerServiceSerializer
    pagination_class = ServerServicePagination

    def get_queryset(self):
        server = get_object_or_404(ImageServer, pk=self.kwargs["pk"])
        services = server.services_using().annotate(
            image_count=library.count_of(
                ServiceImage.objects.filter(service=OuterRef("pk"), image_server=server)
            )
        )
        search = self.request.query_params.get("search", "").strip()
        if search:
            services = library.titled(services, search)
        return library.ordered(services, self.request.query_params.get("order"))


class ImageServerTestView(ImageServicesAPIView, APIView):
    """Test a saved server's connection, and keep the result."""

    def post(self, request, pk):
        server = get_object_or_404(ImageServer, pk=pk)
        sample = server.images.order_by("created_at").first()
        result = server_checks.check_server(
            server.kind,
            server.base_url,
            internal_url=server.internal_url,
            upload_directory=server.upload_directory,
            sample_image=sample.image_service_url if sample else server.sample_image,
            origin=site_origin(request),
        )
        server.last_check = result["checks"]
        server.last_checked_at = timezone.now()
        server.save(update_fields=["last_check", "last_checked_at", "updated_at"])
        return Response(ImageServerSerializer(server).data)


class CanAddImageServers(BasePermission):
    def has_permission(self, request, view):
        return request.user.has_perm("arches_iiif.add_imageserver")


class ServerCheckView(ImageServicesAPIView, APIView):
    """Test a server before adding it. Nothing is saved.

    Its url may be the server's base URL or one of its images; the answer
    gives the base URL either way.
    """

    permission_classes = [CanUseImageServices, CanAddImageServers]

    def post(self, request):
        serializer = ServerCheckSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        result = server_checks.check_server(
            data["kind"],
            data["url"],
            internal_url=data["internal_url"],
            upload_directory=data["upload_directory"],
            origin=site_origin(request),
        )
        result["can_add"] = server_checks.can_be_added(result)
        return Response(result)


class ImageServerSetupView(ImageServicesAPIView, APIView):
    """What the user may do with servers, and a server found in settings.

    Core's settings name a Cantaloupe server (CANTALOUPE_HTTP_ENDPOINT, served
    to browsers through core's /iiifserver/ proxy) and its folder
    (CANTALOUPE_DIR). It is suggested until a server at either address is
    added. The setting has a default, so the server may not exist: adding it
    tests it first.
    """

    def get(self, request):
        user = request.user
        return Response(
            {
                "can_add": user.has_perm("arches_iiif.add_imageserver"),
                "can_change": user.has_perm("arches_iiif.change_imageserver"),
                "can_delete": user.has_perm("arches_iiif.delete_imageserver"),
                "suggested": suggested_server(request),
            }
        )


def suggested_server(request):
    endpoint = getattr(settings, "CANTALOUPE_HTTP_ENDPOINT", None)
    if not endpoint:
        return None
    internal_root = endpoint.rstrip("/") + "/"
    public_root = request.build_absolute_uri(CORE_PROXY_PATH)
    taken = ImageServer.objects.filter(
        Q(base_url__startswith=public_root)
        | Q(base_url__startswith=internal_root)
        | Q(internal_url__startswith=internal_root)
    )
    if taken.exists():
        return None
    return {
        "name": str(_("Local Cantaloupe")),
        "kind": ImageServer.Kind.LOCAL,
        "base_url": public_root + SUGGESTED_API_PATH,
        "internal_url": internal_root + SUGGESTED_API_PATH,
        "upload_directory": getattr(settings, "CANTALOUPE_DIR", "") or "",
        "api_version": ImageServer.ApiVersion.V3,
        # Core's own value, which projects copy into their settings, so the
        # server may never have been installed.
        "is_arches_default": internal_root == CORE_DEFAULT_ENDPOINT,
    }


# Core serves CANTALOUPE_HTTP_ENDPOINT to browsers under this path
# (arches/urls.py, IIIFServerProxyView). Cantaloupe offers Image API 3 here.
CORE_PROXY_PATH = "/iiifserver/"
SUGGESTED_API_PATH = "iiif/3/"
# CANTALOUPE_HTTP_ENDPOINT in core's settings.py.
CORE_DEFAULT_ENDPOINT = "http://localhost:8182/"


# The library's order. Previous and next service follow it too.
SERVICE_ORDER = ("-updated_at", "pk")


def services_with_summary():
    first_image_url = (
        ServiceImage.objects.filter(service=OuterRef("pk"))
        .order_by("position")
        .values("image_service_url")[:1]
    )
    live_version = PublishedVersion.objects.filter(service=OuterRef("pk")).order_by(
        "-number"
    )
    images = ServiceImage.objects.filter(service=OuterRef("pk"))
    # Subqueries, not joins: see library.count_of().
    return Service.objects.annotate(
        image_count=library.count_of(images),
        section_count=library.count_of(
            Section.objects.filter(service=OuterRef("pk"), parent__isnull=True)
        ),
        cover_image_service_url=Coalesce(
            "thumbnail_image__image_service_url", Subquery(first_image_url)
        ),
        published_version=Subquery(live_version.values("number")[:1]),
        published_at=Subquery(live_version.values("published_at")[:1]),
    )


class ServiceListCreateView(ImageServicesAPIView, generics.ListCreateAPIView):
    serializer_class = ServiceSerializer
    pagination_class = ServicePagination

    def get_queryset(self):
        return library.filtered(services_with_summary(), self.request.query_params)

    def list(self, request, *args, **kwargs):
        page = self.paginate_queryset(self.get_queryset())
        # Looked up once for the page, not once a service.
        self.page_lookups = page_lookups(page)
        return self.get_paginated_response(self.get_serializer(page, many=True).data)

    def get_serializer_context(self):
        return {**super().get_serializer_context(), **getattr(self, "page_lookups", {})}

    def perform_create(self, serializer):
        service = serializer.save(created_by=self.request.user)
        serializer.instance = services_with_summary().get(pk=service.pk)


class ServiceDetailView(ImageServicesAPIView, generics.RetrieveUpdateDestroyAPIView):
    serializer_class = ServiceSerializer
    permission_classes = [CanUseImageServices, LinkedServicesAreReadOnly]

    def get_queryset(self):
        return services_with_summary()

    def perform_update(self, serializer):
        service = serializer.save()
        serializer.instance = services_with_summary().get(pk=service.pk)

    def perform_destroy(self, instance):
        try:
            ordering.delete_service(instance)
        except ordering.OrderingError as error:
            raise Conflict(str(error))


class ServiceBulkCheckView(ImageServicesAPIView, APIView):
    """What publishing or deleting the selected services would do: see
    bulk.summary(). Nothing is changed."""

    def post(self, request):
        serializer = BulkSelectionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        return Response(
            bulk.summary(
                bulk.selected(services_with_summary(), serializer.validated_data)
            )
        )


class ServiceBulkActionView(ImageServicesAPIView, APIView):
    """Publish or delete a batch of services: see bulk.run()."""

    def post(self, request, action):
        if action not in bulk.ACTIONS:
            raise Http404
        serializer = BulkBatchSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        return Response(
            bulk.run(action, serializer.validated_data["ids"], request.user, request)
        )


def service_brief(service):
    return None if service is None else {"id": service.pk, "label": service.label}


class ServiceNeighboursView(ImageServicesAPIView, APIView):
    """Where a service is in the library's order, and the services either side.

    Previous and next wrap around, so the first service's previous is the last.
    """

    def get(self, request, pk):
        service = get_object_or_404(Service, pk=pk)
        same_time = Q(updated_at=service.updated_at)
        before = Service.objects.filter(
            Q(updated_at__gt=service.updated_at) | same_time & Q(pk__lt=service.pk)
        )
        after = Service.objects.filter(
            Q(updated_at__lt=service.updated_at) | same_time & Q(pk__gt=service.pk)
        )
        reverse_order = ("updated_at", "-pk")
        previous = (
            before.order_by(*reverse_order).first()
            or after.order_by(*reverse_order).first()
        )
        following = (
            after.order_by(*SERVICE_ORDER).first()
            or before.order_by(*SERVICE_ORDER).first()
        )
        return Response(
            {
                "position": before.count() + 1,
                "count": Service.objects.count(),
                "previous": service_brief(previous),
                "next": service_brief(following),
            }
        )


class ServiceChildMixin(ImageServicesAPIView):
    """Views for things that belong to one service (from the URL). A linked
    service's are read only."""

    permission_classes = [CanUseImageServices, LinkedServicesAreReadOnly]

    def get_service(self):
        if not hasattr(self, "_service"):
            self._service = get_object_or_404(Service, pk=self.kwargs["service_id"])
        return self._service

    def get_serializer_context(self):
        return {
            **super().get_serializer_context(),
            "instance_attrs": {"service": self.get_service()},
        }


class ServiceImagesMixin(ServiceChildMixin):
    serializer_class = ServiceImageSerializer

    def get_queryset(self):
        return ServiceImage.objects.filter(service=self.get_service()).order_by(
            "position"
        )


class ServiceImageListCreateView(ServiceImagesMixin, generics.ListCreateAPIView):
    pagination_class = ImagePagination

    def perform_create(self, serializer):
        position = serializer.validated_data.pop("position", None)
        image = ServiceImage(service=self.get_service(), **serializer.validated_data)
        # The serializer only accepts positions from 1, so this can't conflict.
        serializer.instance = ordering.insert_image(image, position)


class ServiceImageDetailView(ServiceImagesMixin, generics.RetrieveUpdateDestroyAPIView):
    def perform_update(self, serializer):
        position = serializer.validated_data.pop("position", None)
        image = serializer.save()
        if position is not None and position != image.position:
            try:
                ordering.move_image(image, position)
            except ordering.OrderingError as error:
                raise Conflict(str(error))

    def perform_destroy(self, instance):
        try:
            ordering.delete_image(instance)
        except ordering.OrderingError as error:
            raise Conflict(str(error))


class ServiceImageReorderView(ServiceImagesMixin, APIView):
    def post(self, request, service_id):
        serializer = ReorderSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            ordering.reorder_images(
                self.get_service(), serializer.validated_data["image_ids"]
            )
        except ordering.OrderingError as error:
            raise Conflict(str(error))
        return Response(status=status.HTTP_204_NO_CONTENT)


class ServiceImageUploadView(ServiceImagesMixin, APIView):
    """Writes an uploaded file to an image server and adds it as an image."""

    parser_classes = [MultiPartParser]

    def post(self, request, service_id):
        serializer = ImageUploadSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = dict(serializer.validated_data)
        try:
            image = uploads.store_upload(
                self.get_service(),
                data.pop("file"),
                server=data.pop("image_server", None),
                position=data.pop("position", None),
                fields=data,
            )
        except uploads.UploadError as error:
            raise ValidationError({"file": [str(error)]})
        return Response(
            ServiceImageSerializer(image).data, status=status.HTTP_201_CREATED
        )


class ManifestImagesCheckView(ServiceImagesMixin, APIView):
    """List another manifest's canvases, to choose which to add. Nothing is
    saved."""

    def post(self, request, service_id):
        serializer = PartnerCheckSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            found = manifest_images.check(
                serializer.validated_data["url"], origin=site_origin(request)
            )
        except partners.SourceError as error:
            raise ValidationError({"url": [str(error)]})
        return Response(found)


class ManifestImagesView(ServiceImagesMixin, APIView):
    """Add canvases of another manifest as images of the service."""

    def post(self, request, service_id):
        serializer = ManifestImagesSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        try:
            images, warnings, servers = manifest_images.add(
                self.get_service(),
                data["url"],
                data["canvases"],
                after_position=data.get("after_position"),
            )
        except partners.SourceError as error:
            raise ValidationError({"url": [str(error)]})
        return Response(
            {
                "images": ServiceImageSerializer(images, many=True).data,
                "warnings": warnings,
                "servers_added": [server.base_url for server in servers],
            },
            status=status.HTTP_201_CREATED,
        )


class ImageAddressesCheckView(ServiceImagesMixin, APIView):
    """Say what each image address gives. Nothing is saved."""

    def post(self, request, service_id):
        serializer = ImageAddressesSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            found = image_urls.check(
                serializer.validated_data["urls"], origin=site_origin(request)
            )
        except image_urls.AddressError as error:
            raise ValidationError({"urls": [str(error)]})
        return Response(found)


class ImageAddressesView(ServiceImagesMixin, APIView):
    """Add images by their IIIF image addresses."""

    def post(self, request, service_id):
        serializer = ImageAddressesAddSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = dict(serializer.validated_data)
        fields = {key: data[key] for key in ("rights", "nav_date") if data.get(key)}
        try:
            images, servers = image_urls.add(
                self.get_service(),
                data["images"],
                after_position=data.get("after_position"),
                fields=fields,
            )
        except image_urls.AddressError as error:
            raise ValidationError({"urls": [str(error)]})
        return Response(
            {
                "images": ServiceImageSerializer(images, many=True).data,
                "servers_added": [server.base_url for server in servers],
            },
            status=status.HTTP_201_CREATED,
        )


class SectionsMixin(ServiceChildMixin):
    serializer_class = SectionSerializer

    def get_queryset(self):
        return section_tree.sections_in_order(
            Section.objects.filter(service=self.get_service())
        )

    def reload(self, section):
        return self.get_queryset().get(pk=section.pk)


class SectionListCreateView(SectionsMixin, generics.ListCreateAPIView):
    """All of a service's sections, in tree order of first image (not paged).

    PUT replaces them all with the tree sent, in one transaction.
    """

    pagination_class = None

    def perform_create(self, serializer):
        section = serializer.save(service=self.get_service())
        serializer.instance = self.reload(section)

    def put(self, request, service_id):
        tree = SectionTreeSerializer(data=request.data)
        tree.is_valid(raise_exception=True)
        try:
            section_tree.replace_sections(
                self.get_service(), tree.validated_data["sections"]
            )
        except section_tree.SectionTreeError as error:
            key = "sections" if error.index is None else f"sections[{error.index}]"
            raise ValidationError({key: error.messages})
        return Response(self.get_serializer(self.get_queryset(), many=True).data)


class SectionDetailView(SectionsMixin, generics.RetrieveUpdateDestroyAPIView):
    def perform_update(self, serializer):
        serializer.instance = self.reload(serializer.save())

    def perform_destroy(self, instance):
        children = self.request.query_params.get("children", "keep")
        if children not in ("keep", "delete"):
            raise ValidationError({"children": _('Use "keep" or "delete".')})
        section_tree.delete_section(instance, keep_children=children == "keep")


class SectionIndentView(SectionsMixin, generics.GenericAPIView):
    def post(self, request, service_id, pk):
        section = get_object_or_404(self.get_queryset(), pk=pk)
        try:
            grew = section_tree.indent(section)
        except ordering.OrderingError as error:
            raise Conflict(str(error))
        section = self.reload(section)
        return Response(
            {
                "section": self.get_serializer(section).data,
                "parent_grew": grew,
            }
        )


class SectionOutdentView(SectionsMixin, generics.GenericAPIView):
    def post(self, request, service_id, pk):
        section = get_object_or_404(self.get_queryset(), pk=pk)
        try:
            section_tree.outdent(section)
        except ordering.OrderingError as error:
            raise Conflict(str(error))
        return Response(self.get_serializer(self.reload(section)).data)


class FieldDefinitionsMixin(ServiceChildMixin):
    serializer_class = FieldDefinitionSerializer

    def get_queryset(self):
        return (
            FieldDefinition.objects.filter(service=self.get_service())
            .annotate(filled_count=Count("values", filter=~Q(values__value={})))
            .order_by("level", "position")
        )


class FieldDefinitionListCreateView(FieldDefinitionsMixin, generics.ListCreateAPIView):
    """A service's Other fields, by level then position (not paged)."""

    pagination_class = None

    @transaction.atomic
    def perform_create(self, serializer):
        service = self.get_service()
        level = serializer.validated_data["level"]
        ordering.lock_service(service.pk)
        last_position = (
            FieldDefinition.objects.filter(service=service, level=level).aggregate(
                last=Max("position")
            )["last"]
            or 0
        )
        definition = serializer.save(service=service, position=last_position + 1)
        serializer.instance = self.get_queryset().get(pk=definition.pk)


class FieldDefinitionDetailView(
    FieldDefinitionsMixin, generics.RetrieveUpdateDestroyAPIView
):
    def perform_update(self, serializer):
        definition = serializer.save()
        serializer.instance = self.get_queryset().get(pk=definition.pk)


class FieldValueView(ServiceChildMixin, generics.ListAPIView):
    """List values (filter by definition, image or section) or set one.

    PUT sets the value of one field for its target; an empty language map
    removes it.
    """

    serializer_class = FieldValueSerializer
    pagination_class = ImagePagination
    FILTERS = ("definition", "image", "section")

    def get_queryset(self):
        values = FieldValue.objects.filter(
            definition__service=self.get_service()
        ).order_by("definition__level", "definition__position", "created_at")
        for name in self.FILTERS:
            if name in self.request.query_params:
                values = values.filter(**{name: self.request.query_params[name]})
        return values

    def put(self, request, service_id):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        if data["definition"].service_id != self.get_service().pk:
            raise ValidationError(
                {"definition": _("The field must belong to this service.")}
            )

        target = {
            "definition": data["definition"],
            "image": data.get("image"),
            "section": data.get("section"),
        }
        if not data.get("value"):
            FieldValue.objects.filter(**target).delete()
            return Response(status=status.HTTP_204_NO_CONTENT)

        value, created = FieldValue.objects.update_or_create(
            **target, defaults={"value": data["value"]}
        )
        return Response(
            self.get_serializer(value).data,
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )


class ServicePublishView(ServiceChildMixin, APIView):
    """Publish the service as its next version (see publishing.py)."""

    def post(self, request, service_id):
        serializer = PublishSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        service = self.get_service()
        try:
            version = publishing.publish(
                service,
                request.user,
                publishing.public_root(request, service.pk),
                note=serializer.validated_data["note"],
            )
        except publishing.NotPublishable as error:
            raise Conflict(str(error))
        return Response(
            PublishedVersionSerializer(version).data, status=status.HTTP_201_CREATED
        )


class ServiceChecksView(ServiceChildMixin, APIView):
    """What the Publish tab checks: problems, warnings and checks passed."""

    def get(self, request, service_id):
        return Response({"checks": checks.run_checks(self.get_service())})


class ServiceChangesView(ServiceChildMixin, APIView):
    """What publishing now would change since the live version.

    changes is null for a service never published: everything is new.
    """

    def get(self, request, service_id):
        service = self.get_service()
        live = publishing.live_version(service.pk)
        if live is None:
            return Response({"live_version": None, "changes": None})
        found = checks.changes(
            service, publishing.public_root(request, service.pk), live
        )
        # The exact answer; edits only estimate it (an edit undone, or a
        # restored version that matches the tables).
        if service.has_unpublished_changes != bool(found):
            publishing.set_unpublished_changes(service, bool(found))
        return Response({"live_version": live.number, "changes": found})


class ServicePreviewView(ServiceChildMixin, APIView):
    """The manifests publishing now would make, from what is saved. Nothing is
    published or written: the Preview manifest dialog shows them."""

    def get(self, request, service_id):
        service = self.get_service()
        base_url = publishing.public_root(request, service.pk)
        return Response(
            {
                "manifest_v3": build_v3(service, base_url),
                "manifest_v2": build_v2(service, base_url),
            }
        )


class PublishedVersionListView(ServiceChildMixin, generics.ListAPIView):
    """The service's published versions, newest first, without their JSON."""

    serializer_class = PublishedVersionSerializer
    pagination_class = None

    def get_queryset(self):
        return (
            PublishedVersion.objects.filter(service=self.get_service())
            .select_related("published_by")
            .order_by("-number")
        )


class PublishedVersionDetailView(ServiceChildMixin, APIView):
    """One version, with its manifests, and what restoring it would change.

    changes_from_live is null for the live version itself.
    """

    def get(self, request, service_id, number):
        service = self.get_service()
        version = get_object_or_404(
            PublishedVersion.objects.select_related("published_by"),
            service=service,
            number=number,
        )
        live = publishing.live_version(service.pk)
        data = PublishedVersionDetailSerializer(version).data
        data["changes_from_live"] = (
            None
            if version.pk == live.pk
            else checks.compare(live.manifest_v3, version.manifest_v3)
        )
        return Response(data)


class RestoreVersionView(ServiceChildMixin, APIView):
    """Publish an older version's manifests again, as the next version."""

    def post(self, request, service_id, number):
        serializer = PublishSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        service = self.get_service()
        try:
            version = publishing.restore(
                service,
                number,
                request.user,
                note=serializer.validated_data["note"],
            )
        except PublishedVersion.DoesNotExist:
            raise Http404
        except publishing.NotPublishable as error:
            raise Conflict(str(error))
        return Response(
            PublishedVersionSerializer(version).data, status=status.HTTP_201_CREATED
        )


class PartnerCheckView(ImageServicesAPIView, APIView):
    """Read a partner's manifest and say what adding it would give. Nothing
    is saved."""

    def post(self, request):
        serializer = PartnerCheckSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            found = partners.preview(
                serializer.validated_data["url"], origin=site_origin(request)
            )
        except partners.SourceError as error:
            raise ValidationError({"url": [str(error)]})
        return Response(found)


class PartnerServiceCreateView(ImageServicesAPIView, APIView):
    """Add a partner's manifest as a linked service or an editable copy."""

    def post(self, request):
        serializer = PartnerServiceSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        try:
            service, report = partners.add(data["url"], data["mode"], request.user)
        except partners.SourceError as error:
            raise ValidationError({"url": [str(error)]})
        body = ServiceSerializer(
            services_with_summary().get(pk=service.pk), context={"request": request}
        ).data
        return Response(
            {**body, "warnings": report.warnings}, status=status.HTTP_201_CREATED
        )


class ServiceSourceCheckView(ServiceChildMixin, APIView):
    """Check now: read a linked service's manifest again if it changed."""

    permission_classes = [CanUseImageServices]

    def post(self, request, service_id):
        try:
            result = partners.check_now(self.get_service())
        except partners.SourceError as error:
            raise Conflict(str(error))
        return Response(result)


class ServiceSourceCopyView(ServiceChildMixin, APIView):
    """Make an editable copy: the service stops following its partner."""

    permission_classes = [CanUseImageServices]

    def post(self, request, service_id):
        service = self.get_service()
        try:
            partners.make_copy(service)
        except partners.SourceError as error:
            raise Conflict(str(error))
        return Response(
            ServiceSerializer(
                services_with_summary().get(pk=service.pk),
                context={"request": request},
            ).data
        )


class PublicManifestView(View):
    """The live version's manifest, for anyone: viewers fetch it directly.

    Unpublished services aren't found. Viewers on other sites read it, so it
    allows any origin.
    """

    version = 3
    CONTEXTS = {
        3: "http://iiif.io/api/presentation/3/context.json",
        2: "http://iiif.io/api/presentation/2/context.json",
    }

    def get(self, request, pk):
        live = publishing.live_version(pk)
        if live is None:
            raise Http404
        manifest = live.manifest_v2 if self.version == 2 else live.manifest_v3
        response = JsonResponse(
            manifest,
            content_type=f'application/ld+json;profile="{self.CONTEXTS[self.version]}"',
        )
        response["Access-Control-Allow-Origin"] = "*"
        return response

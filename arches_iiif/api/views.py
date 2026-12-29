from django.db.models import Count, OuterRef, Subquery
from django.db.models.functions import Cast, Coalesce
from django.db.models import TextField
from django.shortcuts import get_object_or_404
from django.utils.translation import gettext_lazy as _
from rest_framework import generics, status
from rest_framework.exceptions import APIException
from rest_framework.pagination import LimitOffsetPagination
from rest_framework.permissions import BasePermission
from rest_framework.response import Response
from rest_framework.views import APIView

from arches.app.models.models import Plugin

from arches_iiif import ordering
from arches_iiif.api.serializers import (
    ImageServerSerializer,
    ReorderSerializer,
    ServiceImageSerializer,
    ServiceSerializer,
)
from arches_iiif.constants import PLUGIN_SLUG
from arches_iiif.models import ImageServer, Service, ServiceImage


class CanUseImageServices(BasePermission):
    """The same rule as core's plugin pages: the user can view the plugin."""

    def has_permission(self, request, view):
        plugin = Plugin.objects.filter(slug=PLUGIN_SLUG).first()
        return plugin is not None and request.user.has_perm("view_plugin", plugin)


class Conflict(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_detail = _("This change conflicts with the service's current state.")
    default_code = "conflict"


class ServicePagination(LimitOffsetPagination):
    default_limit = 50
    max_limit = 500


class ImagePagination(LimitOffsetPagination):
    default_limit = 100
    max_limit = 500


class ImageServicesAPIView:
    permission_classes = [CanUseImageServices]


class ImageServerListView(ImageServicesAPIView, generics.ListAPIView):
    queryset = ImageServer.objects.order_by("-is_default", "name")
    serializer_class = ImageServerSerializer
    pagination_class = None


def services_with_summary():
    first_image_url = (
        ServiceImage.objects.filter(service=OuterRef("pk"))
        .order_by("position")
        .values("image_service_url")[:1]
    )
    return Service.objects.annotate(
        image_count=Count("images", distinct=True),
        cover_image_service_url=Coalesce(
            "thumbnail_image__image_service_url", Subquery(first_image_url)
        ),
    )


class ServiceListCreateView(ImageServicesAPIView, generics.ListCreateAPIView):
    serializer_class = ServiceSerializer
    pagination_class = ServicePagination

    def get_queryset(self):
        services = services_with_summary().order_by("-updated_at")
        search = self.request.query_params.get("search", "").strip()
        if search:
            services = services.annotate(label_text=Cast("label", TextField())).filter(
                label_text__icontains=search
            )
        return services

    def perform_create(self, serializer):
        service = serializer.save(created_by=self.request.user)
        serializer.instance = services_with_summary().get(pk=service.pk)


class ServiceDetailView(ImageServicesAPIView, generics.RetrieveUpdateDestroyAPIView):
    serializer_class = ServiceSerializer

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


class ServiceImagesMixin(ImageServicesAPIView):
    serializer_class = ServiceImageSerializer

    def get_service(self):
        if not hasattr(self, "_service"):
            self._service = get_object_or_404(Service, pk=self.kwargs["service_id"])
        return self._service

    def get_queryset(self):
        return ServiceImage.objects.filter(service=self.get_service()).order_by(
            "position"
        )

    def get_serializer_context(self):
        return {
            **super().get_serializer_context(),
            "instance_attrs": {"service": self.get_service()},
        }


class ServiceImageListCreateView(ServiceImagesMixin, generics.ListCreateAPIView):
    pagination_class = ImagePagination

    def perform_create(self, serializer):
        position = serializer.validated_data.pop("position", None)
        image = ServiceImage(service=self.get_service(), **serializer.validated_data)
        try:
            serializer.instance = ordering.insert_image(image, position)
        except ordering.OrderingError as error:
            raise Conflict(str(error))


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

from django.conf import settings
from django.conf.urls.static import static
from django.conf.urls.i18n import i18n_patterns
from django.urls import include, path

from arches_iiif.api import views as api

urlpatterns = [
    path(
        "api/iiif/image-servers",
        api.ImageServerListView.as_view(),
        name="api_image_servers",
    ),
    path(
        "api/iiif/image-servers/check",
        api.ServerCheckView.as_view(),
        name="api_image_server_check",
    ),
    path(
        "api/iiif/image-servers/setup",
        api.ImageServerSetupView.as_view(),
        name="api_image_server_setup",
    ),
    path(
        "api/iiif/image-servers/<uuid:pk>",
        api.ImageServerDetailView.as_view(),
        name="api_image_server",
    ),
    path(
        "api/iiif/image-servers/<uuid:pk>/services",
        api.ImageServerServicesView.as_view(),
        name="api_image_server_services",
    ),
    path(
        "api/iiif/image-servers/<uuid:pk>/test",
        api.ImageServerTestView.as_view(),
        name="api_image_server_test",
    ),
    path(
        "api/iiif/services/bulk/check",
        api.ServiceBulkCheckView.as_view(),
        name="api_services_bulk_check",
    ),
    path(
        "api/iiif/services/bulk/<str:action>",
        api.ServiceBulkActionView.as_view(),
        name="api_services_bulk_action",
    ),
    path(
        "api/iiif/services",
        api.ServiceListCreateView.as_view(),
        name="api_services",
    ),
    path(
        "api/iiif/partner-services",
        api.PartnerServiceCreateView.as_view(),
        name="api_partner_services",
    ),
    path(
        "api/iiif/partner-services/check",
        api.PartnerCheckView.as_view(),
        name="api_partner_service_check",
    ),
    path(
        "api/iiif/services/<uuid:pk>",
        api.ServiceDetailView.as_view(),
        name="api_service",
    ),
    path(
        "api/iiif/services/<uuid:pk>/neighbours",
        api.ServiceNeighboursView.as_view(),
        name="api_service_neighbours",
    ),
    path(
        "api/iiif/services/<uuid:service_id>/images",
        api.ServiceImageListCreateView.as_view(),
        name="api_service_images",
    ),
    path(
        "api/iiif/services/<uuid:service_id>/images/reorder",
        api.ServiceImageReorderView.as_view(),
        name="api_service_images_reorder",
    ),
    path(
        "api/iiif/services/<uuid:service_id>/images/from-urls",
        api.ImageAddressesView.as_view(),
        name="api_service_images_from_urls",
    ),
    path(
        "api/iiif/services/<uuid:service_id>/images/from-urls/check",
        api.ImageAddressesCheckView.as_view(),
        name="api_service_images_from_urls_check",
    ),
    path(
        "api/iiif/services/<uuid:service_id>/images/from-manifest",
        api.ManifestImagesView.as_view(),
        name="api_service_images_from_manifest",
    ),
    path(
        "api/iiif/services/<uuid:service_id>/images/from-manifest/check",
        api.ManifestImagesCheckView.as_view(),
        name="api_service_images_from_manifest_check",
    ),
    path(
        "api/iiif/services/<uuid:service_id>/images/upload",
        api.ServiceImageUploadView.as_view(),
        name="api_service_images_upload",
    ),
    path(
        "api/iiif/services/<uuid:service_id>/images/<uuid:pk>",
        api.ServiceImageDetailView.as_view(),
        name="api_service_image",
    ),
    path(
        "api/iiif/services/<uuid:service_id>/sections",
        api.SectionListCreateView.as_view(),
        name="api_service_sections",
    ),
    path(
        "api/iiif/services/<uuid:service_id>/sections/<uuid:pk>",
        api.SectionDetailView.as_view(),
        name="api_service_section",
    ),
    path(
        "api/iiif/services/<uuid:service_id>/sections/<uuid:pk>/indent",
        api.SectionIndentView.as_view(),
        name="api_service_section_indent",
    ),
    path(
        "api/iiif/services/<uuid:service_id>/sections/<uuid:pk>/outdent",
        api.SectionOutdentView.as_view(),
        name="api_service_section_outdent",
    ),
    path(
        "api/iiif/services/<uuid:service_id>/fields",
        api.FieldDefinitionListCreateView.as_view(),
        name="api_service_fields",
    ),
    path(
        "api/iiif/services/<uuid:service_id>/fields/<uuid:pk>",
        api.FieldDefinitionDetailView.as_view(),
        name="api_service_field",
    ),
    path(
        "api/iiif/services/<uuid:service_id>/field-values",
        api.FieldValueView.as_view(),
        name="api_service_field_values",
    ),
    path(
        "api/iiif/services/<uuid:service_id>/source/check",
        api.ServiceSourceCheckView.as_view(),
        name="api_service_source_check",
    ),
    path(
        "api/iiif/services/<uuid:service_id>/source/copy",
        api.ServiceSourceCopyView.as_view(),
        name="api_service_source_copy",
    ),
    path(
        "api/iiif/services/<uuid:service_id>/publish",
        api.ServicePublishView.as_view(),
        name="api_service_publish",
    ),
    path(
        "api/iiif/services/<uuid:service_id>/checks",
        api.ServiceChecksView.as_view(),
        name="api_service_checks",
    ),
    path(
        "api/iiif/services/<uuid:service_id>/changes",
        api.ServiceChangesView.as_view(),
        name="api_service_changes",
    ),
    path(
        "api/iiif/services/<uuid:service_id>/preview",
        api.ServicePreviewView.as_view(),
        name="api_service_preview",
    ),
    path(
        "api/iiif/services/<uuid:service_id>/versions",
        api.PublishedVersionListView.as_view(),
        name="api_service_versions",
    ),
    path(
        "api/iiif/services/<uuid:service_id>/versions/<int:number>",
        api.PublishedVersionDetailView.as_view(),
        name="api_service_version",
    ),
    path(
        "api/iiif/services/<uuid:service_id>/versions/<int:number>/restore",
        api.RestoreVersionView.as_view(),
        name="api_service_version_restore",
    ),
    # Public: the live version's manifests, which viewers load.
    path(
        "iiif/services/<uuid:pk>/manifest",
        api.PublicManifestView.as_view(version=3),
        name="iiif_manifest",
    ),
    path(
        "iiif/services/<uuid:pk>/manifest/v2",
        api.PublicManifestView.as_view(version=2),
        name="iiif_manifest_v2",
    ),
]

handler400 = "arches.app.views.main.custom_400"
handler403 = "arches.app.views.main.custom_403"
handler404 = "arches.app.views.main.custom_404"
handler500 = "arches.app.views.main.custom_500"

# Ensure Arches core urls are superseded by project-level urls
# Bundled applications enabled in INSTALLED_APPS still need their routes
# mounted. Drop any you removed from INSTALLED_APPS.
urlpatterns.append(path("", include("arches.extensions.querysets.urls")))
urlpatterns.append(path("", include("arches.extensions.vue_components.urls")))
urlpatterns.append(path("", include("arches.extensions.controlled_lists.urls")))

urlpatterns.append(path("", include("arches.urls")))

# Adds URL pattern to serve media files during development
urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)

# Only handle i18n routing in active project. This will still handle the routes provided by Arches core and Arches applications,
# but handling i18n routes in multiple places causes application errors.
if settings.ROOT_URLCONF == __name__:
    if settings.SHOW_LANGUAGE_SWITCH is True:
        urlpatterns = i18n_patterns(*urlpatterns)

    urlpatterns.append(path("i18n/", include("django.conf.urls.i18n")))

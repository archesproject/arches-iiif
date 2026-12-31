"""How far viewers in Arches may zoom into an image: the IIIF_MAX_ZOOM setting.

The limit is a multiple of the image's full size, so 4 lets a viewer show
one image pixel as four screen pixels (400%). Past full size a viewer only
enlarges the tiles it has; no image server is asked for more. The same limit
applies to every image, so a large scan still zooms further than a small one.

IIIF has no property for this, so it isn't in the manifests. The setting has
no ARCHES_IIIF_ prefix because it is meant for every viewer in Arches: the
Viewer tab here, and core's IIIF image field.

    IIIF_MAX_ZOOM = 4
"""

from django.conf import settings

DEFAULT_MAX_ZOOM = 4
# Full size: anything less would stop a viewer short of the image's pixels.
LOWEST_MAX_ZOOM = 1


def max_zoom():
    """The site's zoom limit, or the default for a missing or unusable one."""
    configured = getattr(settings, "IIIF_MAX_ZOOM", None)
    if (
        isinstance(configured, (int, float))
        and not isinstance(configured, bool)
        and configured >= LOWEST_MAX_ZOOM
    ):
        return configured
    return DEFAULT_MAX_ZOOM

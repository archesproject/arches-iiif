"""Store uploaded image files where a local image server reads them.

A local image server (such as Cantaloupe) serves files from a directory. An
upload is written there under a new, unique name, and the new image's
service ID is the server's base URL plus that name, so the server can serve
it straight away.

The original is kept, and a tiled, multi-resolution TIFF is written beside
it with libvips: the image server then reads only the tiles a view needs,
at the resolution it needs, rather than decoding the whole file for each
tile. The service ID names that copy. Without libvips, or when the copy
can't be made, the original is served.
"""

import logging
import uuid
from pathlib import Path
from urllib.parse import quote, unquote

from django.conf import settings
from django.utils.text import slugify
from django.utils.translation import gettext as _
from PIL import Image

from arches_iiif import ordering
from arches_iiif.models import ImageServer, ServiceImage

# The formats Cantaloupe's default processors serve, with the extension the
# stored file gets.
FORMATS = {"JPEG": ".jpg", "PNG": ".png", "TIFF": ".tif", "JPEG2000": ".jp2"}
# Enough of the file for each format's signature check.
SIGNATURE_BYTES = 16
STEM_MAX_LENGTH = 60
SUFFIX_LENGTH = 12
FALLBACK_STEM = "image"
# The served copy: "<stored name without extension>.pyramid.tif".
PYRAMID_SUFFIX = ".pyramid.tif"
PYRAMID_TILE_SIZE = 512
PYRAMID_QUALITY = 85
# JPEG 2000 files hold their own resolutions and tiles already.
PYRAMID_SKIPPED_FORMATS = {"JPEG2000"}

logger = logging.getLogger(__name__)


class UploadError(Exception):
    """An upload that can't be stored; the message is shown to users."""


def servers_taking_uploads():
    """Local image servers with an upload directory: the ones that take uploads."""
    return ImageServer.objects.filter(kind=ImageServer.Kind.LOCAL).exclude(
        upload_directory=""
    )


def service_upload_server(service):
    """The service's own image server, if it takes uploads, else None.

    A service without one, or with one that doesn't take uploads (a remote
    server, or a local one without an upload directory), uses the default.
    """
    if service.image_server_id is None:
        return None
    return servers_taking_uploads().filter(pk=service.image_server_id).first()


def upload_server(server=None):
    """The image server to write to: the one asked for, else the default.

    Only local servers with an upload directory take uploads.
    """
    takes_uploads = servers_taking_uploads()
    if server is not None:
        if not takes_uploads.filter(pk=server.pk).exists():
            raise UploadError(_("That image server doesn't take uploads."))
        return server
    chosen = takes_uploads.order_by("-is_default", "name").first()
    if chosen is None:
        raise UploadError(
            _(
                "No image server takes uploads. Give a local image server an "
                "upload directory."
            )
        )
    return chosen


def read_size(file):
    """The image's width, height and format, from its header.

    Image.open() isn't used: it warns about images over about 89 megapixels
    and refuses those over about 179 (its guard against decompression bombs),
    and large scans are what IIIF is for.
    Nothing is decoded here, so that guard isn't needed.
    """
    Image.init()
    file.seek(0)
    signature = file.read(SIGNATURE_BYTES)
    for name in FORMATS:
        factory, accept = Image.OPEN[name]
        if accept is not None and not accept(signature):
            continue
        file.seek(0)
        try:
            image = factory(file, file.name)
        except Exception:  # Pillow's readers raise many kinds on bad input.
            continue
        finally:
            file.seek(0)
        width, height = image.size
        if width > 0 and height > 0:
            return width, height, name
    raise UploadError(_("This isn't a JPEG, PNG, TIFF or JPEG 2000 image."))


def stored_name(original_name, extension):
    """A new file name: the original's, made safe, then a random suffix."""
    stem = slugify(Path(original_name).stem)[:STEM_MAX_LENGTH] or FALLBACK_STEM
    return f"{stem}-{uuid.uuid4().hex[:SUFFIX_LENGTH]}{extension}"


def write_file(file, directory, name):
    path = Path(directory) / name
    path.parent.mkdir(parents=True, exist_ok=True)
    # "x" refuses to overwrite: two uploads never share a file.
    with path.open("xb") as stored:
        for chunk in file.chunks():
            stored.write(chunk)
    return path


def makes_pyramids():
    """Whether uploads get a tiled copy (ARCHES_IIIF_MAKE_PYRAMIDS, on by
    default)."""
    return getattr(settings, "ARCHES_IIIF_MAKE_PYRAMIDS", True)


def pyramid_path(path):
    return Path(path).with_name(Path(path).stem + PYRAMID_SUFFIX)


def is_pyramid(name):
    return name.endswith(PYRAMID_SUFFIX)


def load_pyvips():
    """The pyvips module, or None if it or libvips isn't installed."""
    try:
        import pyvips
    except (ImportError, OSError) as error:
        logger.warning("Uploads are served as they are: %s", error)
        return None
    return pyvips


def make_pyramid(path):
    """Write a tiled, multi-resolution TIFF beside the file.

    Returns its path, or None if it couldn't be made: the file is then
    served as it is. An alpha channel is flattened onto white, and the
    image is converted to 8-bit sRGB, as JPEG tiles need.
    """
    pyvips = load_pyvips()
    if pyvips is None:
        return None
    target = pyramid_path(path)
    try:
        image = pyvips.Image.new_from_file(str(path), access="sequential")
        if image.hasalpha():
            image = image.flatten(background=[255, 255, 255])
        image = image.colourspace("srgb").cast("uchar")
        image.tiffsave(
            str(target),
            tile=True,
            tile_width=PYRAMID_TILE_SIZE,
            tile_height=PYRAMID_TILE_SIZE,
            pyramid=True,
            compression="jpeg",
            Q=PYRAMID_QUALITY,
        )
    except pyvips.Error as error:
        logger.warning("No tiled copy of %s: %s", Path(path).name, error)
        target.unlink(missing_ok=True)
        return None
    return target


def store_upload(service, file, server=None, position=None, fields=None):
    """Write the file to an image server and add it to the service.

    Returns the new image, at the position given (1-based) or at the end.
    `fields` are its starting descriptive fields, such as label and rights.
    """
    width, height, image_format = read_size(file)
    server = upload_server(server or service_upload_server(service))
    name = stored_name(file.name, FORMATS[image_format])
    try:
        path = write_file(file, server.upload_directory, name)
    except OSError as error:
        raise UploadError(
            _("The file couldn't be written to %(server)s: %(reason)s")
            % {"server": server.name, "reason": error.strerror or error}
        )
    pyramid = None
    if makes_pyramids() and image_format not in PYRAMID_SKIPPED_FORMATS:
        pyramid = make_pyramid(path)
    served = pyramid.name if pyramid else name
    image = ServiceImage(
        service=service,
        image_server=server,
        image_service_url=f"{server.base_url.rstrip('/')}/{quote(served)}",
        file_name=name,
        width=width,
        height=height,
        **(fields or {}),
    )
    try:
        return ordering.insert_image(image, position)
    except Exception:
        path.unlink(missing_ok=True)
        if pyramid:
            pyramid.unlink(missing_ok=True)
        raise


def served_file(image):
    """The file a local server reads for an image it serves from its
    upload directory, or None for one it doesn't (added by address, or
    from a server without an upload directory)."""
    server = image.image_server
    base = server.base_url.rstrip("/") + "/"
    if not server.upload_directory or not image.image_service_url.startswith(base):
        return None
    return Path(server.upload_directory) / unquote(image.image_service_url[len(base) :])


def add_pyramids(commit=False):
    """Give uploaded images made before tiled copies one, and serve it.

    The original stays, so published manifests that name it still work.
    Images that core annotations refer to keep their service ID, which the
    annotations name, and so are left as they are. Returns counts: made
    (or, in a dry run, to make), annotated, missing (no file), failed.
    """
    counts = {"made": 0, "annotated": 0, "missing": 0, "failed": 0}
    images = ServiceImage.objects.filter(
        image_server__kind=ImageServer.Kind.LOCAL
    ).select_related("image_server")
    annotated = set(ordering.annotated_images(images).values_list("pk", flat=True))
    for image in images.order_by("created_at"):
        path = served_file(image)
        if path is None or is_pyramid(path.name) or path.suffix == FORMATS["JPEG2000"]:
            continue
        if image.pk in annotated:
            counts["annotated"] += 1
        elif not path.is_file():
            counts["missing"] += 1
        elif not commit:
            counts["made"] += 1
        else:
            pyramid = make_pyramid(path)
            if pyramid is None:
                counts["failed"] += 1
                continue
            base = image.image_server.base_url.rstrip("/")
            image.image_service_url = f"{base}/{quote(pyramid.name)}"
            image.save(update_fields=["image_service_url", "updated_at"])
            counts["made"] += 1
    return counts

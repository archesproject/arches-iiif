"""Store uploaded image files where a local image server reads them.

A local image server (such as Cantaloupe) serves files from a directory. An
upload is written there under a new, unique name, and the new image's
service ID is the server's base URL plus that name, so the server can serve
it straight away.
"""

import uuid
from pathlib import Path
from urllib.parse import quote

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
    image = ServiceImage(
        service=service,
        image_server=server,
        image_service_url=f"{server.base_url.rstrip('/')}/{quote(name)}",
        file_name=name,
        width=width,
        height=height,
        **(fields or {}),
    )
    try:
        return ordering.insert_image(image, position)
    except Exception:
        path.unlink(missing_ok=True)
        raise

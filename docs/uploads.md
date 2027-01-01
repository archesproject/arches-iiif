# Uploading images

An uploaded file is written to a folder that a local IIIF image server (such as Cantaloupe) serves, and added to the service as a new image. The image's service ID is the server's base URL plus the stored file name, so the image server can serve it straight away.

The endpoint is `POST services/<id>/images/upload` ([API](api.md)); the code is in [`uploads.py`](../arches_iiif/uploads.py).

## Setting up an image server

Uploads go to a **local** image server that has an **upload directory**: the one asked for in the request, else the service's own image server (its **Uploads go to** field on the Details tab), else the default server. A service whose own server takes no uploads, or that has none, uses the default, so making another server the default moves those services' new uploads too. Images already added stay on the server they were uploaded to. The image server must serve files from that directory. For Cantaloupe, that is `FilesystemSource.BasicLookupStrategy.path_prefix`.

Add the server on the Image servers page (**Add image server**; see [Image servers](image-servers.md#the-image-servers-page)), through the API (`POST image-servers`), or in the Django shell:

```python
from arches_iiif.models import ImageServer

ImageServer.objects.create(
    name="Local Cantaloupe",
    kind=ImageServer.Kind.LOCAL,
    base_url="http://localhost:8182/iiif/3/",
    api_version=ImageServer.ApiVersion.V3,
    upload_directory="/srv/cantaloupe/images/",
    is_default=True,
)
```

`base_url` must be the URL viewers use to reach the server, because it becomes part of each image's service ID. Core's annotations refer to images by that ID, so it can't change afterwards. If Arches reaches the server at another address, give that as `internal_url`.

## What happens to a file

1. **The size is read from the file's header.** JPEG, PNG, TIFF and JPEG 2000 are accepted; anything else is refused with a message. Nothing is decoded, so very large scans are fine (Pillow's `Image.open()` would refuse images over about 179 megapixels as a possible decompression bomb, so it isn't used).
2. **The file is written under a new name**: the original name made safe, then a random suffix and the format's extension, for example `ledger-vol-4-p-51-3f9a2c1b7d4e.tif`. Files are never overwritten.
3. **A tiled copy is written beside it**, with libvips: a multi-resolution TIFF with 512-pixel JPEG tiles, named like the file with `.pyramid.tif` in place of its extension (`ledger-vol-4-p-51-3f9a2c1b7d4e.pyramid.tif`). The image's service ID names the copy, so the image server reads only the tiles a view needs, at the resolution it needs. Serving the original instead means decoding most of it for every tile: on a 42-megapixel JPEG, Cantaloupe took 0.8–1.4 s a tile and 5 s for the whole image at 512 pixels, against about 20 ms from the copy. The copy is about 1.3 times the original's size. The original is kept. Transparency is flattened onto white. JPEG 2000 files get no copy: they hold their own resolutions and tiles. Without libvips, or if the copy fails (the reason is logged), the original is served.
4. **The image is added** at the position asked for, or at the end, with any starting label, rights and date sent with it. If that fails, both files are removed again.

## Tiled copies

libvips comes with the app, bundled in the `pyvips[binary]` package, so it needs no system package. To serve uploads as they are instead, set `ARCHES_IIIF_MAKE_PYRAMIDS = False`.

Images uploaded before tiled copies were made can be given one:

```
python manage.py arches_iiif_make_pyramids            # reports what it would do
python manage.py arches_iiif_make_pyramids --commit   # writes the copies
```

It writes a copy beside each uploaded file that lacks one and points the image's service ID at it, which counts as an unpublished change: republish to serve the copies in the manifest. The originals stay, so manifests published earlier still work. Images that core annotations refer to keep their service ID, which the annotations name, and are left as they are.

## The Add images dialog

The Images tab's **Add images** button, the dashed add tile and the add area of a one-image service open the dialog; dropping files on the tile or the add area opens it with those files listed. Files dropped or chosen on the New image service page are listed there, and once the service is created its Images tab opens with the dialog holding them (`use-pending-uploads.ts` carries them across, through the `?add=1` link).

- **Where they go**: at the end, or after the selected image (the last one, when several are selected). Files keep the order they were chosen in.
- **Start them with**: labels from the file names (without the extension) or none; rights, starting with the service's own; and a date (`1921`, `1921-03` or `1921-03-15`), stored as `navDate` at the start of that period.
- Files are sent one at a time, each with its own progress. A file the server refuses is marked Failed with the reason, and the rest carry on. When every file was added the dialog closes; otherwise it stays open, locked, until it is closed.
- Afterwards the tab shows just the new images, with a "Just added" filter and a status message saying where they went. Clearing the filter shows every image again.

Adding from a IIIF manifest or from image URLs, and placing new images in a section, are shown disabled until later phases.

## Limits

- The app sets no size limit. A proxy in front of Arches may: for nginx, raise `client_max_body_size` for the upload URL. Django streams large uploads to a temporary file (`FILE_UPLOAD_MAX_MEMORY_SIZE`), so they don't fill memory.
- Files are written to the server's local file system. Sites whose image server reads from S3 or other storage need a different storage step; that is not built yet.
- Removing an image from a service leaves its file on the image server (the Remove dialog says so).

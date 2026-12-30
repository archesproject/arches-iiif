# Uploading images

An uploaded file is written to a folder that a local IIIF image server (such as Cantaloupe) serves, and added to the service as a new image. The image's service ID is the server's base URL plus the stored file name, so the image server can serve it straight away.

The endpoint is `POST services/<id>/images/upload` ([API](api.md)); the code is in [`uploads.py`](../arches_iiif/uploads.py).

## Setting up an image server

Uploads go to a **local** image server that has an **upload directory**: the one asked for in the request, else the default server. The image server must serve files from that directory. For Cantaloupe, that is `FilesystemSource.BasicLookupStrategy.path_prefix`.

Until the Image servers page arrives (phase 6), create or change the server in the Django shell:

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

`base_url` must be the URL viewers use to reach the server, because it becomes part of each image's service ID. Core's annotations refer to images by that ID, so it can't change afterwards.

## What happens to a file

1. **The size is read from the file's header.** JPEG, PNG, TIFF and JPEG 2000 are accepted; anything else is refused with a message. Nothing is decoded, so very large scans are fine (Pillow's `Image.open()` would refuse images over about 179 megapixels as a possible decompression bomb, so it isn't used).
2. **The file is written under a new name**: the original name made safe, then a random suffix and the format's extension, for example `ledger-vol-4-p-51-3f9a2c1b7d4e.tif`. Files are never overwritten.
3. **The image is added** at the position asked for, or at the end, with any starting label, rights and date sent with it. If that fails, the file is removed again.

## Limits

- The app sets no size limit. A proxy in front of Arches may: for nginx, raise `client_max_body_size` for the upload URL. Django streams large uploads to a temporary file (`FILE_UPLOAD_MAX_MEMORY_SIZE`), so they don't fill memory.
- Files are written to the server's local file system. Sites whose image server reads from S3 or other storage need a different storage step; that is not built yet.
- Removing an image from a service leaves its file on the image server (the Remove dialog says so).

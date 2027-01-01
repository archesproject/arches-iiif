"""manage.py arches_iiif_make_pyramids: tiled copies of earlier uploads.

Uploads get a tiled, multi-resolution TIFF beside the original, which the
image server reads much faster (uploads.py). This gives images uploaded
before that one. A dry run by default: it reports what it would do.
"""

from django.core.management.base import BaseCommand

from arches_iiif.uploads import add_pyramids


class Command(BaseCommand):
    help = (
        "Write a tiled, multi-resolution TIFF beside each uploaded image that "
        "lacks one, and serve it. Originals are kept. Images that core "
        "annotations refer to are left as they are. Reports what would happen "
        "unless --commit is given."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "--commit",
            action="store_true",
            help="Write the copies (default: dry run).",
        )

    def handle(self, *args, **options):
        counts = add_pyramids(commit=options["commit"])
        made = "Made" if options["commit"] else "Would make"
        self.stdout.write(f"{made} tiled copies of {counts['made']} images.")
        if counts["annotated"]:
            self.stdout.write(
                f"Left {counts['annotated']} images as they are: core "
                "annotations refer to them by their service ID."
            )
        if counts["missing"]:
            self.stdout.write(f"Skipped {counts['missing']} images: no file found.")
        if counts["failed"]:
            self.stdout.write(
                f"Couldn't make {counts['failed']} copies; those images are "
                "served as they are (see the log)."
            )

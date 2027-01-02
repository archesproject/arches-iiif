"""manage.py arches_iiif_sample_library: made-up services for trying the
library at scale. Never touches real services."""

from django.core.management.base import BaseCommand

from arches_iiif.sample_library import make_sample_library, remove_sample_library


class Command(BaseCommand):
    help = (
        "Add made-up image services, with images, sections and published "
        "versions, on a sample server whose address can't resolve; or, with "
        "--remove, remove them and the server. Real services are never touched."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "--services", type=int, default=1000, help="How many to add (1000)."
        )
        parser.add_argument(
            "--images",
            type=int,
            default=20,
            help="About how many images each (20).",
        )
        parser.add_argument(
            "--seed", type=int, default=0, help="The same seed, the same library."
        )
        parser.add_argument(
            "--remove",
            action="store_true",
            help="Remove every sample service and the sample server instead.",
        )

    def handle(self, *args, **options):
        if options["remove"]:
            count = remove_sample_library()
            self.stdout.write(f"Removed {count} sample services.")
            return
        made = make_sample_library(
            options["services"], options["images"], seed=options["seed"]
        )
        self.stdout.write(
            f"Added {made['services']} sample services with {made['images']} "
            f"images, {made['sections']} sections and {made['versions']} "
            "published versions."
        )

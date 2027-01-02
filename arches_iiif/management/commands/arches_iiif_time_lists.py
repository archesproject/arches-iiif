"""manage.py arches_iiif_time_lists: how long the library's and the image
server page's list requests take on this database, and how many queries."""

from django.core.management.base import BaseCommand

from arches_iiif.sample_library import time_lists


class Command(BaseCommand):
    help = (
        "Time the library's list requests (plain, sorted, searched, filtered, "
        "a later page) and the image servers' lists against this database. "
        "Prints counts and times only."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "--runs", type=int, default=3, help="Runs of each; the median is shown."
        )

    def handle(self, *args, **options):
        self.stdout.write(
            f"{'Request':<30}{'Status':>7}{'Matched':>9}{'ms':>8}{'Queries':>9}"
        )
        for row in time_lists(runs=options["runs"]):
            matched = "" if row["count"] is None else row["count"]
            self.stdout.write(
                f"{row['name']:<30}{row['status']:>7}{matched:>9}"
                f"{row['median_ms']:>8}{row['queries']:>9}"
            )

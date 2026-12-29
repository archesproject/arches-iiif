"""manage.py arches_iiif_import: copy core's manifests into arches-iiif.

A dry run by default: it reports what an import would do and changes nothing.
"""

from django.core.management.base import BaseCommand, CommandError

from arches.app.models.models import IIIFManifest

from arches_iiif.importer import Status, import_manifests


class Command(BaseCommand):
    help = (
        "Import core's IIIF manifests (iiif_manifests) as arches-iiif services. "
        "Reports what would happen unless --commit is given."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "--commit", action="store_true", help="Write the import (default: dry run)."
        )
        parser.add_argument(
            "--update",
            action="store_true",
            help=(
                "Replace services whose manifest has changed in core since they "
                "were imported. Edits made in arches-iiif to those services are lost."
            ),
        )
        parser.add_argument(
            "--manifest",
            action="append",
            dest="globalids",
            metavar="GLOBALID",
            help="Import only this manifest (repeatable).",
        )
        parser.add_argument(
            "--language",
            help="Language of plain-text labels (default: the site's LANGUAGE_CODE).",
        )

    def handle(self, *args, **options):
        rows = None
        if options["globalids"]:
            rows = list(IIIFManifest.objects.filter(globalid__in=options["globalids"]))
            missing = set(options["globalids"]) - {str(row.globalid) for row in rows}
            if missing:
                raise CommandError(
                    "No core manifest with globalid " + ", ".join(sorted(missing))
                )

        reports = import_manifests(
            rows,
            commit=options["commit"],
            update=options["update"],
            language=options["language"],
        )

        for report in reports:
            self.stdout.write(
                f"{report.status:<16} {report.core_id}  {report.label}  "
                f"({report.images} images, {report.sections} sections)"
            )
            for warning in report.warnings:
                self.stdout.write(f"    - {warning}")

        counts = {}
        for report in reports:
            counts[report.status] = counts.get(report.status, 0) + 1
        summary = ", ".join(f"{count} {status}" for status, count in counts.items())
        self.stdout.write(summary or "No core manifests found.")
        if not options["commit"]:
            self.stdout.write(
                self.style.WARNING("Dry run: nothing was written. Use --commit.")
            )
        elif counts.get(Status.CHANGED):
            self.stdout.write(
                self.style.WARNING(
                    "Some manifests changed in core since they were imported; "
                    "use --update to replace them."
                )
            )

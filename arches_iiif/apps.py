from django.apps import AppConfig


class ArchesIiifConfig(AppConfig):
    name = "arches_iiif"
    is_arches_application = True

    def ready(self):
        from arches_iiif import signals  # noqa: F401 (connects the receivers)

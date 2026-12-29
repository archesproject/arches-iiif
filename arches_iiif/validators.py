"""Validators for IIIF-shaped JSON stored on the models."""

from django.core.exceptions import ValidationError
from django.utils.translation import gettext_lazy as _

# Behaviors allowed on manifests, canvases and ranges (IIIF Presentation 3,
# section 3.3). Which ones the editor offers at each level is a UI concern.
KNOWN_BEHAVIORS = {
    "auto-advance",
    "no-auto-advance",
    "repeat",
    "no-repeat",
    "unordered",
    "individuals",
    "continuous",
    "paged",
    "facing-pages",
    "non-paged",
    "sequence",
    "thumbnail-nav",
    "no-nav",
}


def validate_language_map(value):
    """A IIIF language map: {"en": ["Title"], "none": ["42"]}.

    "none" is IIIF's key for values that have no language, such as numbers.
    """
    if not isinstance(value, dict):
        raise ValidationError(_("Expected a language map (an object)."))
    for language, strings in value.items():
        if not isinstance(language, str) or not language:
            raise ValidationError(_("Language codes must be non-empty strings."))
        if not isinstance(strings, list) or not all(
            isinstance(string, str) for string in strings
        ):
            raise ValidationError(
                _("Each language must have a list of strings (%(language)s).")
                % {"language": language}
            )


def validate_required_statement(value):
    """IIIF requiredStatement: {"label": <language map>, "value": <language map>}."""
    if value is None:
        return
    if not isinstance(value, dict) or set(value) != {"label", "value"}:
        raise ValidationError(_("Expected an object with a label and a value."))
    validate_language_map(value["label"])
    validate_language_map(value["value"])


def validate_behaviors(value):
    if not isinstance(value, list) or not all(isinstance(item, str) for item in value):
        raise ValidationError(_("Expected a list of behavior names."))
    unknown = set(value) - KNOWN_BEHAVIORS
    if unknown:
        raise ValidationError(
            _("Unknown behaviors: %(names)s.") % {"names": ", ".join(sorted(unknown))}
        )

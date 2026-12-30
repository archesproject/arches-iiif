"""Who provides a service's images: IIIF's `provider`, a list of Agents.

A service's own provider is kept as the Agents it was given, so an imported
logo or seeAlso stays. A service without one gets the site's default, from
the ARCHES_IIIF_PROVIDER setting:

    ARCHES_IIIF_PROVIDER = {
        "name": "Example Museum",  # or a language map: {"en": ["…"]}
        "homepage": "https://museum.example.org",  # optional
    }
"""

import copy
from urllib.parse import urlsplit

from django.conf import settings
from django.core.exceptions import ValidationError
from django.utils.translation import gettext as _

from arches_iiif.validators import validate_language_map

WEB_SCHEMES = ("http", "https")


def is_web_address(value):
    return isinstance(value, str) and (
        urlsplit(value).scheme in WEB_SCHEMES and bool(urlsplit(value).netloc)
    )


def site_provider():
    """The site's default provider as a list of one Agent, or None.

    The Agent has no id: manifests give it one (with_ids()). A setting
    without a name is ignored."""
    configured = getattr(settings, "ARCHES_IIIF_PROVIDER", None) or {}
    name = configured.get("name")
    if isinstance(name, str):
        name = {"none": [name]} if name.strip() else None
    if not name:
        return None
    agent = {"type": "Agent", "label": name}
    homepage = configured.get("homepage")
    if is_web_address(homepage):
        agent["homepage"] = [
            {
                "id": homepage,
                "type": "Text",
                "label": name,
                "format": "text/html",
            }
        ]
    return [agent]


def provider_of(service):
    """The provider a service's manifest names: its own, else the site's."""
    return service.provider or site_provider()


def with_ids(agents, base_url):
    """The agents, each with an id. An Agent needs one, so those without
    are named after the manifest: <base_url>/provider, /provider/2, …"""
    named = copy.deepcopy(agents)
    for number, agent in enumerate(named, start=1):
        if not agent.get("id"):
            suffix = "" if number == 1 else f"/{number}"
            agent["id"] = f"{base_url}/provider{suffix}"
    return named


def validate_provider(value):
    """A list of IIIF Agents, each with a label; homepages must be web
    addresses. Other properties, such as a logo, are kept as they are."""
    if value is None:
        return
    if not isinstance(value, list) or not value:
        raise ValidationError(_("Provider must be a list of agents, or null."))
    for agent in value:
        if not isinstance(agent, dict) or agent.get("type", "Agent") != "Agent":
            raise ValidationError(_("Each provider must be an Agent."))
        validate_language_map(agent.get("label"))
        if not agent.get("label"):
            raise ValidationError(_("Each provider needs a name."))
        homepages = agent.get("homepage", [])
        if not isinstance(homepages, list) or not all(
            isinstance(page, dict) and is_web_address(page.get("id"))
            for page in homepages
        ):
            raise ValidationError(
                _("A provider's homepage must be a web address (http or https).")
            )

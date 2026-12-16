"""Messages in the language of the request, or of the system for the command line.

Source texts are English and double as message ids: ``_t("Photo not found.")``, with placeholders in braces:
``_t("{name}: …", name=name)``. Plurals: ``_tn("{n} photo", "{n} photos", n)``. ``_N("…")`` only marks a text
for translation; it is translated later with ``_t(value)``.

Translations are gettext PO files, ``calendear/locales/<lang>.po`` (template ``service.pot``), read at import.
``node tools/i18n.cjs extract`` updates template and PO files after texts change in the code. The language is set
per request (``Accept-Language``, by a middleware) or, for the command line, from the system language.
"""

from __future__ import annotations

import contextvars
import gettext
import locale
import os
import pathlib
import re
from typing import Callable

SOURCE = "en"
LOCALES = pathlib.Path(__file__).with_name("locales")
# Windows reports locale names such as "German_Germany"
_WINDOWS_NAMES = {"english": "en", "german": "de", "french": "fr", "italian": "it", "finnish": "fi", "portuguese": "pt"}
_UNESCAPE = {"n": "\n", "t": "\t", '"': '"', "\\": "\\"}


def _unquote(s: str) -> str:
    return re.sub(r'\\(.)', lambda m: _UNESCAPE.get(m.group(1), m.group(1)), s.strip()[1:-1])


def read_po(path: pathlib.Path) -> tuple[dict[str, str | list[str]], Callable[[int], int]]:
    """Translated entries of a PO file (msgctxt + "\\x04" + msgid as key) and its plural rule."""
    msgs: dict[str, str | list[str]] = {}
    plural: Callable[[int], int] = lambda n: int(n != 1)
    for block in re.split(r"\n\s*\n", path.read_text(encoding="utf-8")):
        fields: dict[str, str] = {}
        field, fuzzy = None, False
        for line in block.splitlines():
            line = line.strip()
            if line.startswith("#"):
                fuzzy = fuzzy or (line.startswith("#,") and "fuzzy" in line)
                continue
            m = re.match(r'(msgctxt|msgid_plural|msgid|msgstr(?:\[\d+\])?)\s+(".*")$', line)
            if m:
                field = m.group(1)
                fields[field] = _unquote(m.group(2))
            elif line.startswith('"') and field:
                fields[field] += _unquote(line)
        if "msgid" not in fields:
            continue
        if fields["msgid"] == "":
            rule = re.search(r"plural=([^;]+)", fields.get("msgstr", ""))
            if rule:
                plural = gettext.c2py(rule.group(1).strip())
            continue
        key = fields["msgctxt"] + "\x04" + fields["msgid"] if "msgctxt" in fields else fields["msgid"]
        if "msgid_plural" in fields:
            forms = [fields[k] for k in sorted((k for k in fields if k.startswith("msgstr[")), key=lambda k: int(k[7:-1]))]
            if forms and all(forms) and not fuzzy:
                msgs[key] = forms
        elif fields.get("msgstr") and not fuzzy:
            msgs[key] = fields["msgstr"]
    return msgs, plural


def _tag(stem: str) -> str:
    """File name to language tag: "pt_BR" → "pt-BR"."""
    return stem.replace("_", "-")


CATALOGS = {_tag(p.stem): read_po(p) for p in sorted(LOCALES.glob("*.po"))}
LANGS = [SOURCE, *CATALOGS]

_lang: contextvars.ContextVar[str] = contextvars.ContextVar("calendear_lang", default=SOURCE)


def pick(header_or_locale: str | None) -> str:
    """Best available language for "fr-FR,fr;q=0.9,en;q=0.8", "pt_BR.UTF-8" or "German_Germany"; else English."""
    by_tag = {l.lower(): l for l in LANGS}
    by_base: dict[str, str] = {}
    for l in LANGS:
        by_base.setdefault(l.split("-")[0].lower(), l)
    for part in (header_or_locale or "").replace("_", "-").split(","):
        tag = part.split(";")[0].split(".")[0].strip().lower()
        base = _WINDOWS_NAMES.get(tag.split("-")[0], tag.split("-")[0])
        if tag in by_tag:
            return by_tag[tag]
        if base in by_base:
            return by_base[base]
    return SOURCE


def system_lang() -> str:
    for var in ("LC_ALL", "LC_MESSAGES", "LANG", "LANGUAGE"):
        if os.environ.get(var):
            return pick(os.environ[var])
    try:
        return pick(locale.getlocale()[0])
    except ValueError:
        return SOURCE


def set_lang(lang: str) -> contextvars.Token:
    return _lang.set(lang if lang in LANGS else SOURCE)


def current() -> str:
    return _lang.get()


def _N(text: str) -> str:
    """Marks a text for translation without translating it."""
    return text


def _t(text: str, **kw) -> str:
    cat = CATALOGS.get(_lang.get())
    s = cat[0].get(text, text) if cat else text
    if not isinstance(s, str):
        s = s[0]
    return s.format(**kw) if kw else s


def _tn(singular: str, plural: str, n: int, **kw) -> str:
    kw.setdefault("n", n)
    cat = CATALOGS.get(_lang.get())
    forms = cat[0].get(singular) if cat else None
    if isinstance(forms, list):
        s = forms[min(cat[1](n), len(forms) - 1)]
    else:
        s = singular if n == 1 else plural
    return s.format(**kw)

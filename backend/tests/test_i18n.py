import glob
import os
import re

import pytest

from calendear import i18n
from calendear.i18n import LOCALES, _t, _tn, pick, read_po, set_lang

SRC = os.path.join(os.path.dirname(__file__), "..", "calendear")
MSGID = re.compile(r'^msgid "((?:[^"\\]|\\.)*)"\n', re.M)


@pytest.fixture(autouse=True)
def english():
    token = set_lang("en")
    yield
    i18n._lang.reset(token)


def _in_code():
    keys = set()
    for path in glob.glob(os.path.join(SRC, "**", "*.py"), recursive=True):
        if not path.endswith("i18n.py"):
            with open(path, encoding="utf-8") as fh:
                keys.update(m.group(1) for m in re.finditer(r'(?<![\w.])(?:_t|_N|_tn)\(\s*"((?:[^"\\]|\\.)*)"', fh.read()))
    return keys


def test_template_lists_every_text_of_the_code():
    pot = (LOCALES / "service.pot").read_text(encoding="utf-8")
    in_pot = {m.group(1) for m in MSGID.finditer(pot)} - {""}
    assert sorted(_in_code() - in_pot) == [], "run: node tools/i18n.cjs extract"
    assert sorted(in_pot - _in_code()) == []


def test_german_is_complete_and_keeps_placeholders():
    msgs, _ = read_po(LOCALES / "de.po")
    assert sorted(k for k in _in_code() if k not in msgs) == []
    for k, v in msgs.items():
        for form in v if isinstance(v, list) else [v]:
            assert set(re.findall(r"\{\w+\}", form)) <= set(re.findall(r"\{\w+\}", k)), k


def test_language_choice():
    assert pick("de-DE,de;q=0.9,en;q=0.8") == "de" and pick("en-GB") == "en" and pick("fr-FR,de;q=0.5") == "fr"
    assert pick("nl-NL,de;q=0.5") == "de"                          # Dutch has no catalog: German is the next choice
    assert pick("pt_BR.UTF-8") == "pt-BR" and pick("es-MX") == "es"
    assert pick(None) == "en" and pick("de_DE.UTF-8") == "de" and pick("xx") == "en"
    set_lang("de")
    assert _t("Photo not found.") == "Foto nicht gefunden."
    set_lang("xx")                                                   # unknown: English
    assert _t("{name}: not a supported image format (JPEG, PNG, WebP, TIFF, GIF).", name="a.pdf").startswith("a.pdf: not a supported")


def test_plurals(tmp_path, monkeypatch):
    assert _tn("{n} photo", "{n} photos", 1) == "1 photo" and _tn("{n} photo", "{n} photos", 0) == "0 photos"
    po = tmp_path / "fr.po"
    po.write_text('msgid ""\nmsgstr ""\n"Plural-Forms: nplurals=2; plural=(n > 1);\\n"\n\n'
                  'msgid "{n} photo"\nmsgid_plural "{n} photos"\nmsgstr[0] "{n} photo"\nmsgstr[1] "{n} photos"\n\n'
                  '#, fuzzy\nmsgid "Photo not found."\nmsgstr "Photo introuvable."\n\n'
                  'msgctxt "month"\nmsgid "May"\nmsgstr "mai"\n', encoding="utf-8")
    msgs, plural = read_po(po)
    assert "Photo not found." not in msgs                            # fuzzy translations are not used
    assert msgs["month\x04May"] == "mai"
    monkeypatch.setitem(i18n.CATALOGS, "fr", (msgs, plural))
    monkeypatch.setattr(i18n, "LANGS", [*i18n.LANGS, "fr"])
    set_lang("fr")
    assert _tn("{n} photo", "{n} photos", 0) == "0 photo" and _tn("{n} photo", "{n} photos", 2) == "2 photos"

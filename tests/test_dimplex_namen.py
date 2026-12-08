"""Zusammenspiel mit der Integration „Dimplex Wärmepumpe“ (Schlüssel statt Text)."""

import importlib.util
from pathlib import Path
import sys

_PATH = Path(__file__).parents[1] / "custom_components" / "energy_hub" / "logic.py"
_SPEC = importlib.util.spec_from_file_location("energy_hub_logic_namen", _PATH)
logic = importlib.util.module_from_spec(_SPEC)
sys.modules[_SPEC.name] = logic
_SPEC.loader.exec_module(logic)
is_hot_water, lock_values, match_option = logic.is_hot_water, logic.lock_values, logic.match_option

KEYS = ["hardware_input", "normal", "boost", "setback", "strong_boost"]
TEXT = [
    "Hardware-Eingang",
    "Normalbetrieb (gelb)",
    "Verstärkter Betrieb (grün)",
    "Abgesenkter Betrieb (rot)",
    "Verstärkt Stufe 3 (dunkelgrün)",
]


def test_alte_einstellung_findet_neue_schluessel():
    assert match_option("Normalbetrieb (gelb)", KEYS) == "normal"
    assert match_option("Verstärkter Betrieb (grün)", KEYS) == "boost"
    assert match_option("Verstärkt Stufe 3 (dunkelgrün)", KEYS) == "strong_boost"
    assert match_option("Abgesenkter Betrieb (rot)", KEYS) == "setback"


def test_neue_schluessel_finden_alten_text():
    assert match_option("boost", TEXT) == "Verstärkter Betrieb (grün)"


def test_woertlich_und_unbekannt():
    assert match_option("normal", KEYS) == "normal"
    assert match_option("Anheben", KEYS) == "Anheben"


def test_sperre_regenerativ_auch_als_schluessel():
    assert lock_values("Regenerativ") == {"regenerativ", "regenerative"}
    assert "regenerative" in lock_values("Regenerativ, EVU-Sperre")


def test_warmwasser_als_text_und_schluessel():
    assert is_hot_water("Warmwasser")
    assert is_hot_water("hot_water")
    assert not is_hot_water("heating")

"""Study area and coordinate frame for the Kota Lama Semarang pilot."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / "reality" / "data" / "raw"
OUT = ROOT / "reality" / "data" / "processed"
BLEND = ROOT / "reality" / "blender"
PUBLIC = ROOT / "public" / "reality"

# west, south, east, north (WGS84)
BBOX = (110.4238, -6.9712, 110.4312, -6.9657)
CRS_GEO = "EPSG:4326"
CRS_PROJ = "EPSG:32749"  # WGS84 / UTM 49S (zone 49 covers 108E-114E)
VERTICAL_DATUM = "EGM2008 orthometric height (Copernicus GLO-30)"
OVERTURE_RELEASE = "2026-12-16.0"
ACCESSED = "2026-12-31"
USER_AGENT = "TimeLayersResearch/0.2 (+https://github.com/HusniFadhilah/time-layers)"

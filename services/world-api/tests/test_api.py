import os
import pytest
from fastapi.testclient import TestClient
from main import app
pytestmark = pytest.mark.skipif("DATABASE_URL" not in os.environ, reason="needs a PostGIS database with the Semarang region loaded")
@pytest.fixture(scope="module")
def api():
    with TestClient(app) as c: yield c
def test_health(api): assert api.get("/health").json()["ok"]
def test_region_and_quality(api): assert api.get("/regions").json()[0]["id"] == "semarang"; assert api.get("/regions/semarang/quality").json()["horizontal_alignment"]["blocks"] > 10; assert api.get("/regions/x/quality").status_code == 404
def test_buildings(api):
    f = api.get("/buildings", params={"bbox": "110.4095,-6.985,110.4115,-6.983"}).json()["features"]; assert any(x["properties"]["name"] == "Lawang Sewu" for x in f); assert api.get("/buildings", params={"bbox": "1,2,3"}).status_code == 422; assert api.get("/buildings", params={"bbox": "100,-10,120,0"}).status_code == 422
def test_growth(api): g = api.get("/growth", params={"region": "semarang"}).json(); assert [r["year"] for r in g] == list(range(2016, 2024)); assert g[0]["buildings"] > 100000
def test_workspace_isolation(api):
    a, b = ({"Authorization": f"Bearer {api.post('/workspaces').json()['token']}"} for _ in range(2)); assert api.get("/notes").status_code == 401
    n = api.post("/notes", headers=a, json={"text": "hello", "lon": 110.4, "lat": -7}).json(); assert len(api.get("/notes", headers=a).json()) == 1; assert api.get("/notes", headers=b).json() == []; assert api.delete(f"/notes/{n['id']}", headers=b).status_code == 404; assert api.delete(f"/notes/{n['id']}", headers=a).status_code == 204
    assert api.post("/bookmarks", headers=a, json={"name": "x", "cam": {"lon": 999, "lat": 0, "height": 1, "heading": 0, "pitch": 0}}).status_code == 422
def test_usage_limit(api, monkeypatch):
    monkeypatch.setenv("LIMIT_DEMO", "3"); h = {"Authorization": f"Bearer {api.post('/workspaces').json()['token']}"}; r = [api.post("/usage/demo", headers=h).status_code for _ in range(5)]; assert r.count(429) >= 2; assert api.post("/usage/other", headers=h).status_code == 404

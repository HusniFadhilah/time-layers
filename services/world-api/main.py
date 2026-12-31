"""Optional REALWORLD 3D service: spatial queries on processed regions, shared bookmarks and notes, provider usage limits."""
import hashlib, json, os, secrets, uuid
from contextlib import asynccontextmanager
from fastapi import Depends, FastAPI, Header, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

pool = ConnectionPool(os.environ.get("DATABASE_URL", "postgresql://realworld:realworld@localhost:5432/realworld"), open=False, kwargs={"row_factory": dict_row}, min_size=1, max_size=8)


@asynccontextmanager
async def life(_: FastAPI):
    pool.open(); yield; pool.close()


app = FastAPI(title="REALWORLD 3D API", version="1.0.0", lifespan=life)
app.add_middleware(CORSMiddleware, allow_origins=[o for o in os.environ.get("ALLOWED_ORIGINS", "http://localhost:3000").split(",") if o], allow_methods=["GET", "POST", "DELETE"], allow_headers=["Authorization", "Content-Type"])


def db():
    with pool.connection() as c: yield c


class Camera(BaseModel):
    lon: float = Field(ge=-180, le=180); lat: float = Field(ge=-90, le=90); height: float = Field(ge=-500, le=5e7); heading: float; pitch: float
class BookmarkIn(BaseModel):
    name: str = Field(min_length=1, max_length=120); cam: Camera
class NoteIn(BaseModel):
    text: str = Field(min_length=1, max_length=1000); lon: float = Field(ge=-180, le=180); lat: float = Field(ge=-90, le=90); height: float = 0


def workspace(authorization: str = Header(""), c=Depends(db)) -> uuid.UUID:
    """Bearer token is '<workspace id>.<secret>'. Only a hash of the secret is stored."""
    try: wid, sec = authorization.removeprefix("Bearer ").split("."); wid = uuid.UUID(wid)
    except ValueError: raise HTTPException(401, "Missing or malformed token")
    r = c.execute("SELECT token_hash FROM workspace WHERE id = %s", (wid,)).fetchone()
    if not r or not secrets.compare_digest(r["token_hash"], hashlib.sha256(sec.encode()).hexdigest()): raise HTTPException(401, "Unknown token")
    return wid


@app.get("/health")
def health(c=Depends(db)): return {"ok": True, "postgis": c.execute("SELECT postgis_lib_version() v").fetchone()["v"]}


@app.get("/regions")
def regions(c=Depends(db)): return c.execute("SELECT id, name, overture_release, fetched, ARRAY[ST_XMin(bbox), ST_YMin(bbox), ST_XMax(bbox), ST_YMax(bbox)] AS bbox FROM region ORDER BY name").fetchall()


@app.get("/regions/{rid}/quality")
def quality(rid: str, c=Depends(db)):
    r = c.execute("SELECT quality FROM region WHERE id = %s", (rid,)).fetchone()
    if not r: raise HTTPException(404, "Unknown region")
    return r["quality"]


@app.get("/buildings")
def buildings(bbox: str = Query(description="west,south,east,north"), year: int | None = None, limit: int = Query(2000, ge=1, le=10000), c=Depends(db)):
    try: w, s, e, n = map(float, bbox.split(","))
    except ValueError: raise HTTPException(422, "bbox needs four numbers")
    if not (w < e and s < n and e - w < .2 and n - s < .2): raise HTTPException(422, "bbox is empty or larger than 0.2 degrees")
    rows = c.execute("""SELECT id, name, class, height_m, height_source, footprint_source, first_detected, ST_AsGeoJSON(geom, 7)::json AS g FROM building
        WHERE geom && ST_MakeEnvelope(%s, %s, %s, %s, 4326) AND (%s::int IS NULL OR (first_detected > 0 AND first_detected <= %s)) LIMIT %s""", (w, s, e, n, year, year, limit)).fetchall()
    return {"type": "FeatureCollection", "features": [{"type": "Feature", "id": r["id"], "geometry": r.pop("g"), "properties": r} for r in rows]}


@app.get("/growth")
def growth(region: str, bbox: str | None = None, c=Depends(db)):
    env = None
    if bbox:
        try: env = tuple(map(float, bbox.split(","))); assert len(env) == 4
        except (ValueError, AssertionError): raise HTTPException(422, "bbox needs four numbers")
    q = "SELECT first_detected AS year, count(*) AS buildings, round(sum(ST_Area(geom::geography))::numeric) AS footprint_m2 FROM building WHERE region_id = %s AND first_detected > 0"
    if env: q += " AND geom && ST_MakeEnvelope(%s, %s, %s, %s, 4326)"
    return c.execute(q + " GROUP BY 1 ORDER BY 1", (region, *(env or ()))).fetchall()


@app.post("/workspaces", status_code=201)
def create_workspace(c=Depends(db)):
    wid, sec = uuid.uuid4(), secrets.token_urlsafe(24); c.execute("INSERT INTO workspace (id, token_hash) VALUES (%s, %s)", (wid, hashlib.sha256(sec.encode()).hexdigest())); return {"token": f"{wid}.{sec}"}


@app.get("/bookmarks")
def list_bookmarks(w=Depends(workspace), c=Depends(db)): return c.execute("SELECT id, name, camera AS cam, created FROM bookmark WHERE workspace_id = %s ORDER BY created DESC", (w,)).fetchall()


@app.post("/bookmarks", status_code=201)
def add_bookmark(b: BookmarkIn, w=Depends(workspace), c=Depends(db)): return c.execute("INSERT INTO bookmark (id, workspace_id, name, camera, geom) VALUES (%s, %s, %s, %s, ST_SetSRID(ST_MakePoint(%s, %s, %s), 4326)) RETURNING id, name, camera AS cam, created", (uuid.uuid4(), w, b.name, json.dumps(b.cam.model_dump()), b.cam.lon, b.cam.lat, b.cam.height)).fetchone()


@app.get("/notes")
def list_notes(w=Depends(workspace), c=Depends(db)): return c.execute("SELECT id, body AS text, ST_X(geom) lon, ST_Y(geom) lat, ST_Z(geom) height, created FROM annotation WHERE workspace_id = %s ORDER BY created DESC", (w,)).fetchall()


@app.post("/notes", status_code=201)
def add_note(n: NoteIn, w=Depends(workspace), c=Depends(db)): return c.execute("INSERT INTO annotation (id, workspace_id, body, geom) VALUES (%s, %s, %s, ST_SetSRID(ST_MakePoint(%s, %s, %s), 4326)) RETURNING id, body AS text, created", (uuid.uuid4(), w, n.text, n.lon, n.lat, n.height)).fetchone()


@app.delete("/{kind}/{iid}", status_code=204)
def remove(kind: str, iid: uuid.UUID, w=Depends(workspace), c=Depends(db)):
    t = {"bookmarks": "bookmark", "notes": "annotation"}.get(kind)
    if not t: raise HTTPException(404)
    if not c.execute(f"DELETE FROM {t} WHERE id = %s AND workspace_id = %s", (iid, w)).rowcount: raise HTTPException(404, "Not found")


@app.post("/usage/{provider}")
def use(provider: str, n: int = Query(1, ge=1, le=10000), w=Depends(workspace), c=Depends(db)):
    """Counts provider requests and refuses once the daily limit is reached (billing protection)."""
    lim = int(os.environ.get(f"LIMIT_{provider.upper()}", "0")) if provider.isalnum() else 0
    if not lim: raise HTTPException(404, "No limit is configured for this provider")
    r = c.execute("""INSERT INTO provider_usage (provider, requests, daily_limit) VALUES (%s, %s, %s) ON CONFLICT (day, provider) DO UPDATE SET requests = provider_usage.requests + EXCLUDED.requests, daily_limit = EXCLUDED.daily_limit
        WHERE provider_usage.requests + EXCLUDED.requests <= EXCLUDED.daily_limit RETURNING requests, daily_limit""", (provider, n, lim)).fetchone()
    if not r or r["requests"] > lim: raise HTTPException(429, "Daily limit reached")
    return r

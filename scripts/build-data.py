"""Builds src/data/{sources,features,events,places}.json from curated research notes.

Every statement here carries the ids of the sources it came from. Coordinates come from
OpenStreetMap (B) where an object exists, otherwise they are approximations (D) with a stated radius.
"""
import json, pathlib

ROOT = pathlib.Path(__file__).resolve().parents[1]
ACC = "2026-12-31"
def L(en, id_): return {"en": en, "id": id_}
def Y(y, p="year", date=None): 
    d = {"year": y, "precision": p}
    if date: d["date"] = date
    return d

sources = []
def src(id_, title, url, creator, kind, license_, coverage, limits, date="continuously edited", attribution=None):
    sources.append({"id": id_, "title": title, "url": url, "creator": creator, "date": date, "license": license_,
                    "attribution": attribution or f"{title} — {creator}", "coverage": coverage, "accessed": ACC,
                    "limitations": limits, "kind": kind})

def wp(id_, title, slug, rev, coverage, lang="id"):
    src(id_, f"Wikipedia ({lang}): {title}", f"https://{lang}.wikipedia.org/w/index.php?title={slug}&oldid={rev}" if rev else f"https://{lang}.wikipedia.org/wiki/{slug}",
        "Wikipedia contributors", "reference", "CC BY-SA 4.0", coverage, "Tertiary source; facts were not checked against primary documents. Only facts (not text) are reused.")

wp("wp-lawang", "Lawang Sewu", "Lawang_Sewu", 29935260, "Lawang Sewu, Semarang, 1904-present")
wp("wp-kotalama", "Kota Lama Semarang", "Kota_Lama_Semarang", 30137010, "Semarang Old Town, 1678-present")
wp("wp-tugumuda", "Tugu Muda", "Tugu_Muda", 30001870, "Tugu Muda monument, 1945-present")
wp("wp-simpanglima", "Simpang Lima Semarang", "Simpang_Lima_Semarang", 30022585, "Simpang Lima square, 1969-present")
wp("wp-tawang", "Stasiun Semarang Tawang", "Stasiun_Semarang_Tawang", 30343142, "Tawang station, 1911-present")
wp("wp-nis", "Stasiun Samarang NIS", "Stasiun_Samarang_NIS", 30279849, "First Semarang station, 1864-1914")
wp("wp-jurnatan", "Stasiun Samarang SJS (Jurnatan)", "Stasiun_Samarang_SJS", 29308021, "Jurnatan tram station, 1882-1980s")
wp("wp-blenduk", "GPIB Immanuel Semarang", "GPIB_Immanuel_Semarang", 29965119, "Blenduk Church, 1753-present")
src("scs-pendrikan", "Stasiun Semarang SCS (Pendrikan), encyclopedia mirror", "https://p2k.stekom.ac.id/ensiklopedia/Stasiun_Semarang_SCS", "Ensiklopedia STEKOM (Wikipedia mirror)", "reference", "CC BY-SA", "Pendrikan station, 1897-1914", "Mirror of a tertiary article; gives no coordinates.")
src("tirto-kemijen", "Jejak stasiun pertama di Indonesia", "https://tirto.id/jejak-stasiun-pertama-di-indonesia-ctRE", "Tirto.id", "reference", "All rights reserved (facts cited only)", "First Semarang station", "Journalism.")
src("amerta-vijfhoek", "Mencari jejak benteng 'De Vijfhoek' di Kota Lama Semarang melalui pendekatan sejarah", "https://ejournal.brin.go.id/amerta/article/view/3937", "Krisprantono, AMERTA 27(1)", "scholarly", "Publisher terms (cited only)", "VOC fort in Semarang", "Only the bibliographic record was consulted, not the full text.")
src("jp-fortress", "Dutch fortress foundations found in Kota Lama area (2014)", "https://www.thejakartapost.com/news/2014/09/12/dutch-fortress-foundations-found-kota-lama-area.html", "The Jakarta Post", "reference", "All rights reserved (facts cited only)", "Fort remains, Semarang", "Journalism; dates differ from other accounts.")
src("gnfi-vijfhoek", "Melacak benteng buatan Belanda di Kota Lama", "https://www.goodnewsfromindonesia.id/indonesiana/sejarah/melacak-benteng-buatan-belanda-yang-pernah-lindungi-warga-semarang-puing-puingnya-berserak-di-kota-lama", "Good News From Indonesia", "reference", "All rights reserved (facts cited only)", "Fort Vijfhoek", "Journalism citing an archaeology agency; not verified.")
src("unnes-rail", "Perkembangan perkeretaapian pada masa kolonial di Semarang 1867-1901", "https://journal.unnes.ac.id/sju/jih/article/view/7329/5075", "Yusi Ratnawati, Universitas Negeri Semarang", "scholarly", "Publisher terms (cited only)", "Semarang railways", "Excerpt consulted.")
src("undip-alun", "Sejarah dan alih fungsi Alun-alun Semarang (thesis)", "https://eprints2.undip.ac.id/id/eprint/4078/1/Raden%20Welling%20Praheningtyo.pdf", "R. W. Praheningtyo, Universitas Diponegoro", "scholarly", "Repository terms (cited only)", "Semarang alun-alun, conversion 1976-1978", "Only the table of contents was consulted.")
wp("wp-tugu-yk", "Tugu Yogyakarta", "Tugu_Yogyakarta", None, "Tugu monument, 1755-present", "en")
src("jogja-tugu", "Tugu Golong-Gilig (official tourism page)", "https://visitingjogja.jogjaprov.go.id/en/?p=17767", "Dinas Pariwisata DIY", "official", "All rights reserved (facts cited only)", "Tugu monument 1755-1889", "Tourism summary.")
src("antara-tugu", "Tugu Jogja, lebih dari sekadar landmark", "https://jogja.antaranews.com/berita/744629/tugu-jogja-lebih-dari-sekadar-landmark", "ANTARA News", "reference", "All rights reserved (facts cited only)", "Tugu height and form", "Journalism.")
wp("wp-vredeburg", "Fort Vredeburg Museum", "Fort_Vredeburg_Museum", None, "Fort Vredeburg, 1760-present", "en")
wp("wp-yogya", "Yogyakarta", "Yogyakarta", None, "City history", "en")
wp("wp-st-tugu", "Yogyakarta railway station", "Yogyakarta_railway_station", None, "Tugu station, 1887-present", "en")
wp("wp-st-lpn", "Lempuyangan railway station", "Lempuyangan_railway_station", None, "Lempuyangan station, 1872-present", "en")
src("indotravel-yk", "Tempat bersejarah di Yogyakarta", "https://www.indonesia.travel/gb-en/travel-ideas/heritage/tempat-bersejarah-di-yogyakarta/", "Indonesia.travel (Ministry of Tourism)", "official", "All rights reserved (facts cited only)", "Keraton, Taman Sari", "Tourism summary.")
wp("wp-amsterdam", "Amsterdam Gate, Jakarta", "Amsterdam_Gate,_Jakarta", None, "Amsterdam Gate, 17th century-1950", "en")
wp("wp-kotatua", "Kota Tua Jakarta", "Kota_Tua", None, "Jakarta Old Town", "en")
wp("wp-castle", "Batavia Castle", "Batavia_Castle", None, "Batavia Castle, demolished 1809", "en")
wp("wp-harmonie", "Harmony Society, Batavia", "Harmony_Society,_Batavia", None, "Harmonie building, 1810s-1985", "en")
wp("wp-colonial", "Colonial architecture in Jakarta", "Colonial_buildings_in_Jakarta", None, "Coordinates and dates of Batavia structures", "en")
wp("wp-museum", "Jakarta History Museum", "Jakarta_History_Museum", None, "City Hall, 1710-present", "en")
wp("wp-jkt-timeline", "Timeline of Jakarta", "Timeline_of_Jakarta", None, "Jakarta chronology", "en")
src("jp-halls", "Halls of Time (2023)", "https://www.thejakartapost.com/longform/2023/07/12/halls-of-time", "The Jakarta Post", "reference", "All rights reserved (facts cited only)", "Jakarta Kota station", "Journalism.")
src("indotravel-jkt", "Old Batavia", "https://www.indonesia.travel/id/id/destinasi/java/dki-jakarta/old-batavia", "Indonesia.travel (Ministry of Tourism)", "official", "All rights reserved (facts cited only)", "Sion Church, Old Batavia", "Tourism summary.")
src("osm", "OpenStreetMap", "https://www.openstreetmap.org/copyright", "OpenStreetMap contributors", "dataset", "ODbL 1.0", "Present-day footprints, roads, water, place positions", "Describes the present only; completeness varies.", attribution="© OpenStreetMap contributors")
src("openfreemap", "OpenFreeMap vector tiles and styles", "https://openfreemap.org/", "OpenFreeMap; OpenMapTiles schema", "dataset", "Free public instance; data ODbL", "Global basemap", "Third-party service; may be unavailable.", attribution="OpenFreeMap © OpenMapTiles Data from OpenStreetMap")
src("landsat", "Landsat Collection 2 Level-2 Surface Reflectance", "https://www.usgs.gov/landsat-missions", "U.S. Geological Survey, via Microsoft Planetary Computer", "dataset", "Public domain", "1990-2026, three city windows", "30 m pixels; composites mix dates within a period.", "1990-2026", "Landsat data courtesy of the U.S. Geological Survey")
src("worldcover", "ESA WorldCover 10 m 2021 v200", "https://esa-worldcover.org/", "ESA WorldCover consortium", "dataset", "CC BY 4.0", "Training and comparison reference, 2021", "A model product, not field truth.", "2021", "© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium")
src("terrain", "AWS Terrain Tiles (Terrarium)", "https://registry.opendata.aws/terrain-tiles/", "Mapzen / Linux Foundation; SRTM and other DEMs", "dataset", "Open; attribution per underlying DEM", "Elevation for the three city windows", "Surface model with metre-scale error; ignores land subsidence since 2000.", "c. 2000 (SRTM)", "Terrain Tiles: SRTM courtesy of USGS")

features = []
def feat(id_, city, name, type_, lonlat, unc, geo, rec, kind, start, end, last, status, func, desc, cond, sources_, hist=(), dis=None, recon=None, versions=(), polygon=None):
    geom = polygon or {"type": "Point", "coordinates": [lonlat[0], lonlat[1]]}
    f = {"id": id_, "city": city, "name": name, "historicalNames": list(hist), "type": type_, "geometry": geom, "crs": "EPSG:4326",
         "uncertaintyM": unc, "geometryEvidence": geo, "recordEvidence": rec, "factKind": kind, "start": start, "end": end,
         "lastDocumented": last, "status": status, "function": func, "description": desc, "currentCondition": cond,
         "sources": sources_ + (["osm"] if geo == "B" else []), "assets": [], "versions": list(versions),
         "changeHistory": [{"version": 1, "date": ACC, "note": "Initial record compiled from the listed sources"}]}
    if dis: f["disappearance"] = dis
    if recon: f["reconstruction"] = recon
    features.append(f)

nomi = json.load(open(ROOT / "scripts" / "osm-footprints.json"))
def poly(k): return nomi[k]["geojson"] if k in nomi and nomi[k]["geojson"]["type"] in ("Polygon", "MultiPolygon") else None
def box(w, s, e, n): return {"type": "Polygon", "coordinates": [[[w, s], [e, s], [e, n], [w, n], [w, s]]]}
STANDING = L("Standing", "Masih berdiri")
def env(method_en, method_id, h=None): return {"method": L(method_en, method_id), "heightM": h}
ENVELOPE = env("Simplified envelope; the real plan and height are not known from the sources used.", "Selubung sederhana; denah dan tinggi asli tidak diketahui dari sumber yang dipakai.")

# ---------- Semarang ----------
S = "semarang"
feat("sem-lawang-sewu", S, "Lawang Sewu", "building", (110.41079, -6.98398), 10, "B", "D", "reference", Y(1907), None, 2026, ["visible", "repurposed"],
     L("Colonial-era office complex, now a museum and heritage venue", "Kompleks kantor masa kolonial, kini museum dan cagar budaya"),
     L("Construction began in 1904; building A was finished in 1907 and the rest in 1919. Japanese forces took it over in 1942. Listed as cultural heritage in 1992.", "Pembangunan dimulai 1904; gedung A selesai 1907 dan sisanya 1919. Diambil alih tentara Jepang pada 1942. Ditetapkan sebagai cagar budaya pada 1992."),
     L("Restored; reopened in 2011", "Dipugar; diresmikan kembali pada 2011"), ["wp-lawang"], polygon=poly("lawang-sewu"),
     versions=[{"from": 1907, "to": None, "name": "Lawang Sewu", "note": L("Building A complete, later wings 1919", "Gedung A selesai, sayap lain 1919"), "sources": ["wp-lawang"]}])
feat("sem-blenduk", S, "Gereja Blenduk (GPIB Immanuel)", "worship", (110.42746, -6.96816), 15, "B", "D", "reference", Y(1753), None, 2026, ["visible"],
     L("Protestant church", "Gereja Protestan"),
     L("Founded in 1753 with a joglo-style building, rebuilt in 1787 and renovated again from 1894.", "Didirikan 1753 dengan bangunan bergaya joglo, dibangun kembali 1787 dan direnovasi lagi mulai 1894."),
     STANDING, ["wp-blenduk"], hist=["Koepelkerk"])
feat("sem-tawang", S, "Stasiun Semarang Tawang", "station", (110.42786, -6.96445), 10, "B", "D", "reference", Y(1914, "day", "1914-06-01"), None, 2026, ["visible"],
     L("Main railway station", "Stasiun kereta api utama"),
     L("Built by the Nederlandsch-Indische Spoorweg Maatschappij from April 1911 and opened on 1 June 1914. A polder was built in front of it in 1998 against flooding.", "Dibangun NIS mulai April 1911 dan diresmikan 1 Juni 1914. Polder dibangun di depannya pada 1998 untuk mengatasi banjir."),
     L("In service", "Beroperasi"), ["wp-tawang", "wp-nis"], polygon=poly("tawang"))
feat("sem-poncol", S, "Stasiun Semarang Poncol", "station", (110.41476, -6.97301), 10, "B", "A", "scholarly", Y(1914), None, 2026, ["visible"],
     L("Railway station", "Stasiun kereta api"), L("Completed in 1914; it took over the role of the older Pendrikan station.", "Selesai dibangun 1914; mengambil alih peran Stasiun Pendrikan."),
     L("In service", "Beroperasi"), ["unnes-rail", "scs-pendrikan"], polygon=poly("poncol"))
feat("sem-tugu-muda", S, "Tugu Muda", "monument", (110.40933, -6.98432), 10, "B", "D", "reference", Y(1953, "day", "1953-05-20"), None, 2026, ["visible"],
     L("Independence struggle monument", "Monumen perjuangan kemerdekaan"),
     L("Commemorates the Five-Day Battle of October 1945. A first stone was laid near the alun-alun in 1945; the project stalled and was restarted on the present site in 1951. Inaugurated by President Sukarno.", "Memperingati Pertempuran Lima Hari Oktober 1945. Batu pertama diletakkan dekat alun-alun pada 1945; proyek terbengkalai lalu dimulai lagi di lokasi sekarang pada 1951. Diresmikan Presiden Soekarno."),
     STANDING, ["wp-tugumuda"])
feat("sem-simpang-lima", S, "Simpang Lima (Lapangan Pancasila)", "square", (110.42296, -6.99036), 15, "B", "D", "reference", Y(1969), None, 2026, ["visible"],
     L("Public square serving as the city's alun-alun", "Lapangan publik yang berfungsi sebagai alun-alun kota"),
     L("Proposed by President Sukarno as a new alun-alun after the old one near Kauman was given over to commerce; built in 1969.", "Diusulkan Presiden Soekarno sebagai alun-alun baru setelah alun-alun lama di Kauman beralih fungsi menjadi pusat perbelanjaan; terwujud 1969."),
     L("In use as a public square", "Dipakai sebagai lapangan publik"), ["wp-simpanglima"], hist=["Lapangan Pancasila"], polygon=poly("simpang-lima"))
feat("sem-alun-kauman", S, "Alun-alun Semarang (Kauman)", "square", (110.4238, -6.9722), 150, "D", "D", "reference", None, Y(1976, "circa"), 1976, ["demolished", "uncertain", "repurposed"],
     L("The city's former main square", "Alun-alun lama kota"),
     L("The historic square near the Great Mosque of Kauman, later occupied by commercial buildings. A university thesis dates the conversion to 1976-1978. Its founding date is not documented in the sources used.", "Alun-alun bersejarah dekat Masjid Agung Kauman, kemudian ditempati bangunan komersial. Sebuah skripsi menempatkan alih fungsinya pada 1976-1978. Tahun pendiriannya tidak terdokumentasi dalam sumber yang dipakai."),
     L("Built over; extent approximated", "Sudah terbangun; luasnya hanya perkiraan"), ["wp-simpanglima", "undip-alun"],
     dis={"reason": L("Converted to commercial use.", "Beralih fungsi menjadi kawasan perdagangan."), "verified": False}, recon=ENVELOPE)
feat("sem-samarang-nis", S, "Stasiun Samarang NIS (Kemijen)", "station", (110.43181, -6.95482), 250, "D", "D", "reference", Y(1867, "day", "1867-08-10"), Y(1914), 1914, ["demolished", "uncertain"],
     L("Terminus of the first railway line in Indonesia", "Stasiun awal jalur kereta api pertama di Indonesia"),
     L("Construction started on 17 June 1864 and the line to Tanggung opened to the public on 10 August 1867. Most station buildings were taken down from 1914 for the new alignment to Tawang. The marker is placed at the OpenStreetMap object for the former NIS workshop nearby.", "Mulai dibangun 17 Juni 1864 dan jalur ke Tanggung dibuka untuk umum 10 Agustus 1867. Sebagian besar bangunan dibongkar mulai 1914 untuk jalur baru ke Tawang. Penanda diletakkan pada objek OpenStreetMap bekas balai yasa NIS di dekatnya."),
     L("Largely demolished; remains reported in the Kemijen area", "Sebagian besar dibongkar; sisa bangunan dilaporkan di kawasan Kemijen"), ["wp-nis", "tirto-kemijen"], hist=["Station Samarang", "Kemidjen"],
     dis={"reason": L("Dismantled to build the new line to Tawang station.", "Dibongkar untuk membangun jalur rel baru ke Stasiun Tawang."), "verified": False}, recon=ENVELOPE)
feat("sem-jurnatan", S, "Stasiun Jurnatan", "station", (110.4298, -6.9697), 250, "D", "D", "reference", Y(1882), Y(1980, "decade"), 1974, ["demolished", "uncertain"],
     L("Central station of the Samarang-Joana steam tram", "Stasiun sentral trem uap Samarang-Joana"),
     L("Built by SJS in 1882 and replaced in 1913 by a larger building with a steel-and-glass roof. The tram line closed in 1940, the station in 1974, and it was demolished in the early 1980s.", "Dibangun SJS pada 1882 dan diganti pada 1913 dengan bangunan besar beratap baja dan kaca. Jalur trem ditutup 1940, stasiun ditutup 1974, dan dibongkar awal 1980-an."),
     L("A shophouse complex stands on the site", "Kompleks pertokoan berdiri di bekas lokasinya"), ["wp-jurnatan"], hist=["Station Centraal Jurnatan", "Djoernatan"],
     dis={"reason": L("Closed, then demolished and replaced by shops.", "Ditutup, lalu dibongkar dan diganti pertokoan."), "verified": False}, recon=ENVELOPE)
feat("sem-pendrikan", S, "Stasiun Pendrikan (SCS)", "station", (110.4115, -6.9765), 700, "D", "D", "reference", Y(1897, "day", "1897-05-02"), Y(1914, "day", "1914-08-06"), 1914, ["demolished", "uncertain"],
     L("Main station of the Semarang-Cirebon steam tram", "Stasiun utama trem uap Semarang-Cirebon"),
     L("Opened 2 May 1897 in Pendrikan Lor and closed 6 August 1914 when Poncol station took over. No coordinates are given by the source: the marker indicates the neighbourhood only.", "Dibuka 2 Mei 1897 di Pendrikan Lor dan ditutup 6 Agustus 1914 saat perannya diambil Stasiun Poncol. Sumber tidak memberi koordinat: penanda hanya menunjukkan kelurahannya."),
     L("No longer in existence as a station", "Sudah tidak ada sebagai stasiun"), ["scs-pendrikan"], hist=["Station Pendrikan"],
     dis={"reason": L("Replaced by the larger Poncol station.", "Digantikan Stasiun Poncol yang lebih besar."), "verified": False}, recon=ENVELOPE)
feat("sem-vijfhoek", S, "Benteng De Vijfhoek & town walls", "fort", (110.4252, -6.9678), 200, "D", "D", "reference", Y(1679, "circa"), Y(1824), 1824, ["demolished", "uncertain"],
     L("VOC pentagonal fort and later town fortification", "Benteng segi lima VOC dan kemudian tembok kota"),
     L("A pentagonal VOC fort beside the Semarang river, later absorbed into the fortified European town. Accounts disagree on the fort's own dates (one gives 1677-1741, another an enlargement in 1756); they agree the fortifications were removed in 1824.", "Benteng VOC segi lima di tepi Kali Semarang, kemudian menyatu dengan kota Eropa berbenteng. Sumber berbeda soal masa benteng (ada yang menyebut 1677-1741, ada perluasan 1756); sepakat bahwa fortifikasi dibongkar 1824."),
     L("Demolished; foundations reported found in 2014", "Dibongkar; fondasi dilaporkan ditemukan pada 2014"), ["wp-kotalama", "amerta-vijfhoek", "jp-fortress", "gnfi-vijfhoek"], hist=["De Vijfhoek van Samarang"],
     dis={"reason": L("The fortifications were considered unsuited to the fast-growing town.", "Fortifikasi dianggap tidak sesuai dengan perkembangan kota yang pesat."), "verified": False}, recon=ENVELOPE)
feat("sem-kota-lama", S, "Kota Lama Semarang", "district", (110.4277, -6.968), 100, "D", "D", "reference", Y(1678), None, 2026, ["visible"],
     L("Colonial trading quarter, now a heritage district", "Kawasan dagang kolonial, kini kawasan cagar budaya"),
     L("Grew around the VOC presence after the 1678 agreement with Mataram. The boundary shown is an approximate study envelope, not the legal heritage zone.", "Tumbuh di sekitar kehadiran VOC setelah perjanjian dengan Mataram 1678. Batas yang ditampilkan adalah perkiraan area kajian, bukan zona cagar budaya resmi."),
     L("Heritage district", "Kawasan cagar budaya"), ["wp-kotalama"], hist=["Europeesche Buurt", "Outstadt"], polygon=box(110.4246, -6.9705, 110.4312, -6.9655))

# ---------- Yogyakarta ----------
C = "yogyakarta"
feat("yk-keraton", C, "Keraton Yogyakarta", "palace", (110.3642, -7.8053), 100, "D", "D", "reference", Y(1756, "day", "1756-10-07"), None, 2026, ["visible"],
     L("Seat of the Sultanate", "Istana Kesultanan"), L("Sultan Hamengkubuwono I moved into the palace on 7 October 1756. It remains the seat of the reigning sultan.", "Sultan Hamengkubuwono I menempati keraton pada 7 Oktober 1756. Hingga kini menjadi kediaman sultan."),
     L("Standing and in use", "Berdiri dan digunakan"), ["wp-yogya", "indotravel-yk"])
feat("yk-tugu-golong-gilig", C, "Tugu Golong-Gilig (original form)", "monument", (110.36707, -7.78291), 20, "B", "A", "official", Y(1755), Y(1867, "day", "1867-06-10"), 1867, ["demolished"],
     L("Marker on the axis between Mount Merapi, the Keraton and the sea", "Penanda sumbu Merapi, Keraton, dan laut selatan"),
     L("A cylindrical shaft topped by a sphere, reported as about 25 m tall. It collapsed in the earthquake of 10 June 1867.", "Tiang silinder berpuncak bulat, dilaporkan setinggi sekitar 25 m. Runtuh akibat gempa 10 Juni 1867."),
     L("Lost; replaced on the same spot", "Hilang; diganti di titik yang sama"), ["jogja-tugu", "antara-tugu", "wp-tugu-yk"], hist=["Golong-Gilig"],
     dis={"reason": L("Collapsed in an earthquake.", "Runtuh akibat gempa bumi."), "verified": True}, recon=env("Cylinder and sphere drawn at the reported height of about 25 m; diameter is assumed.", "Silinder dan bola digambar pada tinggi yang dilaporkan sekitar 25 m; diameternya asumsi.", 25))
feat("yk-tugu", C, "Tugu Pal Putih", "monument", (110.36707, -7.78291), 10, "B", "A", "official", Y(1889, "day", "1889-10-03"), None, 2026, ["visible", "renamed"],
     L("City landmark", "Penanda kota"), L("Rebuilt in a new, shorter form (about 15 m) and inaugurated on 3 October 1889.", "Dibangun kembali dengan bentuk baru yang lebih pendek (sekitar 15 m), diresmikan 3 Oktober 1889."),
     STANDING, ["jogja-tugu", "antara-tugu"], hist=["De Witte Paal", "Tugu Jogja"])
feat("yk-vredeburg", C, "Benteng Vredeburg", "fort", (110.36633, -7.80015), 10, "B", "D", "reference", Y(1760), None, 2026, ["visible", "renamed", "repurposed"],
     L("Former Dutch fort, now a museum", "Bekas benteng Belanda, kini museum"),
     L("Requested in 1760 by the Dutch governor of Java's north coast. Destroyed in the 1867 earthquake, rebuilt and renamed Vredeburg. Museum established 1987.", "Diminta pada 1760 oleh gubernur Belanda pesisir utara Jawa. Hancur akibat gempa 1867, dibangun kembali dan diberi nama Vredeburg. Museum ditetapkan 1987."),
     L("Museum", "Museum"), ["wp-vredeburg"])
feat("yk-st-lempuyangan", C, "Stasiun Lempuyangan", "station", (110.37534, -7.79007), 10, "B", "D", "reference", Y(1872, "day", "1872-03-02"), None, 2026, ["visible"],
     L("First railway station in the city", "Stasiun kereta api pertama di kota"), L("Inaugurated on 2 March 1872 by the private NIS company.", "Diresmikan 2 Maret 1872 oleh perusahaan swasta NIS."), L("In service", "Beroperasi"), ["wp-st-lpn"], hist=["Djocja Lempoejangan"])
feat("yk-st-tugu", C, "Stasiun Yogyakarta (Tugu)", "station", (110.3635, -7.7892), 60, "D", "D", "reference", Y(1887), None, 2026, ["visible"],
     L("Main railway station", "Stasiun utama"), L("Opened in 1887 with the Staatsspoorwegen line. Sources give different days (2 May and 20 July).", "Dibuka 1887 bersama jalur Staatsspoorwegen. Sumber menyebut tanggal berbeda (2 Mei dan 20 Juli)."), L("In service", "Beroperasi"), ["wp-st-tugu"], hist=["Djocja Toegoe"])
feat("yk-taman-sari", C, "Taman Sari", "palace", (110.35915, -7.81003), 20, "B", "A", "official", Y(1758), None, 2026, ["visible"],
     L("Royal water garden", "Taman air kerajaan"), L("Royal bathing complex built in 1758 under Hamengkubuwono I. Parts survive as ruins.", "Kompleks pemandian kerajaan dibangun 1758 pada masa Hamengkubuwono I. Sebagian tersisa sebagai puing."), L("Partly restored, partly ruined", "Sebagian dipugar, sebagian puing"), ["indotravel-yk"])

# ---------- Jakarta ----------
J = "jakarta"
feat("jkt-castle", J, "Kasteel Batavia", "fort", (106.8106, -6.1276), 200, "D", "D", "reference", Y(1619, "circa"), Y(1809), 1809, ["demolished", "uncertain"],
     L("VOC headquarters in Asia", "Pusat administrasi VOC di Asia"), L("Fort at the mouth of the Ciliwung, administrative centre of the VOC. Demolished in 1809 under Governor-General Daendels; the material was reused in Weltevreden. The start year shown reflects the founding of Batavia and is approximate.", "Benteng di muara Ciliwung, pusat administrasi VOC. Dibongkar 1809 atas perintah Gubernur Jenderal Daendels; materialnya dipakai di Weltevreden. Tahun awal mengacu pada berdirinya Batavia dan bersifat perkiraan."),
     L("Demolished", "Dibongkar"), ["wp-castle", "wp-amsterdam"], hist=["Castle of Batavia"], dis={"reason": L("Demolished to supply building material for the new seat at Weltevreden.", "Dibongkar sebagai bahan bangunan pusat pemerintahan baru di Weltevreden."), "verified": False}, recon=ENVELOPE)
feat("jkt-amsterdam-gate", J, "Amsterdamse Poort", "gate", (106.8115, -6.1306), 150, "D", "D", "reference", None, Y(1950), 1950, ["demolished", "uncertain"],
     L("South gate of the castle square", "Gerbang selatan lapangan kastel"), L("The one part of the castle complex that outlived the 1809 demolition; removed completely in 1950.", "Satu-satunya bagian kompleks kastel yang selamat dari pembongkaran 1809; dihapus seluruhnya pada 1950."),
     L("Demolished", "Dibongkar"), ["wp-amsterdam", "wp-kotatua"], hist=["Pinangpoort"], recon=ENVELOPE)
feat("jkt-harmonie", J, "Sociëteit de Harmonie", "building", (106.821246, -6.167927), 40, "D", "D", "reference", Y(1810, "circa"), Y(1985), 1985, ["demolished"],
     L("Social club of the colonial elite", "Klub sosial elite kolonial"), L("Neoclassical clubhouse commissioned in 1810 and demolished in 1985.", "Gedung klub bergaya neoklasik yang mulai dirancang 1810 dan dibongkar 1985."),
     L("Demolished", "Dibongkar"), ["wp-harmonie"], hist=["Harmonie Club"], dis={"reason": L("Demolished for road widening and parking.", "Dibongkar untuk pelebaran jalan dan tempat parkir."), "verified": False}, recon=ENVELOPE)
feat("jkt-bastion-zeeburg", J, "Bastion Zeeburg", "fort", (106.807639, -6.126119), 100, "D", "D", "reference", Y(1635), None, 1635, ["demolished", "uncertain"],
     L("Bastion of the Batavia city wall", "Bastion tembok kota Batavia"), L("A city-wall bastion dated 1632-1635. It is listed as demolished; the demolition year is not given.", "Bastion tembok kota bertarikh 1632-1635. Tercatat sudah dibongkar; tahunnya tidak disebutkan."),
     L("Demolished; date not documented", "Dibongkar; tahun tidak terdokumentasi"), ["wp-colonial"], recon=ENVELOPE)
feat("jkt-cityhall", J, "Stadhuis (Jakarta History Museum)", "building", (106.81329, -6.13516), 10, "B", "D", "reference", Y(1710), None, 2026, ["visible", "repurposed"],
     L("City hall of Batavia, now a museum", "Balai kota Batavia, kini museum"), L("The present building was completed in 1710 as the city hall of Batavia.", "Bangunan sekarang selesai 1710 sebagai balai kota Batavia."),
     L("Museum", "Museum"), ["wp-museum", "wp-jkt-timeline"], hist=["Stadhuis van Batavia", "Museum Fatahillah"])
feat("jkt-sion", J, "Gereja Sion", "worship", (106.81783, -6.13813), 10, "B", "A", "official", Y(1695), None, 2026, ["visible"],
     L("Protestant church", "Gereja Protestan"), L("Built in 1695 and still in use.", "Dibangun 1695 dan masih digunakan."), STANDING, ["indotravel-jkt", "wp-jkt-timeline"])
feat("jkt-kota-station", J, "Stasiun Jakarta Kota", "station", (106.81462, -6.13758), 10, "B", "D", "reference", Y(1929), None, 2026, ["visible"],
     L("Railway terminus", "Stasiun terminus"), L("The current building dates from 1929 and succeeded Batavia Zuid station.", "Bangunan sekarang berasal dari 1929, menggantikan Stasiun Batavia Zuid."), L("In service", "Beroperasi"), ["jp-halls"], hist=["Beos", "Batavia Zuid (predecessor)"])
feat("jkt-monas", J, "Monumen Nasional", "monument", (106.82717, -6.1754), 10, "B", "D", "reference", Y(1975), None, 2026, ["visible"],
     L("National monument", "Monumen nasional"), L("Work began in 1961 and the monument opened to the public in 1975.", "Pembangunan dimulai 1961 dan dibuka untuk umum pada 1975."), STANDING, ["wp-jkt-timeline", "indotravel-jkt"])

events = []
def ev(id_, city, year, cat, title, text, sources_, kind="reference", precision="year", fid=None):
    e = {"id": id_, "city": city, "year": year, "precision": precision, "title": title, "text": text, "kind": kind, "category": cat, "sources": sources_}
    if fid: e["featureId"] = fid
    events.append(e)

ev("s1", S, 1678, "founding", L("VOC–Mataram agreement", "Perjanjian VOC–Mataram"), L("An agreement dated 15 January 1678 opened the way for the VOC in Semarang.", "Perjanjian tertanggal 15 Januari 1678 membuka jalan bagi VOC di Semarang."), ["wp-kotalama"], fid="sem-kota-lama")
ev("s2", S, 1753, "building", L("Blenduk Church founded", "Gereja Blenduk berdiri"), L("The first church building was in joglo style.", "Bangunan gereja pertama bergaya joglo."), ["wp-blenduk"], fid="sem-blenduk")
ev("s3", S, 1824, "demolition", L("Town fortifications removed", "Benteng kota dibongkar"), L("The fortifications around the European town were demolished.", "Fortifikasi di sekeliling kota Eropa dibongkar."), ["wp-kotalama", "jp-fortress"], fid="sem-vijfhoek")
ev("s4", S, 1867, "transport", L("First railway line opens", "Jalur kereta pertama dibuka"), L("Samarang–Tanggung opened to the public on 10 August.", "Jalur Samarang–Tanggung dibuka untuk umum 10 Agustus."), ["wp-nis"], fid="sem-samarang-nis")
ev("s5", S, 1882, "transport", L("Steam tram station at Jurnatan", "Stasiun trem Jurnatan"), L("SJS built its station, the hub of the city tram.", "SJS membangun stasiunnya, pusat trem kota."), ["wp-jurnatan"], fid="sem-jurnatan")
ev("s6", S, 1907, "building", L("Lawang Sewu building A complete", "Gedung A Lawang Sewu selesai"), L("The remaining buildings followed by 1919.", "Gedung lainnya menyusul hingga 1919."), ["wp-lawang"], fid="sem-lawang-sewu")
ev("s7", S, 1914, "transport", L("Tawang station opens", "Stasiun Tawang diresmikan"), L("Opened 1 June; the old station was largely dismantled.", "Diresmikan 1 Juni; stasiun lama sebagian besar dibongkar."), ["wp-tawang", "wp-nis"], fid="sem-tawang")
ev("s8", S, 1945, "political", L("Five-Day Battle of Semarang", "Pertempuran Lima Hari di Semarang"), L("Fighting between Semarang youth and a Japanese battalion, 14–19 October.", "Pertempuran pemuda Semarang melawan batalion Jepang, 14–19 Oktober."), ["wp-tugumuda"], fid="sem-tugu-muda")
ev("s9", S, 1953, "heritage", L("Tugu Muda inaugurated", "Tugu Muda diresmikan"), L("Inaugurated by President Sukarno on 20 May.", "Diresmikan Presiden Soekarno pada 20 Mei."), ["wp-tugumuda"], fid="sem-tugu-muda")
ev("s10", S, 1969, "building", L("Pancasila Field at Simpang Lima", "Lapangan Pancasila di Simpang Lima"), L("The new city square was completed.", "Alun-alun baru kota terwujud."), ["wp-simpanglima"], fid="sem-simpang-lima")
ev("s11", S, 1980, "demolition", L("Jurnatan station demolished", "Stasiun Jurnatan dibongkar"), L("Demolished in the early 1980s; shops were built on the site.", "Dibongkar awal 1980-an; pertokoan dibangun di lokasinya."), ["wp-jurnatan"], precision="decade", fid="sem-jurnatan")
ev("s12", S, 1992, "heritage", L("Lawang Sewu listed as heritage", "Lawang Sewu menjadi cagar budaya"), L("Designated as cultural heritage.", "Ditetapkan sebagai cagar budaya."), ["wp-lawang"], fid="sem-lawang-sewu")
ev("s13", S, 1998, "disaster", L("Flood polder built at Tawang", "Polder dibangun di Tawang"), L("A polder in front of the station to counter flooding.", "Polder di depan stasiun untuk mengatasi banjir."), ["wp-tawang"], fid="sem-tawang")
ev("y1", C, 1755, "building", L("Tugu Golong-Gilig erected", "Tugu Golong-Gilig didirikan"), L("Built by Sultan Hamengkubuwono I.", "Dibangun Sultan Hamengkubuwono I."), ["jogja-tugu", "wp-tugu-yk"], "official", fid="yk-tugu-golong-gilig")
ev("y2", C, 1756, "founding", L("The Sultan moves into the Keraton", "Sultan menempati Keraton"), L("Hamengkubuwono I moved in on 7 October.", "Hamengkubuwono I mulai menempati pada 7 Oktober."), ["wp-yogya"], fid="yk-keraton")
ev("y3", C, 1867, "disaster", L("Great earthquake", "Gempa besar"), L("The 10 June earthquake brought down the Tugu and destroyed the old fort.", "Gempa 10 Juni merobohkan Tugu dan menghancurkan benteng lama."), ["jogja-tugu", "wp-vredeburg"], "official", fid="yk-tugu-golong-gilig")
ev("y4", C, 1872, "transport", L("Railway reaches the city", "Kereta api masuk kota"), L("Lempuyangan station inaugurated on 2 March.", "Stasiun Lempuyangan diresmikan 2 Maret."), ["wp-st-lpn"], fid="yk-st-lempuyangan")
ev("y5", C, 1887, "transport", L("Tugu station opens", "Stasiun Tugu dibuka"), L("Opened with the Staatsspoorwegen line.", "Dibuka bersama jalur Staatsspoorwegen."), ["wp-st-tugu"], fid="yk-st-tugu")
ev("y6", C, 1889, "building", L("Tugu rebuilt", "Tugu dibangun kembali"), L("Inaugurated on 3 October in a new form.", "Diresmikan 3 Oktober dengan bentuk baru."), ["jogja-tugu"], "official", fid="yk-tugu")
ev("j1", J, 1695, "building", L("Sion Church built", "Gereja Sion dibangun"), L("Still in use today.", "Masih digunakan hingga kini."), ["indotravel-jkt"], "official", fid="jkt-sion")
ev("j2", J, 1710, "building", L("City Hall completed", "Balai kota selesai"), L("The building that now houses the Jakarta History Museum.", "Gedung yang kini menjadi Museum Sejarah Jakarta."), ["wp-museum"], fid="jkt-cityhall")
ev("j3", J, 1809, "demolition", L("Batavia Castle demolished", "Kastel Batavia dibongkar"), L("Material reused for Weltevreden.", "Materialnya dipakai untuk Weltevreden."), ["wp-castle"], fid="jkt-castle")
ev("j4", J, 1929, "transport", L("Jakarta Kota station building", "Gedung Stasiun Jakarta Kota"), L("Successor to Batavia Zuid station.", "Pengganti Stasiun Batavia Zuid."), ["jp-halls"], fid="jkt-kota-station")
ev("j5", J, 1950, "demolition", L("Amsterdam Gate removed", "Amsterdamse Poort dihapus"), L("The last remnant of the castle area disappeared.", "Sisa terakhir kawasan kastel hilang."), ["wp-kotatua"], fid="jkt-amsterdam-gate")
ev("j6", J, 1975, "building", L("Monas opens to the public", "Monas dibuka untuk umum"), L("Construction had begun in 1961.", "Pembangunan dimulai 1961."), ["indotravel-jkt", "wp-jkt-timeline"], fid="jkt-monas")
ev("j7", J, 1985, "demolition", L("Harmonie building demolished", "Gedung Harmonie dibongkar"), L("Removed for road widening and parking.", "Dibongkar demi pelebaran jalan dan parkir."), ["wp-harmonie"], fid="jkt-harmonie")

# ---------- world library ----------
R = {"id": "Indonesia", "as": "Asia", "eu": "Europe", "ot": "Other regions"}
lib = """id|Kota Lama Semarang|-6.968|110.428|semarang
id|Lawang Sewu|-6.984|110.411|semarang
id|Simpang Lima Semarang|-6.990|110.423|semarang
id|Tugu Muda Semarang|-6.984|110.409|semarang
id|Kawasan Tembalang|-7.051|110.441
id|Kota Tua Jakarta|-6.135|106.813|jakarta
id|Monumen Nasional|-6.175|106.827|jakarta
id|Kawasan Sunda Kelapa|-6.123|106.810|jakarta
id|Malioboro Yogyakarta|-7.793|110.366|yogyakarta
id|Keraton Yogyakarta|-7.805|110.364|yogyakarta
id|Benteng Vredeburg|-7.800|110.366|yogyakarta
id|Candi Borobudur|-7.608|110.204
id|Candi Prambanan|-7.752|110.491
id|Kota Bandung|-6.917|107.610
id|Kota Surabaya|-7.246|112.738
as|Tokyo|35.682|139.759
as|Kyoto|35.012|135.768
as|Seoul|37.567|126.978
as|Beijing|39.904|116.397
as|Shanghai|31.230|121.474
as|Singapore|1.290|103.852
as|Kuala Lumpur|3.139|101.687
as|Bangkok|13.756|100.502
as|Hong Kong|22.319|114.169
as|Istanbul|41.008|28.978
eu|Rome|41.903|12.496
eu|Paris|48.857|2.352
eu|London|51.507|-0.128
eu|Berlin|52.520|13.405
eu|Amsterdam|52.370|4.895
eu|Athens|37.984|23.728
eu|Barcelona|41.388|2.170
eu|Venice|45.438|12.327
eu|Vienna|48.208|16.373
eu|Prague|50.076|14.438
ot|New York|40.713|-74.006
ot|San Francisco|37.775|-122.419
ot|Chicago|41.878|-87.630
ot|Cairo|30.044|31.236
ot|Dubai|25.205|55.271
ot|Sydney|-33.869|151.209
ot|Melbourne|-37.814|144.963
ot|Mexico City|19.433|-99.133
ot|Rio de Janeiro|-22.907|-43.173
ot|Singapore waterfront development|1.283|103.860
ot|Ancient Pompeii|40.750|14.487
ot|Machu Picchu|-13.163|-72.545
ot|Angkor Wat|13.412|103.867
ot|Petra|30.329|35.444
ot|Alexandria|31.200|29.919"""
places = []
for i, line in enumerate(lib.split("\n"), 1):
    p = line.split("|")
    places.append({"n": i, "region": p[0], "name": p[1], "lat": float(p[2]), "lon": float(p[3]), "city": p[4] if len(p) > 4 else None})

out = ROOT / "src" / "data"
for name, data in [("sources", sources), ("features", features), ("events", events), ("places", places)]:
    json.dump(data, open(out / f"{name}.json", "w"), ensure_ascii=False, indent=1)
ids = {s["id"] for s in sources}
for x in features + events:
    missing = [s for s in x["sources"] if s not in ids]
    assert not missing, (x["id"], missing)
print(len(sources), "sources", len(features), "features", len(events), "events", len(places), "places")

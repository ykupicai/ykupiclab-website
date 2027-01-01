"""One-time migration: convert the WordPress export in ~/ykupic-assets into clean
content files (src/content/*.json) and copy every referenced image into docs/images/.

After this has run once, the site is fully self-contained: edit src/content/*.json
and run build.py. This script is kept only for reference / re-import.
"""
import json, os, re, shutil, html
from urllib.parse import urlparse, unquote
import requests
from bs4 import BeautifulSoup

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "src", "content")
DOCS = os.path.join(ROOT, "docs")
A = os.path.expanduser("~/ykupic-assets")
TOKEN = "__ROOT__"  # replaced by the relative path to site root at build time
S = requests.Session(); S.headers["User-Agent"] = "Mozilla/5.0 (migration)"

used_images = set()

def upload_rel(url):
    """'https://ykupic.com/wp-content/uploads/2020/01/a.jpg' -> '2020/01/a.jpg' (or None)."""
    if not url:
        return None
    path = unquote(urlparse(url).path)
    if "/wp-content/uploads/" not in path:
        return None
    return path.split("/wp-content/uploads/", 1)[1]

def ensure_local(url):
    """Make sure the upload exists locally; return site-relative path 'images/...' or None."""
    rel = upload_rel(url)
    if not rel:
        return None
    src = os.path.join(A, "images", rel)
    if not os.path.exists(src):
        # try to fetch it (e.g. team panel photos that were not in the first export)
        try:
            r = S.get("https://ykupic.com/wp-content/uploads/" + rel, timeout=60)
            if r.status_code == 200 and r.content:
                os.makedirs(os.path.dirname(src), exist_ok=True)
                open(src, "wb").write(r.content)
        except Exception:
            pass
    if not os.path.exists(src):
        # fall back to the original (un-resized) file: strip -123x456 suffix
        orig = re.sub(r"-\d+x\d+(\.\w+)$", r"\1", rel)
        if orig != rel and os.path.exists(os.path.join(A, "images", orig)):
            rel = orig
        else:
            return None
    used_images.add(rel)
    return "images/" + rel

post_link_map = {}   # decoded old permalink -> new relative url

def norm_link(u):
    u = unquote(u).replace("http://", "https://").replace("www.", "")
    return u.rstrip("/") + "/"

PAGE_MAP = {
    "關於衍古-about": "about/", "最新消息-news": "news/", "服務項目-services": "services/",
    "相關實績-projects": "projects/", "聯絡我們-contact-us": "contact/",
}

def rewrite_html(h):
    """Localise images, strip srcset, remap internal links, drop WP cruft."""
    soup = BeautifulSoup(h, "html.parser")
    for t in soup(["script", "style", "noscript"]):
        t.decompose()
    for img in soup.find_all("img"):
        for attr in ("srcset", "sizes", "class", "decoding", "width", "height"):
            img.attrs.pop(attr, None)
        src = img.get("data-src") or img.get("src")
        loc = ensure_local(src)
        if loc:
            img["src"] = TOKEN + loc
        img["loading"] = "lazy"
        img.attrs.pop("data-src", None)
    for a in soup.find_all("a", href=True):
        href = a["href"]
        if re.search(r"ykupic\.com", href):
            loc = ensure_local(href)
            if loc:
                a["href"] = TOKEN + loc
                continue
            n = norm_link(href)
            if n in post_link_map:
                a["href"] = TOKEN + post_link_map[n]
                continue
            for k, v in PAGE_MAP.items():
                if k in n:
                    a["href"] = TOKEN + v
                    break
            else:
                if n.rstrip("/") in ("https://ykupic.com",):
                    a["href"] = TOKEN
        elif href.startswith("http"):
            a["target"] = "_blank"
            a["rel"] = "noopener"
    out = str(soup)
    out = re.sub(r"\[flexy_breadcrumb\]", "", out)
    return out.strip()

def main():
    os.makedirs(SRC, exist_ok=True)
    cats = {c["id"]: c["name"] for c in json.load(open(f"{A}/data/categories.raw.json"))}
    posts_raw = json.load(open(f"{A}/data/posts.raw.json"))
    media = {m["id"]: m for m in json.load(open(f"{A}/data/media.raw.json"))}

    for p in posts_raw:
        post_link_map[norm_link(p["link"])] = f"news/{p['id']}/"

    # ---------------- posts ----------------
    posts = []
    for p in sorted(posts_raw, key=lambda x: x["date"], reverse=True):
        feat = None
        if p.get("featured_media") and p["featured_media"] in media:
            feat = ensure_local(media[p["featured_media"]]["source_url"])
        content = rewrite_html(p["content"]["rendered"])
        if not feat:
            m = re.search(r'src="' + TOKEN + r'(images/[^"]+)"', content)
            feat = m.group(1) if m else None
        excerpt = BeautifulSoup(p["excerpt"]["rendered"], "html.parser").get_text(" ").strip()
        excerpt = re.sub(r"\s+", " ", excerpt).replace("[…]", "…")
        posts.append({
            "id": p["id"],
            "date": p["date"][:10],
            "title": html.unescape(p["title"]["rendered"]).strip(),
            "categories": [cats.get(c, "") for c in p["categories"]],
            "featured_image": feat,
            "excerpt": excerpt,
            "content_html": content,
        })
    json.dump(posts, open(f"{SRC}/posts.json", "w"), ensure_ascii=False, indent=1)

    # ---------------- projects ----------------
    coords = {int(k): v for k, v in json.load(open(f"{A}/data/project_coords.json")).items()}
    cards = json.load(open(f"{A}/data/project_cards.json"))
    projects = []
    for c in cards:
        mh = open(f"{A}/content/project_modals/{c['id']}.html").read()
        s = BeautifulSoup(mh, "html.parser")
        gallery = []
        for im in s.select(".small img"):
            m = re.search(r"large\('([^']*)'\)", im.get("onclick", ""))
            if m and m.group(1):
                loc = ensure_local(m.group(1))
                if loc and loc not in gallery:
                    gallery.append(loc)
        if not gallery:
            mi = s.select_one("#img_main")
            loc = ensure_local(mi.get("src")) if mi else None
            if loc:
                gallery.append(loc)
        sec = s.select_one(".project-second")
        detail = ""
        if sec:
            first_row = sec.find("div", class_="row")
            if first_row:
                first_row.decompose()
            detail = rewrite_html(sec.decode_contents())
        title = s.select_one(".light-box-title")
        projects.append({
            "id": c["id"],
            "category": c["tab"],
            "title": title.get_text(strip=True) if title else c["title"],
            "card_image": ensure_local(c["img"]) if c.get("img") else (gallery[0] if gallery else None),
            "gallery": gallery,
            "detail_html": detail if BeautifulSoup(detail, "html.parser").get_text(strip=True) else "",
            "latlng": coords.get(c["id"]),
        })
    json.dump(projects, open(f"{SRC}/projects.json", "w"), ensure_ascii=False, indent=1)

    # ---------------- team ----------------
    about = BeautifulSoup(open(f"{A}/content/pages/關於衍古-about.live.html").read(), "html.parser")
    team = []
    for a in about.select("a.amoteam-popup-link"):
        panel = about.select_one(a["data-mfp-src"])
        name = a.select_one(".amoteam-member-name").get_text(strip=True)
        title = a.select_one(".amoteam-member-subtitle").get_text(strip=True)
        photo = ensure_local(a.select_one("img.amoteam-member-img")["src"])
        bio = ""
        panel_photo = None
        if panel:
            pi = panel.select_one(".amoteam-panel__img")
            panel_photo = ensure_local(pi.get("data-src")) if pi else None
            cont = panel.select_one(".amoteam-panel__content")
            bio = rewrite_html(cont.decode_contents()) if cont else ""
        team.append({"name": name, "title": title, "photo": photo,
                     "photo_large": panel_photo or photo, "bio_html": bio})
    json.dump(team, open(f"{SRC}/team.json", "w"), ensure_ascii=False, indent=1)

    # ---------------- copy images ----------------
    n = 0
    for rel in sorted(used_images):
        dst = os.path.join(DOCS, "images", rel)
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        if not os.path.exists(dst):
            shutil.copy2(os.path.join(A, "images", rel), dst); n += 1
    print(f"posts={len(posts)} projects={len(projects)} team={len(team)} images_copied={n} (used {len(used_images)})")

if __name__ == "__main__":
    main()

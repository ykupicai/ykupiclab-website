"""Static site generator for the 衍古開發 website.

    python3 src/build.py          # writes HTML into docs/
    python3 -m http.server -d docs 8000   # preview

Content lives in src/content/*.json, templates in src/templates/.
Images / CSS / JS are static files under docs/ (images/, assets/).
All links are relative, so the site works both at
https://<user>.github.io/<repo>/ and at https://ykupiclab.com/.
"""
import json, os, shutil, math, html, re, datetime, hashlib
from jinja2 import Environment, FileSystemLoader, select_autoescape

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
DOCS = os.path.join(ROOT, "docs")
C = os.path.join(HERE, "content")
TOKEN = "__ROOT__"

site = json.load(open(f"{C}/site.json"))
posts = [p for p in json.load(open(f"{C}/posts.json")) if not p.get("draft")]
projects = json.load(open(f"{C}/projects.json"))
team = json.load(open(f"{C}/team.json"))

env = Environment(loader=FileSystemLoader(f"{HERE}/templates"),
                  autoescape=select_autoescape(["html"]), trim_blocks=True, lstrip_blocks=True)

def asset_version():
    """Cache-busting hash of our CSS/JS, so a rebuild only touches pages when something changed."""
    h = hashlib.sha256()
    for f in ("css/style.css", "js/main.js", "js/projects.js"):
        h.update(open(f"{DOCS}/assets/{f}", "rb").read())
    return h.hexdigest()[:10]

BUILD_VER = asset_version()
YEAR = datetime.date.today().year
sitemap = []

def write(path, template, lastmod=None, **ctx):
    """path: site-relative directory ('' for home, 'about/' ...) or file ('404.html')."""
    out = os.path.join(DOCS, path, "index.html") if (path == "" or path.endswith("/")) else os.path.join(DOCS, path)
    depth = path.count("/")
    root = "../" * depth if depth else "./"
    if path == "404.html":
        root = "./"  # served at any URL: 404.html sets <base> to the site root at runtime
    ctx.setdefault("page_path", path)
    html_out = env.get_template(template).render(site=site, root=root, ver=BUILD_VER, year=YEAR, **ctx)
    html_out = html_out.replace(TOKEN, root)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    open(out, "w").write(html_out)
    if not path.endswith(".html") or path == "":
        sitemap.append((path, lastmod))

def strip_tags(h):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", h or ""))).strip()

def desc(text, n=110):
    t = strip_tags(text)
    return (t[:n] + "…") if len(t) > n else t

# ------------------------------------------------------------------ pages
news = [p for p in posts if site["news_category"] in p["categories"]]
recent = news[:10]

write("", "home.html", title=f"{site['name']}", description=site["description"], page="home")

write("about/", "about.html", title=f"關於衍古 ABOUT｜{site['name']}",
      description=desc(site["about"]["paragraphs"][0]), page="about", team=team)

write("services/", "services.html", title=f"服務項目 SERVICES｜{site['name']}",
      description="衍古開發服務項目：" + "、".join(s["name"] for s in site["services"]) + "。",
      page="services")

write("contact/", "contact.html", title=f"聯絡我們 CONTACT US｜{site['name']}",
      description="衍古開發顧問有限公司聯絡資訊：" + "；".join(f"{o['label']} {o['address']} 電話 {o['phone']}" for o in site["offices"]),
      page="contact")

proj_by_cat = {c: [p for p in projects if p["category"] == c] for c in site["project_categories"]}
write("projects/", "projects.html", title=f"相關實績 PROJECTS｜{site['name']}",
      description=f"衍古開發相關實績：{len(projects)} 項國土及綜合規劃、都市更新、都市計畫、再生能源開發與非都市土地開發案例。",
      page="projects", proj_by_cat=proj_by_cat,
      projects_json=json.dumps([{"id": p["id"], "title": p["title"], "latlng": p["latlng"]} for p in projects if p["latlng"]], ensure_ascii=False))

per = site["news_per_page"]
pages = max(1, math.ceil(len(news) / per))
for i in range(pages):
    path = "news/" if i == 0 else f"news/page/{i+1}/"
    write(path, "news.html", title=f"最新消息 NEWS{'' if i == 0 else f'（第 {i+1} 頁）'}｜{site['name']}",
          description="衍古開發最新消息、案件公告、公聽會與招商資訊。", page="news",
          items=news[i*per:(i+1)*per], cur=i+1, pages=pages)

for idx, p in enumerate(posts):
    write(f"news/{p['id']}/", "post.html", lastmod=p["date"], title=f"{p['title']}｜{site['name']}",
          description=desc(p["excerpt"] or p["content_html"]) or p["title"], page="news",
          post=p, recent=recent, og_image=p.get("featured_image"))

# pages of posts that were deleted, unpublished, or no longer fill a list page
for d in os.listdir(f"{DOCS}/news"):
    if d.isdigit() and int(d) not in {p["id"] for p in posts}:
        shutil.rmtree(f"{DOCS}/news/{d}")
for d in os.listdir(f"{DOCS}/news/page") if os.path.isdir(f"{DOCS}/news/page") else []:
    if d.isdigit() and int(d) > pages:
        shutil.rmtree(f"{DOCS}/news/page/{d}")

write("404.html", "404.html", title=f"找不到頁面｜{site['name']}", description="找不到頁面", page="404")

# ------------------------------------------------------------------ sitemap / robots
base = site["site_url"].rstrip("/") + "/"
with open(f"{DOCS}/sitemap.xml", "w") as f:
    f.write('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n')
    for pth, mod in sitemap:
        f.write(f"  <url><loc>{base}{pth}</loc>{f"<lastmod>{mod}</lastmod>" if mod else ""}</url>\n")
    f.write("</urlset>\n")
open(f"{DOCS}/robots.txt", "w").write(f"User-agent: *\nAllow: /\n\nSitemap: {base}sitemap.xml\n")
open(f"{DOCS}/.nojekyll", "w").write("")
# git blob hash of each content file: the admin page compares these to know its save is online
def blob_sha(path):
    b = open(path, "rb").read()
    return hashlib.sha1(b"blob %d\0" % len(b) + b).hexdigest()
json.dump({f: blob_sha(f"{C}/{f}.json") for f in ("posts", "projects", "team", "site")}, open(f"{DOCS}/content.json", "w"), indent=1)
print(f"built {len(sitemap)} pages -> {DOCS}")

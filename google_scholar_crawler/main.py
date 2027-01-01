"""Refresh homepage citation counts from a complete public Scholar profile."""

from datetime import datetime, timezone
import json
import os
from pathlib import Path
import re
import time
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qs, urlencode, urlsplit
from urllib.request import urlopen

from bs4 import BeautifulSoup


def fetch_page(scholar_id, start):
    params = {"user": scholar_id, "hl": "en", "pagesize": 100}
    if start:
        params["cstart"] = start
    url = "https://scholar.google.com/citations?" + urlencode(params)
    for attempt in range(1, 4):
        print(f"Fetching Scholar profile at offset {start}, attempt {attempt}", flush=True)
        try:
            with urlopen(url, timeout=20) as response:
                charset = response.headers.get_content_charset() or "utf-8"
                return response.read().decode(charset)
        except (URLError, TimeoutError, ConnectionError) as error:
            if attempt == 3 or (isinstance(error, HTTPError) and error.code < 500):
                raise
            time.sleep(2 ** attempt)


def number(text):
    if not re.fullmatch(r"[0-9]+|[0-9]{1,3}(?:,[0-9]{3})+", text):
        raise ValueError("Invalid Scholar count")
    return int(text.replace(",", ""))


def profile_info(page, scholar_id):
    name = page.select_one("#gsc_prf_in")
    totals = page.select("#gsc_rsb_st .gsc_rsb_std")
    if not name or not name.get_text(strip=True) or len(totals) != 6:
        raise ValueError("Missing Scholar profile or metrics; keeping the previous data")

    fields = ("citedby", "citedby5y", "hindex", "hindex5y", "i10index", "i10index5y")
    author = {key: number(cell.get_text(strip=True)) for key, cell in zip(fields, totals)}
    author.update({
        "container_type": "Author",
        "source": "AUTHOR_PROFILE_PAGE",
        "filled": ["basics", "publications", "indices", "counts"],
        "scholar_id": scholar_id,
        "name": name.get_text(strip=True),
        "interests": [link.get_text(strip=True) for link in page.select(".gsc_prf_inta")],
        "publications": {},
    })
    affiliation = page.select_one("#gsc_prf_i .gsc_prf_il")
    if affiliation:
        author["affiliation"] = affiliation.get_text(strip=True)
        org = affiliation.select_one("a[href*='view_org']")
        if org:
            author["organization"] = parse_qs(urlsplit(org["href"]).query).get("org", [""])[0]
    verified = page.select_one("#gsc_prf_ivh")
    if verified:
        domain = re.search(r"Verified email at ([\w.-]+)", verified.get_text())
        if domain:
            author["email_domain"] = "@" + domain[1]
    for selector, field, attr in (
        ("#gsc_prf_pup-img", "url_picture", "src"),
        ("#gsc_prf_ivh a", "homepage", "href"),
    ):
        tag = page.select_one(selector)
        if tag and tag.get(attr):
            author[field] = tag[attr]
    years = page.select(".gsc_md_hist_b .gsc_g_t")
    counts = page.select(".gsc_md_hist_b .gsc_g_al")
    if years and len(years) == len(counts):
        author["cites_per_year"] = {
            year.get_text(strip=True): number(count.get_text(strip=True))
            for year, count in zip(years, counts)
        }
    return author


def parse_publication(row, scholar_id):
    link = row.select_one("a.gsc_a_at[href]")
    count = row.select_one("a.gsc_a_ac[href]")
    if not link or not link.get_text(strip=True) or count is None:
        raise ValueError("Incomplete Scholar publication row")
    query = parse_qs(urlsplit(link["href"]).query)
    paper_id = query.get("citation_for_view", [""])[0]
    if not paper_id.startswith(scholar_id + ":") or not paper_id.split(":", 1)[1]:
        raise ValueError("Unexpected Scholar publication ID")

    bib = {"title": link.get_text(strip=True)}
    year = row.select_one(".gsc_a_y")
    if year and year.get_text(strip=True):
        bib["pub_year"] = year.get_text(strip=True)
    details = row.select(".gsc_a_t .gs_gray")
    if len(details) >= 2:
        bib["citation"] = details[1].get_text().strip()

    # Scholar uses an empty link for uncited articles. Missing data is not a zero.
    text = count.get_text(strip=True)
    citations = 0 if not text and not count["href"] else number(text)
    paper = {
        "container_type": "Publication",
        "source": "AUTHOR_PUBLICATION_ENTRY",
        "filled": False,
        "author_pub_id": paper_id,
        "bib": bib,
        "num_citations": citations,
    }
    if count.get("href"):
        paper["citedby_url"] = count["href"]
        cites = parse_qs(urlsplit(count["href"]).query).get("cites")
        if cites:
            paper["cites_id"] = cites[0].split(",")
    return paper


def collect(scholar_id, fetch=fetch_page):
    if not re.fullmatch(r"[A-Za-z0-9_-]+", scholar_id):
        raise ValueError("Missing or invalid GOOGLE_SCHOLAR_ID")
    author = None
    for _ in range(50):
        start = len(author["publications"]) if author else 0
        page = BeautifulSoup(fetch(scholar_id, start), "html.parser")
        if author is None:
            author = profile_info(page, scholar_id)
        rows = page.select("#gsc_a_b tr.gsc_a_tr")
        more = page.select_one("#gsc_bpf_more")
        if not rows or more is None:
            raise ValueError("Incomplete Scholar page; keeping the previous data")
        page_range = page.select_one("#gsc_a_nn")
        if page_range:
            bounds = re.findall(r"[0-9]+", page_range.get_text().replace(",", ""))
            if list(map(int, bounds)) != [start + 1, start + len(rows)]:
                raise ValueError("Scholar article range does not match the rows received")
        for row in rows:
            paper = parse_publication(row, scholar_id)
            paper_id = paper["author_pub_id"]
            if paper_id in author["publications"]:
                raise ValueError("Repeated Scholar page or publication ID")
            author["publications"][paper_id] = paper
        if more.has_attr("disabled"):
            author["updated"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
            return author
    raise ValueError("Scholar pagination did not finish")


def publish_files(author, directory):
    badge = {
        "schemaVersion": 1,
        "label": "citations",
        "message": str(author["citedby"]),
        "updated_at": author["updated"],
    }
    directory.mkdir(parents=True, exist_ok=True)
    for filename, payload in (("gs_data.json", author), ("gs_data_shieldsio.json", badge)):
        (directory / filename).write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")


if __name__ == "__main__":
    data = collect(os.environ["GOOGLE_SCHOLAR_ID"])
    publish_files(data, Path("results"))
    print(f"Collected {len(data['publications'])} publications and {data['citedby']} citations")

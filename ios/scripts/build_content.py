#!/usr/bin/env python3
"""Build offline app content and stay-check vectors from repository sources.

Standard library only. Run from repository root:
    python3 ios/scripts/build_content.py
"""
from __future__ import annotations

import hashlib
import html
import json
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[2]
OUT_CONTENT = ROOT / "ios/RemoteAINomads/Resources/content.json"
OUT_VECTORS = ROOT / "ios/RemoteAINomadsTests/Resources/stay_check_vectors.json"

GUIDE_META = [
    ("entry-and-work", "入境与工作", True),
    ("choose-a-base", "选址", False),
    ("first-week-checklist", "落地", False),
    ("destination-notes", "目的地", False),
    ("resources", "资源", False),
    ("seasonal-2027-01", "季节", False),
    ("asia", "区域", False),
    ("europe-africa", "区域", False),
    ("americas", "区域", False),
    ("china-communities", "社群", False),
]


def sha256_text(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def clean_inline(text: str) -> str:
    text = re.sub(r"<[^>]+>", "", text)
    text = html.unescape(text)
    text = re.sub(r"!\[([^\]]*)\]\([^)]*\)", "", text)
    text = re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", text)
    text = re.sub(r"\[([^\]]+)\]\[[^\]]*\]", r"\1", text)
    text = text.replace("**", "").replace("__", "").replace("`", "")
    text = re.sub(r"(?<!\w)\*(?!\s)([^*]+)\*(?!\w)", r"\1", text)
    text = re.sub(r"\s+", " ", text)
    return text.strip()


def join_lines(lines: list[str]) -> str:
    result = ""
    for line in lines:
        line = clean_inline(line)
        if not line:
            continue
        if only_separator(line):
            continue
        if not result:
            result = line
        elif result[-1].isascii() and result[-1].isalnum() and line[0].isascii() and line[0].isalnum():
            result += " " + line
        else:
            result += line
    return result


def only_separator(line: str) -> bool:
    if re.fullmatch(r"[\s·•|/\-–—]+", line):
        return True
    return False


def parse_markdown(path: Path, guide_id: str, category: str, related: bool):
    raw = path.read_text(encoding="utf-8")
    lines = raw.splitlines()
    blocks = []
    title = None
    i = 0
    paragraph: list[str] = []
    quote: list[str] = []

    def flush_paragraph():
        nonlocal paragraph
        if paragraph:
            text = join_lines(paragraph)
            if text and "返回首页" not in text and text not in {"·"}:
                blocks.append({"type": "paragraph", "text": text})
            paragraph = []

    def flush_quote():
        nonlocal quote
        if quote:
            text = join_lines(quote)
            if text:
                blocks.append({"type": "quote", "text": text})
            quote = []

    while i < len(lines):
        line = lines[i].rstrip()
        stripped = line.strip()
        if stripped.startswith("```") or stripped.startswith("~~~"):
            flush_paragraph(); flush_quote()
            marker = stripped[:3]
            i += 1
            code_lines = []
            while i < len(lines) and not lines[i].strip().startswith(marker):
                code_lines.append(lines[i])
                i += 1
            i += 1
            blocks.append({"type": "quote", "text": " ".join(code_lines).strip()})
            continue
        if stripped.startswith("<!--"):
            flush_paragraph(); flush_quote()
            while i < len(lines) and "-->" not in lines[i]:
                i += 1
            i += 1
            continue
        heading = re.match(r"^(#{1,4})\s+(.*)$", stripped)
        if heading:
            flush_paragraph(); flush_quote()
            level = len(heading.group(1))
            text = clean_inline(heading.group(2))
            if level == 1 and title is None:
                title = text
            elif text:
                blocks.append({"type": "heading", "level": level, "text": text})
            i += 1
            continue
        if stripped.startswith("|") and stripped.endswith("|"):
            flush_paragraph(); flush_quote()
            rows = []
            while i < len(lines) and lines[i].strip().startswith("|"):
                row_text = lines[i].strip().strip("|")
                cells = [clean_inline(cell) for cell in row_text.split("|")]
                if not all(re.fullmatch(r":?-{2,}:?", cell.strip()) for cell in cells if cell.strip()):
                    if any(cells):
                        rows.append(cells)
                i += 1
            if rows:
                blocks.append({"type": "table", "rows": rows})
            continue
        if stripped.startswith(">"):
            flush_paragraph()
            content = stripped[1:].strip()
            if content:
                quote.append(content)
            i += 1
            continue
        if re.match(r"^([-*+]|\d+\.)\s+", stripped):
            flush_paragraph(); flush_quote()
            item = re.sub(r"^([-*+]|\d+\.)\s+", "", stripped)
            blocks.append({"type": "bullet", "text": clean_inline(item)})
            i += 1
            continue
        if not stripped:
            flush_paragraph(); flush_quote()
            i += 1
            continue
        if stripped.startswith("<") and stripped.endswith(">") and "<http" in stripped:
            i += 1
            continue
        paragraph.append(stripped)
        i += 1
    flush_paragraph(); flush_quote()
    if title is None:
        title = guide_id
    if not category:
        category = "指南"
    summary = ""
    for block in blocks:
        if block["type"] == "paragraph" and len(block["text"]) > 12:
            summary = block["text"][:110] + ("…" if len(block["text"]) > 110 else "")
            break
    return {
        "id": guide_id,
        "title": title,
        "category": category,
        "summary": summary,
        "relatedStayCheck": related,
        "sources": [],
        "blocks": blocks,
    }


def html_paragraphs(markup: str) -> list[str]:
    parts = re.findall(r"<p[^>]*>(.*?)</p>", markup, flags=re.S)
    if not parts:
        parts = [markup]
    result = []
    for part in parts:
        text = clean_inline(part)
        if text:
            result.append(text)
    return result


def load_editorial():
    path = ROOT / "web/content/editorial-50/permission-tools.json"
    raw = path.read_text(encoding="utf-8")
    data = json.loads(raw)
    guides = []
    stay_numbers = {31, 32, 33, 34, 35, 36, 37, 40}
    for article in sorted(data.get("articles", []), key=lambda a: a.get("number", 0)):
        blocks = [{"type": "paragraph", "text": clean_inline(article.get("lede", ""))}] if article.get("lede") else []
        for section in article.get("sections", []):
            if section.get("title"):
                blocks.append({"type": "heading", "level": 2, "text": clean_inline(section["title"])})
            for para in html_paragraphs(section.get("html", "")):
                blocks.append({"type": "paragraph", "text": para})
        sources = [
            {"title": s.get("title", ""), "url": s.get("url", ""), "scope": s.get("scope", ""), "checkedOn": s.get("checkedOn", "")}
            for s in article.get("sources", [])
        ]
        guides.append({
            "id": f"article-{article.get('number')}",
            "title": clean_inline(article.get("title", "")),
            "category": "签证与停留" if article.get("number") in stay_numbers else "编辑专题",
            "summary": clean_inline(article.get("summary", "")),
            "relatedStayCheck": article.get("number") in stay_numbers,
            "sources": sources,
            "blocks": blocks,
        })
    return guides, raw


def main():
    dest_raw = (ROOT / "data/destinations.json").read_text(encoding="utf-8")
    dest = json.loads(dest_raw)
    cities = []
    for item in dest.get("destinations", []):
        prices = []
        for price in item.get("price_observations", []) or []:
            prices.append({
                "amount": price.get("amount"),
                "currency": price.get("currency", ""),
                "period": price.get("period", ""),
                "sourceDate": price.get("source_date", ""),
                "sourceDateKind": price.get("source_date_kind", ""),
                "scope": price.get("scope", ""),
                "isEstimate": bool(price.get("not_a_city_average", False)),
            })
        cities.append({
            "id": item.get("id", ""),
            "name": item.get("name", ""),
            "country": item.get("country", ""),
            "timezone": item.get("timezone", ""),
            "recommendationFor": item.get("recommendation_for", ""),
            "seasonalChoice": item.get("seasonal_choice", ""),
            "areasToCompare": item.get("areas_to_compare", ""),
            "goodFit": item.get("good_fit", ""),
            "caveats": item.get("caveats", ""),
            "monthlyTotalBudget": item.get("monthly_total_budget"),
            "budgetGap": item.get("budget_gap", ""),
            "prices": prices,
        })
    guides = []
    guide_sources = []
    for guide_id, category, related in GUIDE_META:
        path = ROOT / "guides" / f"{guide_id}.md"
        if not path.exists():
            raise SystemExit(f"missing guide: {path}")
        raw = path.read_text(encoding="utf-8")
        guide_sources.append({"id": guide_id, "sha256": sha256_text(raw)})
        guides.append(parse_markdown(path, guide_id, category, related))
    editorial, editorial_raw = load_editorial()
    guides.extend(editorial)
    content = {
        "schemaVersion": 1,
        "updatedOn": dest.get("updated_on", ""),
        "editorialNote": dest.get("recommendations_are", ""),
        "sourceHashes": {
            "destinations": sha256_text(dest_raw),
            "editorial": sha256_text(editorial_raw),
            "guides": guide_sources,
        },
        "cities": cities,
        "guides": guides,
    }
    OUT_CONTENT.parent.mkdir(parents=True, exist_ok=True)
    OUT_CONTENT.write_text(json.dumps(content, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    cases_raw = (ROOT / "docs/stay-check-v1/cases.json").read_text(encoding="utf-8")
    OUT_VECTORS.parent.mkdir(parents=True, exist_ok=True)
    OUT_VECTORS.write_text(cases_raw, encoding="utf-8")
    print(json.dumps({
        "cities": len(cities),
        "guides": len(guides),
        "content_bytes": OUT_CONTENT.stat().st_size,
        "content_sha256": hashlib.sha256(OUT_CONTENT.read_bytes()).hexdigest(),
        "vectors_sha256": hashlib.sha256(OUT_VECTORS.read_bytes()).hexdigest(),
    }, ensure_ascii=False))


if __name__ == "__main__":
    main()

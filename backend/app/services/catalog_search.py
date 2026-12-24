"""Elasticsearch narrows the public catalog. SQL remains authoritative for every offer."""
import asyncio
import json
import logging
from collections.abc import Callable

import httpx
from sqlalchemy.exc import SQLAlchemyError

from ..config import settings

logger = logging.getLogger(__name__)
Documents = dict[int, tuple[int, str]]
MAPPING = {"mappings": {"dynamic": "strict", "properties": {
    "shop_id": {"type": "integer"},
    "terms": {"type": "text", "analyzer": "whitespace"},
}}}
LIMIT = 250


def _client(timeout: float):
    url = httpx.URL(settings.elasticsearch_url)
    key = settings.elasticsearch_api_key.get_secret_value()
    if url.username or url.password or not url.host or url.query or url.fragment:
        raise ValueError("Invalid Elasticsearch endpoint")
    if url.scheme != "https" and not (url.scheme == "http" and not key and url.host in
                                     {"127.0.0.1", "localhost", "elasticsearch", "::1"}):
        raise ValueError("Elasticsearch requires HTTPS outside local development")
    return httpx.Client(base_url=str(url).rstrip("/") + "/" + settings.elasticsearch_index + "/",
                        headers={"Authorization": f"ApiKey {key}"} if key else {},
                        timeout=timeout, follow_redirects=False)


def sync(previous: Documents, current: Documents):
    """Upsert only changed public names/brands. Never send stock, customers, or coordinates."""
    with _client(6) as client:
        check = client.head("")
        if check.status_code == 404:
            created = client.put("", json=MAPPING)
            if created.status_code != 400 or created.json().get("error", {}).get("type") != "resource_already_exists_exception":
                created.raise_for_status()
            previous = {}
        else:
            check.raise_for_status()
        changed = [pid for pid, doc in current.items() if previous.get(pid) != doc]
        changed.extend(previous.keys() - current.keys())
        for offset in range(0, len(changed), 500):
            lines = []
            for pid in changed[offset:offset + 500]:
                if pid not in current:
                    lines.append(json.dumps({"delete": {"_id": str(pid)}}))
                    continue
                shop_id, terms = current[pid]
                lines.append(json.dumps({"index": {"_id": str(pid)}}))
                lines.append(json.dumps({"shop_id": shop_id, "terms": terms}))
            response = client.post("_bulk", params={"refresh": "wait_for"},
                                   headers={"Content-Type": "application/x-ndjson"},
                                   content=("\n".join(lines) + "\n").encode())
            if response.raise_for_status().json()["errors"]:
                raise ValueError("Incomplete catalog update")


async def maintain_index(snapshot: Callable[[], Documents]):
    previous: Documents = {}
    while True:
        try:
            current = await asyncio.to_thread(snapshot)
            await asyncio.to_thread(sync, previous, current)
            previous = current
        except (SQLAlchemyError, httpx.HTTPError, ValueError, KeyError, TypeError):
            logger.warning("Catalog indexing failed. Will retry in one minute.")
        await asyncio.sleep(60)


def candidates(terms: set[str], shop_id: int | None) -> set[int] | None:
    """No shortlist on outage, warm-up or truncation. Never drop a closer shop at a result cap."""
    if not settings.elasticsearch_url:
        return None
    condition = {"must": [{"match": {"terms": {
        "query": " ".join(sorted(terms)), "operator": "and", "fuzziness": "AUTO:3,7",
        "fuzzy_transpositions": True, "max_expansions": 50,
    }}}]}
    if shop_id is not None:
        condition["filter"] = [{"term": {"shop_id": shop_id}}]
    try:
        with _client(2) as client:
            response = client.post("_search", json={"query": {"bool": condition}, "size": LIMIT + 1,
                                                     "_source": False, "track_total_hits": False})
            data = response.raise_for_status().json()
        hits = data["hits"]["hits"]
        if not hits or len(hits) > LIMIT or data["timed_out"] or data["_shards"]["failed"]:
            return None
        return {int(hit["_id"]) for hit in hits}
    except (httpx.HTTPError, ValueError, KeyError, TypeError):
        logger.warning("Elasticsearch unavailable. Checking the catalog directly.")
        return None


def edit_cost(term: str, word: str) -> int | None:
    """Bounded adjacent-transposition distance for SQL fallback and stale-hit validation."""
    if term == word:
        return 0
    if {term, word} == {"soap", "soup"} or any(c.isdigit() for c in term + word):
        return None
    limit = 2 if len(term) >= 7 else 1
    if min(len(term), len(word)) < 3 or max(len(term), len(word)) < 4 or abs(len(term) - len(word)) > limit:
        return None
    prev = list(range(len(word) + 1))
    older = []
    for i, letter in enumerate(term, 1):
        row = [i]
        for j, other in enumerate(word, 1):
            cost = min(row[j - 1] + 1, prev[j] + 1, prev[j - 1] + (letter != other))
            if i > 1 and j > 1 and letter == word[j - 2] and term[i - 2] == other:
                cost = min(cost, older[j - 2] + 1)
            row.append(cost)
        if min(row) > limit:
            return None
        older, prev = prev, row
    return prev[-1] if prev[-1] <= limit else None


def match_cost(terms: set[str], name: set[str], brand: set[str], prepared: set[str]) -> int | None:
    tokens = name | brand
    matched = terms & tokens
    cost = 0
    for term in sorted(terms - matched):
        options = [(edits, word not in name, word) for word in tokens - matched
                   if (edits := edit_cost(term, word)) is not None]
        if not options:
            return None
        edits, _, token = min(options)
        cost += edits
        matched.add(token)
    if not matched & name or (name & prepared) - matched:
        return None
    return cost

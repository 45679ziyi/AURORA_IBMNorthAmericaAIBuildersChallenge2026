"""Render every screen for every demo persona and fail on machine strings.

The showpiece brief (S0 item 6) asks for a test that no rendered screen shows
``NaN``, ``undefined``, ``[object Object]``, ``svc-``, ``record —`` or
``incident ›``. This is that gate.

Usage (backend :8000, Vite :5173):
    cd frontend && python3 scripts/text_sweep.py
Exit code 1 on any hit. The script never mutates app data.
"""
from __future__ import annotations

import argparse
import sys
import urllib.request

from playwright.sync_api import sync_playwright

ROUTES = [
    "/", "/planner", "/tasks", "/campus", "/assistant", "/privacy", "/inbox",
    "/faculty", "/facilities", "/acadops", "/it", "/org", "/trust", "/events/incident",
]
PERSONAS = [
    "student_alex", "faculty_jordan", "facilities_morgan",
    "acadops_taylor", "it_casey", "org_riley",
]
BAD = ["NaN", "undefined", "[object Object]", "svc-", "record —", "incident ›"]


def reachable(url: str) -> bool:
    try:
        urllib.request.urlopen(url, timeout=3)
        return True
    except Exception:
        return False


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="http://localhost:5173")
    ap.add_argument("--quick", action="store_true", help="student + facilities, main routes only")
    args = ap.parse_args()

    if not reachable(args.base):
        print(f"Frontend not reachable at {args.base}.")
        return 2

    routes = ROUTES[:7] if args.quick else ROUTES
    personas = ["student_alex", "facilities_morgan"] if args.quick else PERSONAS
    hits: list[str] = []
    checked = 0

    with sync_playwright() as p:
        browser = p.chromium.launch()
        for persona in personas:
            ctx = browser.new_context(
                viewport={"width": 1440, "height": 900},
                reduced_motion="reduce",
            )
            ctx.add_init_script(
                "try {"
                "if (!sessionStorage.getItem('aurora-demo-tenant'))"
                "  sessionStorage.setItem('aurora-demo-tenant', 'sbu_demo');"
                f"sessionStorage.setItem('aurora-demo-actor', '{persona}');"
                "sessionStorage.setItem('aurora-opening-seen', '1');"
                "localStorage.setItem('aurora-theme', 'dark');"
                "} catch (e) {}"
            )
            page = ctx.new_page()
            for route in routes:
                page.goto(args.base + route, wait_until="networkidle", timeout=45_000)
                page.wait_for_timeout(350)
                text = page.locator("body").inner_text()
                checked += 1
                for token in BAD:
                    if token in text:
                        i = text.find(token)
                        snippet = text[max(0, i - 80):i + 100].replace("\n", " | ")
                        hits.append(f"{persona} {route}: {token!r} … {snippet}")
            ctx.close()
        browser.close()

    if hits:
        print(f"FAIL: {len(hits)} bad strings across {checked} renders")
        for h in hits:
            print("  -", h)
        return 1

    print(f"OK: {checked} renders, none of {BAD} present")
    return 0


if __name__ == "__main__":
    sys.exit(main())

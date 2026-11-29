"""Capture the showpiece screenshots from the REAL app.

For each tenant and virtual time it starts the Connected Campus Day through
`POST /sim/start`, advances with `POST /sim/advance`, then loads the app with
the requested demo persona (session storage, so no backend state is mutated by
the screenshot itself) and captures a viewport screenshot.

Usage (backend on :8000, Vite on :5173):
    cd frontend && python3 scripts/visual_shots.py
Writes PNGs plus manifest.json to docs/screenshots/showpiece/.
"""
from __future__ import annotations

import argparse
import json
import urllib.error
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT.parent / "docs" / "screenshots" / "showpiece"
API = "http://127.0.0.1:8000/api/v1"
BASE = "http://localhost:5173"

# (tenant, virtual time, path, persona, slug)
SCREENS = [
    ("sbu_demo", "07:30", "/", "student_alex", "today"),
    ("sbu_demo", "10:10", "/", "student_alex", "today"),
    ("sbu_demo", "10:40", "/events/incident", "facilities_morgan", "spine-facilities"),
    ("sbu_demo", "10:40", "/events/incident", "student_alex", "spine-student"),
    ("sbu_demo", "12:20", "/", "student_alex", "today"),
    ("sbu_demo", "12:20", "/facilities", "facilities_morgan", "facilities"),
    ("sbu_demo", "12:20", "/events/incident", "facilities_morgan", "spine-facilities"),
    ("sbu_demo", "12:20", "/events/incident", "student_alex", "spine-student"),
    ("sbu_demo", "16:15", "/facilities", "facilities_morgan", "facilities"),
    ("rhine_demo", "12:20", "/", "student_alex", "today"),
    ("rhine_demo", "12:20", "/facilities", "facilities_morgan", "facilities"),
    ("rhine_demo", "12:20", "/events/incident", "facilities_morgan", "spine-facilities"),
    ("rhine_demo", "13:35", "/", "student_alex", "today"),
    ("rhine_demo", "13:35", "/facilities", "facilities_morgan", "facilities"),
    ("rhine_demo", "13:35", "/events/incident", "student_alex", "spine-student"),
    ("sbu_demo", "12:20", "/faculty", "faculty_jordan", "faculty"),
    ("sbu_demo", "12:20", "/trust", "facilities_morgan", "trust"),
    ("rhine_demo", "13:35", "/trust", "facilities_morgan", "trust"),
]

# Element-level captures for the full-width visuals that sit below the fold.
DETAILS = [
    ("sbu_demo", "12:20", "/", "student_alex", ".viz-frame:has(.dt-svg)", "day-timeline"),
    ("sbu_demo", "12:20", "/trust", "student_alex", ".viz-frame:has(.pw-grid)", "portability"),
    ("rhine_demo", "13:35", "/trust", "student_alex", ".viz-frame:has(.pw-grid)", "portability"),
    ("sbu_demo", "12:20", "/facilities", "facilities_morgan", ".ops-heatmap", "heatmap"),
    ("sbu_demo", "12:20", "/trust", "facilities_morgan", ".viz-frame:has(.vd-grid)", "verification"),
]

VIEWPORTS = {
    "desktop": {"width": 1440, "height": 900},
    "mobile": {"width": 390, "height": 844},
}


def _request(path: str, tenant: str, actor: str, body: dict | None = None) -> dict:
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(
        API + path,
        data=data,
        method="POST" if body is not None else "GET",
        headers={
            "Content-Type": "application/json",
            "X-Demo-Tenant": tenant,
            "X-Demo-Actor": actor,
        },
    )
    with urllib.request.urlopen(req, timeout=20) as res:
        return json.loads(res.read())


def start_and_advance(tenant: str, at: str) -> None:
    _request("/sim/start", tenant, "student_alex", {"scenario_id": "connected_campus_day"})
    _request("/sim/advance", tenant, "student_alex", {"to": at})


def main() -> int:
    global BASE, API
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default=BASE)
    ap.add_argument("--api", default=API)
    ap.add_argument("--theme", default="dark", choices=["dark", "light"])
    ap.add_argument("--viewport", default="desktop", choices=list(VIEWPORTS))
    ap.add_argument("--all-themes", action="store_true")
    args = ap.parse_args()

    BASE, API = args.base.rstrip("/"), args.api.rstrip("/")
    OUT.mkdir(parents=True, exist_ok=True)
    manifest = []

    combos = [(args.viewport, args.theme)]
    if args.all_themes:
        combos = [(vp, th) for vp in VIEWPORTS for th in ("dark", "light")]

    with sync_playwright() as p:
        browser = p.chromium.launch()
        current = None
        for tenant, at, path, persona, slug in SCREENS:
            # Only re-run the day when the tenant/time pair changes.
            if current != (tenant, at):
                start_and_advance(tenant, at)
                current = (tenant, at)

            for vp_name, theme in combos:
                ctx = browser.new_context(
                    viewport=VIEWPORTS[vp_name],
                    color_scheme=theme,
                    reduced_motion="reduce",
                )
                ctx.add_init_script(
                    "try {"
                    f"sessionStorage.setItem('aurora-demo-tenant', '{tenant}');"
                    f"sessionStorage.setItem('aurora-demo-actor', '{persona}');"
                    "sessionStorage.setItem('aurora-opening-seen', '1');"
                    f"localStorage.setItem('aurora-theme', '{theme}');"
                    "} catch (e) {}"
                )
                page = ctx.new_page()
                page.goto(BASE + path, wait_until="networkidle", timeout=45_000)
                page.wait_for_timeout(1200)
                name = f"{tenant}_{at.replace(':', '')}_{slug}_{vp_name}_{theme}.png"
                page.screenshot(path=str(OUT / name))
                manifest.append({
                    "file": name, "tenant": tenant, "at": at, "path": path,
                    "persona": persona, "viewport": vp_name, "theme": theme,
                })
                ctx.close()
        # Element-level details (desktop only: these are wide SVGs).
        current = None
        for tenant, at, path, persona, selector, slug in DETAILS:
            if current != (tenant, at):
                start_and_advance(tenant, at)
                current = (tenant, at)
            for theme in ("dark", "light"):
                ctx = browser.new_context(
                    viewport=VIEWPORTS["desktop"], color_scheme=theme, reduced_motion="reduce",
                )
                ctx.add_init_script(
                    "try {"
                    f"sessionStorage.setItem('aurora-demo-tenant', '{tenant}');"
                    f"sessionStorage.setItem('aurora-demo-actor', '{persona}');"
                    "sessionStorage.setItem('aurora-opening-seen', '1');"
                    f"localStorage.setItem('aurora-theme', '{theme}');"
                    "} catch (e) {}"
                )
                page = ctx.new_page()
                page.goto(BASE + path, wait_until="networkidle", timeout=45_000)
                page.wait_for_timeout(900)
                name = f"{tenant}_{at.replace(':', '')}_{slug}_desktop_{theme}.png"
                page.locator(selector).first.screenshot(path=str(OUT / name))
                manifest.append({
                    "file": name, "tenant": tenant, "at": at, "path": path,
                    "persona": persona, "viewport": "desktop", "theme": theme,
                    "detail": selector,
                })
                ctx.close()

        browser.close()

    (OUT / "manifest.json").write_text(json.dumps(manifest, indent=2))
    print(f"wrote {len(manifest)} screenshots to {OUT}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

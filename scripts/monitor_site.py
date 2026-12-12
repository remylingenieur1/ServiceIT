import asyncio
import json
import os
import socket
import ssl
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path

from playwright.async_api import async_playwright


SITE_BASE = "https://remylingenieur1.github.io/SwissIT/"
SITE_PAGES = (
    "index.html",
    "services.html",
    "contact.html",
    "support.html",
    "collaborateurs.html",
    "privacy.html",
    "terms.html",
    "dashboard.html",
    "dashboard-password-setup.html",
)
BOTPRESS_CONFIG = (
    "https://vdk-viber-runtime-prod.bot.botpress.host/edge/bots/"
    "5758223f-2d2c-4355-9910-04717bbd2558/config"
)
WEB3FORMS_SUBMIT = "https://api.web3forms.com/submit"
GITHUB_RUNS = (
    "https://api.github.com/repos/remylingenieur1/SwissIT/actions/runs"
    "?per_page=100&exclude_pull_requests=true"
)
HOSTS = (
    "remylingenieur1.github.io",
    "api.web3forms.com",
    "vdk-viber-runtime-prod.bot.botpress.host",
    "swissit.goatcounter.com",
    "api.github.com",
)
SLOW_RESPONSE_MS = 5000
TLS_WARNING_DAYS = 21
PAGES_DEPLOYMENT_STALE_AFTER_MINUTES = 10
USER_AGENT = "SwissIT-Monitor/1.0"

results = []
html_pages = {}


class LinkCollector(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links = []

    def handle_starttag(self, tag, attrs):
        attributes = dict(attrs)
        if tag in {"a", "link"}:
            value = attributes.get("href")
        elif tag in {"img", "script", "iframe", "source"}:
            value = attributes.get("src")
        else:
            value = None
        if value:
            self.links.append(value)


def add_result(name, status, detail):
    results.append({"name": name, "status": status, "detail": str(detail)})


def fetch(url, timeout=15, headers=None):
    request = urllib.request.Request(
        url,
        headers={"User-Agent": USER_AGENT, **(headers or {})},
    )
    started = time.monotonic()
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return response.status, response.read(), (time.monotonic() - started) * 1000
    except urllib.error.HTTPError as error:
        return error.code, error.read(), (time.monotonic() - started) * 1000


def report_http(name, url, allowed_statuses):
    try:
        status, body, duration_ms = fetch(url)
        if status not in allowed_statuses:
            add_result(name, "failed", f"HTTP {status}")
        elif duration_ms >= SLOW_RESPONSE_MS:
            add_result(name, "warning", f"HTTP {status}, {round(duration_ms)} ms")
        else:
            add_result(name, "ok", f"HTTP {status}, {round(duration_ms)} ms")
        return status, body, duration_ms
    except (OSError, TimeoutError, urllib.error.URLError) as error:
        add_result(name, "failed", f"Network error: {error}")
        return None, b"", None


def check_site_pages():
    for path in SITE_PAGES:
        url = urllib.parse.urljoin(SITE_BASE, path)
        status, body, _ = report_http(f"Page: {path}", url, set(range(200, 300)))
        if status is not None and 200 <= status < 300:
            html_pages[url] = body.decode("utf-8", errors="replace")


def internal_links():
    base = urllib.parse.urlparse(SITE_BASE)
    prefix = base.path
    links = set()
    for page_url, content in html_pages.items():
        parser = LinkCollector()
        parser.feed(content)
        for reference in parser.links:
            resolved = urllib.parse.urljoin(page_url, reference)
            parsed = urllib.parse.urlparse(resolved)
            if parsed.scheme not in {"http", "https"} or parsed.netloc != base.netloc:
                continue
            if not parsed.path.startswith(prefix):
                continue
            links.add(urllib.parse.urlunparse(parsed._replace(fragment="")))
    return links


def check_internal_links():
    links = internal_links()

    def check(url):
        try:
            status, _, _ = fetch(url)
            return url, status, None
        except (OSError, TimeoutError, urllib.error.URLError) as error:
            return url, None, str(error)

    with ThreadPoolExecutor(max_workers=8) as executor:
        checks = list(executor.map(check, sorted(links)))

    broken = []
    for url, status, error in checks:
        if error or status is None or not 200 <= status < 300:
            broken.append(f"{url} ({error or f'HTTP {status}'})")
    if broken:
        add_result("Internal links", "failed", "; ".join(broken[:10]))
    else:
        add_result("Internal links", "ok", f"{len(checks)} internal links responded")


def check_services():
    report_http("Web3Forms endpoint", WEB3FORMS_SUBMIT, {200, 400, 405})
    status, body, duration = report_http("Botpress config", BOTPRESS_CONFIG, {200})
    if status == 200:
        try:
            json.loads(body)
        except json.JSONDecodeError:
            add_result("Botpress config JSON", "failed", "Response was not valid JSON")
        else:
            add_result("Botpress config JSON", "ok", f"Valid JSON, {round(duration or 0)} ms")
    report_http(
        "GoatCounter site",
        "https://swissit.goatcounter.com/",
        set(range(200, 400)),
    )


def check_dns():
    for host in HOSTS:
        try:
            addresses = sorted({
                result[4][0]
                for result in socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)
            })
            add_result(f"DNS: {host}", "ok", f"{len(addresses)} address(es) resolved")
        except OSError as error:
            add_result(f"DNS: {host}", "failed", str(error))


def check_tls():
    context = ssl.create_default_context()
    for host in HOSTS:
        try:
            with socket.create_connection((host, 443), timeout=12) as raw_socket:
                with context.wrap_socket(raw_socket, server_hostname=host) as connection:
                    certificate = connection.getpeercert()
            expires = datetime.strptime(
                certificate["notAfter"], "%b %d %H:%M:%S %Y %Z"
            ).replace(tzinfo=timezone.utc)
            days_left = (expires - datetime.now(timezone.utc)).days
            if days_left <= 0:
                add_result(f"TLS: {host}", "failed", "Certificate expired")
            elif days_left <= TLS_WARNING_DAYS:
                add_result(f"TLS: {host}", "warning", f"Expires in {days_left} days")
            else:
                add_result(f"TLS: {host}", "ok", f"Expires in {days_left} days")
        except (OSError, ssl.SSLError, KeyError, ValueError) as error:
            add_result(f"TLS: {host}", "failed", str(error))


def check_github_actions():
    token = os.environ.get("GITHUB_TOKEN")
    if not token:
        add_result("GitHub Actions", "warning", "GITHUB_TOKEN is not available")
        return
    try:
        status, body, _ = fetch(
            GITHUB_RUNS,
            headers={
                "Accept": "application/vnd.github+json",
                "Authorization": f"Bearer {token}",
                "X-GitHub-Api-Version": "2022-11-28",
            },
        )
        if status != 200:
            add_result("GitHub Pages deployment", "failed", f"GitHub API HTTP {status}")
            return
        runs = json.loads(body).get("workflow_runs", [])
    except (OSError, TimeoutError, urllib.error.URLError, json.JSONDecodeError) as error:
        add_result("GitHub Pages deployment", "failed", f"GitHub API error: {error}")
        return

    pages_run = next(
        (run for run in runs if "pages-build-deployment" in run.get("path", "")),
        None,
    )
    if not pages_run:
        add_result("GitHub Pages deployment", "warning", "No Pages deployment run found")
    elif pages_run.get("status") != "completed":
        started_at = pages_run.get("run_started_at") or pages_run.get("created_at")
        try:
            started = datetime.fromisoformat(started_at.replace("Z", "+00:00"))
            if started.tzinfo is None:
                raise ValueError("Deployment start time has no timezone")
        except (AttributeError, ValueError):
            add_result(
                "GitHub Pages deployment",
                "warning",
                "Latest deployment is running; start time is unavailable",
            )
        else:
            elapsed_seconds = max(
                0,
                (datetime.now(timezone.utc) - started.astimezone(timezone.utc)).total_seconds(),
            )
            if elapsed_seconds >= PAGES_DEPLOYMENT_STALE_AFTER_MINUTES * 60:
                add_result(
                    "GitHub Pages deployment",
                    "warning",
                    f"Latest deployment is still running after {round(elapsed_seconds / 60)} min",
                )
            else:
                add_result(
                    "GitHub Pages deployment",
                    "ok",
                    f"Deployment in progress ({round(elapsed_seconds)} s)",
                )
    elif pages_run.get("conclusion") == "success":
        add_result("GitHub Pages deployment", "ok", "Latest deployment succeeded")
    else:
        add_result(
            "GitHub Pages deployment",
            "failed",
            f"Latest deployment: {pages_run.get('conclusion') or 'unknown'}",
        )


async def check_browser():
    try:
        async with async_playwright() as playwright:
            browser = await playwright.chromium.launch()
            context = await browser.new_context()
            await context.add_init_script(
                'Object.defineProperty(navigator, "doNotTrack", { get: () => "1" });'
            )
            for path in SITE_PAGES:
                url = urllib.parse.urljoin(SITE_BASE, path)
                page = await context.new_page()
                errors = []
                page.on("pageerror", lambda error: errors.append(str(error)))

                def on_console(message):
                    source_url = message.location.get("url", "")
                    if message.type == "error" and source_url.startswith(SITE_BASE):
                        errors.append(f"Console error: {message.text}")

                page.on("console", on_console)
                response = None
                try:
                    response = await page.goto(
                        url,
                        wait_until="domcontentloaded",
                        timeout=20000,
                    )
                    await page.wait_for_timeout(1000)
                except Exception as error:
                    errors.append(str(error))
                finally:
                    await page.close()

                if response is None or response.status >= 400:
                    add_result(
                        f"Browser: {path}",
                        "failed",
                        f"Page load failed{f' (HTTP {response.status})' if response else ''}",
                    )
                elif errors:
                    add_result(f"Browser: {path}", "failed", "; ".join(errors[:3]))
                else:
                    add_result(f"Browser: {path}", "ok", "No uncaught JavaScript errors")
            await context.close()
            await browser.close()
    except Exception as error:
        add_result("Browser checks", "failed", f"Playwright error: {error}")


def send_email_alert(access_key, health, issues):
    subject = (
        "[SwissIT] Surveillance rétablie"
        if health == "healthy"
        else "[SwissIT] Problème de surveillance détecté"
    )
    details = "\n".join(f"- {item['name']}: {item['detail']}" for item in issues)
    message = (
        f"État de la surveillance SwissIT : {health}\n"
        f"Vérification : {datetime.now(timezone.utc).isoformat()}\n\n"
        f"{details or 'Tous les contrôles sont de nouveau opérationnels.'}\n\n"
        "Rapport détaillé : https://github.com/remylingenieur1/SwissIT/actions"
    )
    payload = urllib.parse.urlencode({
        "access_key": access_key,
        "subject": subject,
        "from_name": "SwissIT Monitoring",
        "email": "contactus.swissit@proton.me",
        "message": message,
    }).encode()
    request = urllib.request.Request(
        WEB3FORMS_SUBMIT,
        data=payload,
        headers={
            "Content-Type": "application/x-www-form-urlencoded",
            "User-Agent": USER_AGENT,
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            result = json.loads(response.read())
    except (OSError, TimeoutError, urllib.error.URLError, json.JSONDecodeError) as error:
        return False, str(error)
    if not result.get("success"):
        return False, result.get("message", "Web3Forms did not confirm delivery")
    return True, "Email alert sent"


def update_alert_state(health, state_dir, issues):
    state_dir.mkdir(parents=True, exist_ok=True)
    state_file = state_dir / "status.json"
    try:
        previous = json.loads(state_file.read_text()) if state_file.exists() else {}
    except (OSError, json.JSONDecodeError):
        previous = {}
    last_notified = previous.get("last_notified")

    if last_notified is None and health == "healthy":
        last_notified = "healthy"
    elif health != last_notified:
        access_key = os.environ.get("WEB3FORMS_ACCESS_KEY", "").strip()
        if not access_key:
            add_result(
                "Email alerts",
                "warning",
                "Add the WEB3FORMS_ACCESS_KEY GitHub Actions secret to enable email alerts",
            )
        else:
            sent, detail = send_email_alert(access_key, health, issues)
            add_result("Email alerts", "ok" if sent else "failed", detail)
            if sent:
                last_notified = health
    else:
        add_result("Email alerts", "ok", "No new status change; no email sent")

    state_file.write_text(json.dumps({
        "last_health": health,
        "last_notified": last_notified,
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }))


def write_summary(health):
    lines = [
        f"## SwissIT continuous monitoring: {health}",
        "",
        "| Check | Result | Details |",
        "| --- | --- | --- |",
    ]
    for result in results:
        detail = result["detail"].replace("|", "\\|").replace("\n", " ")
        lines.append(f"| {result['name']} | {result['status']} | {detail} |")
    if not os.environ.get("WEB3FORMS_ACCESS_KEY", "").strip():
        lines.extend([
            "",
            "Email alerts are disabled until the `WEB3FORMS_ACCESS_KEY` Actions secret is configured.",
        ])
    summary = "\n".join(lines) + "\n"

    summary_path = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary_path:
        with open(summary_path, "a", encoding="utf-8") as file:
            file.write(summary)
    else:
        print(summary)


def main():
    check_site_pages()
    check_internal_links()
    check_services()
    check_dns()
    check_tls()
    check_github_actions()
    asyncio.run(check_browser())

    issues = [result for result in results if result["status"] != "ok"]
    health = "healthy" if not issues else "attention"
    state_dir = Path(os.environ.get(
        "MONITOR_STATE_DIR",
        str(Path(os.environ.get("RUNNER_TEMP", "/tmp")) / "swissit-monitor-state"),
    ))
    update_alert_state(health, state_dir, issues)

    email_issues = [result for result in results if result["status"] != "ok"]
    final_health = "healthy" if not email_issues else "attention"
    write_summary(final_health)

    output_path = os.environ.get("GITHUB_OUTPUT")
    if output_path:
        with open(output_path, "a", encoding="utf-8") as file:
            file.write(f"health={final_health}\n")
    return 1 if email_issues else 0


if __name__ == "__main__":
    sys.exit(main())

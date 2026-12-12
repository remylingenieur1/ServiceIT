(function () {
    "use strict";

    const sitePages = [
        "index.html",
        "services.html",
        "contact.html",
        "support.html",
        "collaborateurs.html",
        "privacy.html",
        "terms.html"
    ];
    const criticalAssets = [
        { path: "main.css", type: "text/css" },
        { path: "dashboard.css", type: "text/css" },
        { path: "dashboard.js", type: "javascript" },
        { path: "dashboard-auth.js", type: "javascript" },
        { path: "logo.png", type: "image/png" },
        { path: "logo-white.png", type: "image/png" }
    ];
    const botpressConfigUrl = "https://vdk-viber-runtime-prod.bot.botpress.host/edge/bots/5758223f-2d2c-4355-9910-04717bbd2558/config";
    const web3formsUrl = "https://api.web3forms.com/submit";
    const githubRunsUrl = "https://api.github.com/repos/remylingenieur1/SwissIT/actions/runs?per_page=100&exclude_pull_requests=true";
    const refreshButton = document.getElementById("refresh-checks");
    const checkedAt = document.getElementById("checked-at");
    const apiForm = document.getElementById("api-form");
    const apiKeyInput = document.getElementById("api-key");
    const apiError = document.getElementById("api-error");
    const loadStatsButton = document.getElementById("load-stats");
    const setupNotice = document.getElementById("setup-notice");
    const analyticsDescription = document.getElementById("analytics-description");
    const configuredCode = window.SWISSIT_GOATCOUNTER_CODE;

    function setStatus(cardId, state, label, detail) {
        const card = document.getElementById(cardId);
        const pill = card.querySelector(".status-pill");
        pill.className = `status-pill ${state}`;
        pill.innerHTML = "<span></span>";
        pill.append(document.createTextNode(label));
        card.querySelector(".status-detail").textContent = detail;
    }

    function request(url, options) {
        const controller = new AbortController();
        const timeout = window.setTimeout(() => controller.abort(), 9000);
        return fetch(url, { ...options, signal: controller.signal }).finally(() => {
            window.clearTimeout(timeout);
        });
    }

    async function checkSite() {
        const results = await Promise.all(sitePages.map(async (page) => {
            const startedAt = performance.now();
            try {
                const response = await request(new URL(page, window.location.href), {
                    method: "GET",
                    cache: "no-store"
                });
                const content = await response.text();
                const parsed = new DOMParser().parseFromString(content, "text/html");
                return {
                    page,
                    ok: response.ok,
                    status: response.status,
                    duration: performance.now() - startedAt,
                    titlePresent: response.ok && Boolean(parsed.title.trim()),
                    h1Present: response.ok && Boolean(parsed.querySelector("h1")?.textContent.trim())
                };
            } catch {
                return {
                    page,
                    ok: false,
                    status: null,
                    duration: performance.now() - startedAt,
                    titlePresent: false,
                    h1Present: false
                };
            }
        }));
        const assetResults = await Promise.all(criticalAssets.map(checkAsset));
        const failures = results.filter((result) => !result.ok).length;
        const averageTime = Math.round(results.reduce((total, result) => total + result.duration, 0) / results.length);
        renderPageChecks(results, averageTime);
        renderIntegrityChecks(results, assetResults);
        if (failures === 0) {
            setStatus("status-site", "online", "En ligne", `${sitePages.length} pages · ${averageTime} ms en moyenne`);
        } else if (failures === sitePages.length) {
            setStatus("status-site", "offline", "Indisponible", "Impossible de joindre les pages du site");
        } else {
            setStatus("status-site", "warning", "À vérifier", `${failures} page(s) sur ${sitePages.length} injoignable(s)`);
        }
    }

    async function checkAsset(asset) {
        const startedAt = performance.now();
        try {
            const response = await request(new URL(asset.path, window.location.href), {
                method: "HEAD",
                cache: "no-store"
            });
            const contentType = response.headers.get("Content-Type") || "";
            return {
                path: asset.path,
                status: response.status,
                contentType,
                ok: response.ok && contentType.toLowerCase().includes(asset.type),
                duration: performance.now() - startedAt
            };
        } catch {
            return {
                path: asset.path,
                status: null,
                contentType: "",
                ok: false,
                duration: performance.now() - startedAt
            };
        }
    }

    function renderIntegrityChecks(pageResults, assetResults) {
        const checks = [];
        for (const result of pageResults) {
            checks.push({
                resource: result.page,
                check: "Titre HTML",
                ok: result.titlePresent,
                detail: result.titlePresent ? "Titre présent" : "Titre absent ou page inaccessible"
            });
            checks.push({
                resource: result.page,
                check: "H1 principal",
                ok: result.h1Present,
                detail: result.h1Present ? "H1 présent" : "H1 absent ou page inaccessible"
            });
        }
        for (const asset of assetResults) {
            checks.push({
                resource: asset.path,
                check: "Disponibilité et type",
                ok: asset.ok,
                detail: asset.status
                    ? `HTTP ${asset.status} · ${asset.contentType.split(";")[0] || "type inconnu"}`
                    : "Ressource inaccessible"
            });
        }

        const checkList = document.getElementById("integrity-check-list");
        checkList.replaceChildren();
        let passed = 0;
        for (const check of checks) {
            const row = document.createElement("tr");
            const resource = document.createElement("td");
            const checkName = document.createElement("td");
            const statusCell = document.createElement("td");
            const detail = document.createElement("td");
            const status = document.createElement("span");
            resource.textContent = check.resource;
            checkName.textContent = check.check;
            status.className = `monitor-cell-status ${check.ok ? "online" : "offline"}`;
            status.textContent = check.ok ? "Conforme" : "À vérifier";
            detail.textContent = check.detail;
            statusCell.append(status);
            row.append(resource, checkName, statusCell, detail);
            checkList.append(row);
            if (check.ok) {
                passed += 1;
            }
        }
        document.getElementById("integrity-summary").textContent =
            `${passed} / ${checks.length} contrôles conformes`;
    }

    function renderPageChecks(results, averageTime) {
        const pageCheckList = document.getElementById("page-check-list");
        pageCheckList.replaceChildren();
        const onlineCount = results.filter((result) => result.ok).length;
        const numberFormat = new Intl.NumberFormat("fr-CH");
        document.getElementById("monitor-pages-online").textContent = `${onlineCount} / ${results.length}`;
        document.getElementById("monitor-latency").textContent = `${numberFormat.format(averageTime)} ms`;
        const byDuration = [...results].sort((left, right) => left.duration - right.duration);
        const fastest = byDuration[0];
        const slowest = byDuration[byDuration.length - 1];
        const middle = Math.floor(byDuration.length / 2);
        const median = byDuration.length % 2 === 0
            ? (byDuration[middle - 1].duration + byDuration[middle].duration) / 2
            : byDuration[middle].duration;
        document.getElementById("monitor-fastest-page").textContent =
            `${numberFormat.format(Math.round(fastest.duration))} ms`;
        document.getElementById("monitor-fastest-label").textContent = fastest.page;
        document.getElementById("monitor-slowest-page").textContent =
            `${numberFormat.format(Math.round(slowest.duration))} ms`;
        document.getElementById("monitor-slowest-label").textContent = slowest.page;
        document.getElementById("monitor-median-latency").textContent =
            `${numberFormat.format(Math.round(median))} ms`;
        renderPageLatencyChart(results);
        renderPageStatusChart(results);

        for (const result of results) {
            const row = document.createElement("tr");
            const pageCell = document.createElement("td");
            const statusCell = document.createElement("td");
            const httpCell = document.createElement("td");
            const durationCell = document.createElement("td");
            const status = document.createElement("span");

            pageCell.textContent = result.page;
            status.className = `monitor-cell-status ${result.ok ? "online" : "offline"}`;
            status.textContent = result.ok ? "En ligne" : "Échec";
            statusCell.append(status);
            httpCell.textContent = result.status ? `HTTP ${result.status}` : "—";
            durationCell.textContent = `${numberFormat.format(Math.round(result.duration))} ms`;
            row.append(pageCell, statusCell, httpCell, durationCell);
            pageCheckList.append(row);
        }
    }

    function renderPageLatencyChart(results) {
        const chart = document.getElementById("page-latency-chart");
        chart.replaceChildren();
        if (results.length === 0) {
            const empty = document.createElement("p");
            empty.className = "monitor-chart-empty";
            empty.textContent = "Aucune mesure disponible.";
            chart.append(empty);
            return;
        }

        const maximum = Math.max(1, ...results.map((result) => result.duration));
        const numberFormat = new Intl.NumberFormat("fr-CH");
        for (const result of [...results].sort((left, right) => right.duration - left.duration)) {
            const row = document.createElement("div");
            const label = document.createElement("span");
            const track = document.createElement("span");
            const fill = document.createElement("span");
            const value = document.createElement("span");
            row.className = "monitor-chart-row";
            label.className = "monitor-chart-row-label";
            track.className = "monitor-chart-track";
            fill.className = `monitor-chart-fill ${result.ok ? "success" : "failure"}`;
            value.className = "monitor-chart-row-value";
            label.textContent = result.page;
            label.title = result.page;
            fill.style.width = `${Math.max(2, (result.duration / maximum) * 100)}%`;
            value.textContent = `${numberFormat.format(Math.round(result.duration))} ms`;
            track.append(fill);
            row.append(label, track, value);
            chart.append(row);
        }
        chart.setAttribute(
            "aria-label",
            `Latence par page, de ${numberFormat.format(Math.round(Math.min(...results.map((result) => result.duration))))} à ${numberFormat.format(Math.round(maximum))} millisecondes.`
        );
    }

    function renderPageStatusChart(results) {
        const online = results.filter((result) => result.ok).length;
        renderDonutChart(
            "page-status-chart",
            "page-status-legend",
            "page-status-total",
            `${online}/${results.length}`,
            `Disponibilité des pages : ${online} en ligne et ${results.length - online} en échec.`,
            [
                { label: "En ligne", value: online, color: "var(--green)" },
                { label: "Échec", value: results.length - online, color: "var(--red)" }
            ]
        );
    }

    function renderDonutChart(chartId, legendId, centerId, centerValue, description, series) {
        const chart = document.getElementById(chartId);
        const legend = document.getElementById(legendId);
        const total = series.reduce((sum, item) => sum + item.value, 0);
        let currentPercentage = 0;
        const segments = series
            .filter((item) => item.value > 0)
            .map((item) => {
                const start = currentPercentage;
                currentPercentage += (item.value / total) * 100;
                return `${item.color} ${start}% ${currentPercentage}%`;
            });

        chart.style.background = total
            ? `conic-gradient(${segments.join(", ")})`
            : "conic-gradient(var(--line) 0 100%)";
        chart.setAttribute("aria-label", description);
        document.getElementById(centerId).textContent = total ? centerValue : "—";
        legend.replaceChildren();
        for (const item of series) {
            const entry = document.createElement("span");
            const swatch = document.createElement("i");
            const label = document.createElement("span");
            entry.className = "monitor-chart-legend-entry";
            swatch.className = "monitor-chart-swatch";
            swatch.style.backgroundColor = item.color;
            label.textContent = `${item.label} · ${item.value}`;
            entry.append(swatch, label);
            legend.append(entry);
        }
    }

    function setServiceLatency(elementId, duration) {
        document.getElementById(elementId).textContent = Number.isFinite(duration)
            ? `${new Intl.NumberFormat("fr-CH").format(Math.round(duration))} ms`
            : "Échec";
    }

    function setWorkflowStatus(cardId, linkId, run, staleAfterMinutes = null) {
        const link = document.getElementById(linkId);
        if (!run) {
            setStatus(cardId, "warning", "Aucune exécution", "Le workflow n’a pas encore été lancé");
            link.hidden = true;
            return;
        }

        link.href = run.html_url;
        link.hidden = false;
        const when = new Intl.DateTimeFormat("fr-CH", {
            dateStyle: "medium",
            timeStyle: "short"
        }).format(new Date(run.run_started_at));

        if (run.status !== "completed") {
            setStatus(cardId, "warning", "En cours", `Démarré le ${when}`);
        } else if (run.conclusion === "success") {
            const startedAt = Date.parse(run.run_started_at || run.created_at);
            const isStale = staleAfterMinutes !== null &&
                Number.isFinite(startedAt) &&
                Date.now() - startedAt > staleAfterMinutes * 60 * 1000;
            if (isStale) {
                setStatus(cardId, "warning", "En retard", `Dernière exécution réussie le ${when} · cadence cible dépassée`);
            } else {
                setStatus(cardId, "online", "Réussi", `Terminé le ${when}`);
            }
        } else {
            setStatus(cardId, "offline", "Échec", `Terminé le ${when} · ${run.conclusion || "inconnu"}`);
        }
    }

    async function checkGitHubActions() {
        try {
            const response = await request(githubRunsUrl, {
                headers: {
                    Accept: "application/vnd.github+json",
                    "X-GitHub-Api-Version": "2022-11-28"
                },
                cache: "no-store"
            });
            if (!response.ok) {
                throw new Error(`GitHub a répondu HTTP ${response.status}`);
            }

            const { workflow_runs: runs } = await response.json();
            const latestFirst = (left, right) =>
                Date.parse(right.run_started_at || right.created_at) - Date.parse(left.run_started_at || left.created_at);
            const monitorRuns = runs
                .filter((run) =>
                    run.path?.endsWith("/site-health-monitor.yml") ||
                    run.path?.endsWith("/continuous-site-monitor.yml")
                )
                .sort(latestFirst)
                .slice(0, 30);
            const deploymentRuns = runs
                .filter((run) => run.path?.includes("pages-build-deployment"))
                .sort(latestFirst);
            const monitorRun = monitorRuns[0];
            const deploymentRun = deploymentRuns[0];
            setWorkflowStatus("status-monitor", "monitor-report", monitorRun, 25);
            setWorkflowStatus("status-deployment", "deployment-report", deploymentRun);
            renderWorkflowMetrics(monitorRuns, deploymentRuns);
        } catch (error) {
            const detail = error instanceof Error ? error.message : "API GitHub inaccessible";
            setStatus("status-monitor", "warning", "Non vérifiable", detail);
            setStatus("status-deployment", "warning", "Non vérifiable", detail);
        }
    }

    function renderWorkflowMetrics(monitorRuns, deploymentRuns) {
        const formatRate = (runs) => {
            const completed = runs.filter((run) => run.status === "completed");
            if (completed.length === 0) {
                return { rate: "—", count: 0 };
            }
            const passed = completed.filter((run) => run.conclusion === "success").length;
            return { rate: `${Math.round((passed / completed.length) * 100)}%`, count: completed.length };
        };
        const monitorRate = formatRate(monitorRuns);
        const recentDeploymentRuns = deploymentRuns.slice(0, 30);
        const deploymentRate = formatRate(recentDeploymentRuns);
        const failedRuns = monitorRuns.filter(
            (run) => run.status === "completed" && run.conclusion !== "success"
        ).length;

        document.getElementById("monitor-success-rate").textContent = monitorRate.rate;
        document.getElementById("monitor-success-detail").textContent =
            `${monitorRate.count} exécution(s) terminée(s)`;
        document.getElementById("monitor-failure-count").textContent = String(failedRuns);
        document.getElementById("deployment-success-rate").textContent = deploymentRate.rate;
        document.getElementById("deployment-success-detail").textContent =
            `${deploymentRate.count} déploiement(s) terminé(s)`;
        renderMonitorOutcomeChart(monitorRuns);
        renderDeploymentActivityChart(deploymentRuns);
        const latestMonitorRun = monitorRuns[0];
        const latestMonitorTimestamp = Date.parse(
            latestMonitorRun?.run_started_at || latestMonitorRun?.created_at || ""
        );
        const monitorAge = document.getElementById("monitor-last-run-age");
        const monitorAgeDetail = document.getElementById("monitor-last-run-detail");
        const monitorIsStale = Number.isFinite(latestMonitorTimestamp) &&
            Date.now() - latestMonitorTimestamp > 25 * 60 * 1000;
        monitorAge.textContent = formatAge(latestMonitorRun?.run_started_at || latestMonitorRun?.created_at);
        monitorAge.classList.toggle("metric-alert", monitorIsStale);
        monitorAgeDetail.textContent = monitorIsStale
            ? "Retard · fréquence cible : 15 min"
            : "Fréquence cible : toutes les 15 min";
        document.getElementById("monitor-average-duration").textContent =
            averageRunDuration(monitorRuns);
        document.getElementById("deployment-last-age").textContent =
            formatAge(deploymentRuns[0]?.run_started_at || deploymentRuns[0]?.created_at);
        document.getElementById("deployment-average-duration").textContent =
            averageRunDuration(recentDeploymentRuns);
        const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
        const deploymentsThisWeek = deploymentRuns.filter((run) =>
            Date.parse(run.run_started_at || run.created_at) >= weekAgo
        ).length;
        document.getElementById("deployment-week-count").textContent = String(deploymentsThisWeek);
        renderRunHistory(monitorRuns.slice(0, 14));
    }

    function renderMonitorOutcomeChart(runs) {
        const completed = runs.filter((run) => run.status === "completed");
        const successful = completed.filter((run) => run.conclusion === "success").length;
        const unsuccessful = completed.length - successful;
        const running = runs.length - completed.length;
        const successRate = completed.length
            ? `${Math.round((successful / completed.length) * 100)}%`
            : "—";
        renderDonutChart(
            "monitor-outcome-chart",
            "monitor-outcome-legend",
            "monitor-outcome-rate",
            successRate,
            `Résultats des ${runs.length} dernières exécutions : ${successful} réussie(s), ${unsuccessful} non réussie(s), ${running} en cours.`,
            [
                { label: "Réussies", value: successful, color: "var(--green)" },
                { label: "Non réussies", value: unsuccessful, color: "var(--red)" },
                { label: "En cours", value: running, color: "var(--amber)" }
            ]
        );
    }

    function renderDeploymentActivityChart(runs) {
        const chart = document.getElementById("deployment-activity-chart");
        const bars = document.getElementById("deployment-activity-bars");
        const labels = document.getElementById("deployment-activity-labels");
        bars.replaceChildren();
        labels.replaceChildren();

        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const days = Array.from({ length: 7 }, (_, index) => {
            const date = new Date(today);
            date.setDate(today.getDate() - (6 - index));
            return { date, count: 0 };
        });
        for (const run of runs) {
            const startedAt = new Date(run.run_started_at || run.created_at);
            const day = days.find(({ date }) =>
                date.getFullYear() === startedAt.getFullYear() &&
                date.getMonth() === startedAt.getMonth() &&
                date.getDate() === startedAt.getDate()
            );
            if (day) {
                day.count += 1;
            }
        }

        const maximum = Math.max(1, ...days.map((day) => day.count));
        const formatDate = new Intl.DateTimeFormat("fr-CH", { day: "numeric", month: "short" });
        for (const day of days) {
            const column = document.createElement("div");
            const bar = document.createElement("span");
            const label = document.createElement("span");
            column.className = "monitor-day-column";
            bar.className = "monitor-day-bar";
            bar.style.height = `${Math.max(day.count ? 5 : 2, (day.count / maximum) * 100)}%`;
            bar.title = `${formatDate.format(day.date)} · ${day.count} déploiement(s)`;
            label.textContent = formatDate.format(day.date);
            column.append(bar);
            bars.append(column);
            labels.append(label);
        }
        chart.setAttribute(
            "aria-label",
            `Déploiements par jour sur sept jours : ${days.map((day) => `${formatDate.format(day.date)}, ${day.count}`).join("; ")}.`
        );
    }

    function formatAge(dateValue) {
        const timestamp = Date.parse(dateValue || "");
        if (!Number.isFinite(timestamp)) {
            return "—";
        }
        const minutes = Math.max(0, Math.floor((Date.now() - timestamp) / 60000));
        if (minutes < 60) {
            return `${minutes} min`;
        }
        const hours = Math.floor(minutes / 60);
        if (hours < 24) {
            return `${hours} h`;
        }
        return `${Math.floor(hours / 24)} j`;
    }

    function averageRunDuration(runs) {
        const durations = runs
            .filter((run) => run.status === "completed")
            .map((run) => {
                const start = Date.parse(run.run_started_at || run.created_at);
                const end = Date.parse(run.updated_at);
                return Number.isFinite(start) && Number.isFinite(end) ? Math.max(0, end - start) : null;
            })
            .filter((duration) => duration !== null);
        if (durations.length === 0) {
            return "—";
        }
        return formatDuration(durations.reduce((total, duration) => total + duration, 0) / durations.length);
    }

    function formatDuration(milliseconds) {
        const seconds = Math.round(milliseconds / 1000);
        if (seconds < 60) {
            return `${seconds} s`;
        }
        return `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
    }

    function renderRunHistory(runs) {
        const history = document.getElementById("monitor-run-history");
        const bars = document.getElementById("monitor-run-bars");
        const labels = document.getElementById("monitor-run-labels");
        bars.replaceChildren();
        labels.replaceChildren();

        if (runs.length === 0) {
            const empty = document.createElement("p");
            empty.className = "monitor-history-empty";
            empty.textContent = "Aucune exécution trouvée.";
            bars.append(empty);
            history.setAttribute("aria-label", empty.textContent);
            return;
        }

        const getDuration = (run) => {
            const start = Date.parse(run.run_started_at || run.created_at);
            const end = run.status === "completed" ? Date.parse(run.updated_at) : Date.now();
            return Math.max(1, end - start);
        };
        const maximumDuration = Math.max(...runs.map(getDuration));
        const formatDate = new Intl.DateTimeFormat("fr-CH", { day: "numeric", month: "short" });
        const successes = runs.filter((run) => run.conclusion === "success").length;

        for (const [index, run] of runs.entries()) {
            const startedAt = new Date(run.run_started_at || run.created_at);
            const bar = document.createElement("a");
            const durationMinutes = Math.round(getDuration(run) / 60000);
            const state = run.status !== "completed"
                ? "running"
                : run.conclusion === "success"
                    ? "success"
                    : "failure";
            bar.className = `monitor-run-bar ${state}`;
            bar.href = run.html_url;
            bar.target = "_blank";
            bar.rel = "noopener";
            bar.style.height = `${Math.max(10, (getDuration(run) / maximumDuration) * 100)}%`;
            const runLabel = `${formatDate.format(startedAt)} · ${run.conclusion || run.status} · ${durationMinutes} min`;
            bar.title = runLabel;
            bar.setAttribute("aria-label", `${runLabel}. Ouvrir le rapport GitHub.`);
            bars.append(bar);

            const label = document.createElement("span");
            label.textContent = index === 0 || index === runs.length - 1 || index % 4 === 0
                ? formatDate.format(startedAt)
                : "";
            labels.append(label);
        }

        history.setAttribute(
            "aria-label",
            `${runs.length} dernières exécutions. ${successes} réussie(s), ${runs.length - successes} non réussie(s).`
        );
    }

    async function checkWeb3Forms() {
        const startedAt = performance.now();
        try {
            const response = await request(web3formsUrl, {
                method: "GET",
                mode: "no-cors",
                cache: "no-store"
            });
            setServiceLatency("web3forms-latency", performance.now() - startedAt);
            const detail = response.type === "opaque"
                ? "Hôte accessible · CORS masque le statut précis"
                : `Réponse HTTP ${response.status} · aucun formulaire envoyé`;
            setStatus("status-web3forms", "online", "Hôte accessible", detail);
        } catch {
            setServiceLatency("web3forms-latency", NaN);
            setStatus("status-web3forms", "warning", "Non vérifiable", "Échec de la requête depuis ce navigateur");
        }
    }

    async function checkBotpress() {
        const startedAt = performance.now();
        try {
            const response = await request(botpressConfigUrl, { cache: "no-store" });
            setServiceLatency("botpress-latency", performance.now() - startedAt);
            if (!response.ok) {
                setStatus("status-botpress", "offline", "Erreur serveur", `Réponse HTTP ${response.status}`);
                return;
            }
            await response.json();
            setStatus("status-botpress", "online", "En ligne", "Configuration de l’assistant accessible");
        } catch {
            setServiceLatency("botpress-latency", NaN);
            setStatus("status-botpress", "warning", "Non vérifiable", "Configuration inaccessible depuis ce navigateur");
        }
    }

    async function refreshChecks() {
        refreshButton.disabled = true;
        refreshButton.setAttribute("aria-busy", "true");
        checkedAt.textContent = "Vérification en cours…";
        await Promise.all([checkSite(), checkWeb3Forms(), checkBotpress(), checkGitHubActions()]);
        checkedAt.textContent = `Dernier contrôle · ${new Intl.DateTimeFormat("fr-CH", {
            dateStyle: "medium",
            timeStyle: "short"
        }).format(new Date())}`;
        document.getElementById("monitoring-updated").textContent = `Données actualisées · ${new Intl.DateTimeFormat("fr-CH", {
            timeStyle: "short"
        }).format(new Date())}`;
        refreshButton.disabled = false;
        refreshButton.removeAttribute("aria-busy");
    }

    function roundedUtcDate(date) {
        return `${date.toISOString().slice(0, 13)}:00:00Z`;
    }

    function wait(milliseconds) {
        return new Promise((resolve) => window.setTimeout(resolve, milliseconds));
    }

    async function fetchGoatCounter(endpoint, apiKey, start) {
        const url = new URL(`https://${configuredCode}.goatcounter.com/api/v0/${endpoint}`);
        url.searchParams.set("start", start);
        url.searchParams.set("end", roundedUtcDate(new Date()));
        if (endpoint === "stats/hits" || endpoint === "stats/toprefs" || endpoint === "stats/browsers") {
            url.searchParams.set("limit", "100");
        }
        for (let attempt = 0; attempt < 2; attempt += 1) {
            const response = await request(url, {
                headers: {
                    Authorization: `Bearer ${apiKey}`,
                    "Content-Type": "application/json"
                },
                cache: "no-store"
            });
            if (response.status === 429) {
                if (attempt === 1) {
                    throw new Error("GoatCounter limite encore les requêtes. Attendez quelques secondes avant de réessayer.");
                }
                const resetSeconds = Number(response.headers.get("X-Rate-Limit-Reset"));
                await wait(Math.max(1000, Number.isFinite(resetSeconds) ? resetSeconds * 1000 : 1000));
                continue;
            }
            if (response.status === 404) {
                throw new Error(`Site ou API introuvable pour « ${configuredCode} ». Vérifiez le code du site GoatCounter.`);
            }
            const data = await response.json();
            if (!response.ok) {
                throw new Error(data.error || data.errors?.key?.[0] || `GoatCounter a répondu HTTP ${response.status}.`);
            }
            return data;
        }
        throw new Error("Impossible de charger les statistiques GoatCounter.");
    }

    function periodStart(days) {
        const start = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
        return roundedUtcDate(start);
    }

    function renderTopPages(hits) {
        const pageList = document.getElementById("page-list");
        pageList.replaceChildren();
        const pages = Array.isArray(hits.hits) ? hits.hits.slice(0, 5) : [];
        if (pages.length === 0) {
            const item = document.createElement("li");
            item.textContent = "Aucune visite enregistrée sur cette période.";
            pageList.append(item);
            return;
        }
        for (const page of pages) {
            const item = document.createElement("li");
            const path = document.createElement("span");
            const count = document.createElement("span");
            path.textContent = page.title || page.path || "Page sans titre";
            path.title = page.path || "";
            count.textContent = new Intl.NumberFormat("fr-CH").format(page.count || 0);
            item.append(path, count);
            pageList.append(item);
        }
    }

    function renderBreakdown(listId, entries, emptyMessage) {
        const list = document.getElementById(listId);
        list.replaceChildren();
        const items = Array.isArray(entries) ? entries.slice(0, 5) : [];
        if (items.length === 0) {
            const item = document.createElement("li");
            item.textContent = emptyMessage;
            list.append(item);
            return;
        }
        for (const entry of items) {
            const item = document.createElement("li");
            const name = document.createElement("span");
            const count = document.createElement("span");
            name.textContent = entry.name || "Inconnu";
            name.title = name.textContent;
            count.textContent = new Intl.NumberFormat("fr-CH").format(entry.count || 0);
            item.append(name, count);
            list.append(item);
        }
    }

    function renderTrafficChart(stats) {
        const chart = document.getElementById("visits-chart");
        const bars = document.getElementById("chart-bars");
        const labels = document.getElementById("chart-labels");
        bars.replaceChildren();
        labels.replaceChildren();

        const days = Array.isArray(stats) ? stats.slice(-30) : [];
        const maximum = Math.max(1, ...days.map((day) => Number(day.daily) || 0));
        const formatDate = new Intl.DateTimeFormat("fr-CH", { day: "numeric", month: "short", timeZone: "UTC" });
        for (const [index, day] of days.entries()) {
            const value = Number(day.daily) || 0;
            const bar = document.createElement("span");
            const date = new Date(`${day.day}T00:00:00Z`);
            bar.className = "chart-bar";
            bar.style.height = `${Math.max(value ? 4 : 1, (value / maximum) * 100)}%`;
            bar.title = `${formatDate.format(date)} · ${new Intl.NumberFormat("fr-CH").format(value)} visiteurs`;
            bar.setAttribute("aria-hidden", "true");
            bars.append(bar);

            const label = document.createElement("span");
            label.textContent = index === 0 || index === days.length - 1 || index % 5 === 0
                ? formatDate.format(date)
                : "";
            labels.append(label);
        }

        const periodTotal = days.reduce((total, day) => total + (Number(day.daily) || 0), 0);
        chart.setAttribute(
            "aria-label",
            `Visiteurs quotidiens sur ${days.length} jours. Total : ${new Intl.NumberFormat("fr-CH").format(periodTotal)}.`
        );
    }

    async function loadStats(apiKey) {
        if (!configuredCode || !/^[a-z0-9][a-z0-9-]*$/.test(configuredCode)) {
            throw new Error("Renseignez d’abord l’identifiant de votre site dans analytics-config.js.");
        }
        if (!apiKey) {
            throw new Error("Collez votre clé API GoatCounter pour continuer.");
        }

        const start = periodStart(30);
        const stats = [];
        const endpoints = [
            "stats/total",
            "stats/hits",
            "stats/toprefs",
            "stats/browsers",
            "stats/locations",
            "stats/systems",
            "stats/languages",
            "stats/sizes",
            "stats/campaigns"
        ];
        for (const [index, endpoint] of endpoints.entries()) {
            if (index > 0) {
                await wait(350);
            }
            stats.push(await fetchGoatCounter(endpoint, apiKey, start));
        }
        const [totals, pages, referrers, browsers, locations, systems, languages, sizes, campaigns] = stats;
        const dailyStats = Array.isArray(totals.stats) ? totals.stats : [];
        const weekTotal = dailyStats.slice(-7).reduce((total, day) => total + (Number(day.daily) || 0), 0);
        const latestDay = dailyStats[dailyStats.length - 1];
        const numberFormat = new Intl.NumberFormat("fr-CH");
        document.getElementById("visitors-day").textContent = numberFormat.format(Number(latestDay?.daily) || 0);
        document.getElementById("visitors-week").textContent = numberFormat.format(weekTotal);
        document.getElementById("visitors-month").textContent = numberFormat.format(Number(totals.total) || 0);
        document.getElementById("visitors-average").textContent =
            numberFormat.format(Math.round((Number(totals.total) || 0) / 30));
        document.getElementById("visitors-day-label").textContent = latestDay?.day
            ? new Intl.DateTimeFormat("fr-CH", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${latestDay.day}T00:00:00Z`))
            : "jour le plus récent";
        renderTrafficChart(dailyStats);
        renderTopPages(pages);
        renderBreakdown("referrer-list", referrers.stats, "Aucune source enregistrée sur cette période.");
        renderBreakdown("browser-list", browsers.stats, "Aucun navigateur enregistré sur cette période.");
        renderBreakdown("location-list", locations.stats, "Aucun pays enregistré sur cette période.");
        renderBreakdown("system-list", systems.stats, "Aucun système enregistré sur cette période.");
        renderBreakdown("language-list", languages.stats, "Aucune langue enregistrée sur cette période.");
        renderBreakdown("size-list", sizes.stats, "Aucune taille d’écran enregistrée sur cette période.");
        renderBreakdown("campaign-list", campaigns.stats, "Aucune campagne enregistrée sur cette période.");
        document.getElementById("analytics-results").hidden = false;
        document.getElementById("stats-updated").textContent =
            `Données chargées à ${new Intl.DateTimeFormat("fr-CH", { timeStyle: "short" }).format(new Date())}.`;
        document.getElementById("stats-updated").hidden = false;
        setupNotice.hidden = true;
        analyticsDescription.textContent = `Site GoatCounter : ${configuredCode}.`;
    }

    apiForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        apiError.hidden = true;
        apiError.textContent = "";
        loadStatsButton.disabled = true;
        loadStatsButton.textContent = "Chargement…";
        const apiKey = apiKeyInput.value.trim().replace(/^(?:Bearer\s+)+/i, "");

        try {
            await loadStats(apiKey);
        } catch (error) {
            apiError.textContent = error instanceof Error ? error.message : "Impossible de charger les statistiques.";
            apiError.hidden = false;
        } finally {
            apiKeyInput.value = "";
            loadStatsButton.disabled = false;
            loadStatsButton.textContent = "Charger les statistiques";
        }
    });

    refreshButton.addEventListener("click", refreshChecks);

    if (configuredCode && /^[a-z0-9][a-z0-9-]*$/.test(configuredCode)) {
        setupNotice.hidden = true;
        analyticsDescription.textContent = `Site GoatCounter : ${configuredCode}. Collez votre clé API pour consulter les visiteurs.`;
    }

    refreshChecks();
})();

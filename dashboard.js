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
                    method: "HEAD",
                    cache: "no-store"
                });
                return { ok: response.ok, duration: performance.now() - startedAt };
            } catch {
                return { ok: false, duration: performance.now() - startedAt };
            }
        }));
        const failures = results.filter((result) => !result.ok).length;
        const averageTime = Math.round(results.reduce((total, result) => total + result.duration, 0) / results.length);
        if (failures === 0) {
            setStatus("status-site", "online", "En ligne", `${sitePages.length} pages · ${averageTime} ms en moyenne`);
        } else if (failures === sitePages.length) {
            setStatus("status-site", "offline", "Indisponible", "Impossible de joindre les pages du site");
        } else {
            setStatus("status-site", "warning", "À vérifier", `${failures} page(s) sur ${sitePages.length} injoignable(s)`);
        }
    }

    function setWorkflowStatus(cardId, linkId, run) {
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
            setStatus(cardId, "online", "Réussi", `Terminé le ${when}`);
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
            const monitorRun = runs.find((run) => run.path?.endsWith("/continuous-site-monitor.yml"));
            const deploymentRun = runs.find((run) => run.path?.includes("pages-build-deployment"));
            setWorkflowStatus("status-monitor", "monitor-report", monitorRun);
            setWorkflowStatus("status-deployment", "deployment-report", deploymentRun);
        } catch (error) {
            const detail = error instanceof Error ? error.message : "API GitHub inaccessible";
            setStatus("status-monitor", "warning", "Non vérifiable", detail);
            setStatus("status-deployment", "warning", "Non vérifiable", detail);
        }
    }

    async function checkWeb3Forms() {
        try {
            const response = await request(web3formsUrl, {
                method: "GET",
                mode: "no-cors",
                cache: "no-store"
            });
            const detail = response.type === "opaque"
                ? "Hôte accessible · CORS masque le statut précis"
                : `Réponse HTTP ${response.status} · aucun formulaire envoyé`;
            setStatus("status-web3forms", "online", "Hôte accessible", detail);
        } catch {
            setStatus("status-web3forms", "warning", "Non vérifiable", "Échec de la requête depuis ce navigateur");
        }
    }

    async function checkBotpress() {
        try {
            const response = await request(botpressConfigUrl, { cache: "no-store" });
            if (!response.ok) {
                setStatus("status-botpress", "offline", "Erreur serveur", `Réponse HTTP ${response.status}`);
                return;
            }
            await response.json();
            setStatus("status-botpress", "online", "En ligne", "Configuration de l’assistant accessible");
        } catch {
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
        for (const [index, endpoint] of ["stats/total", "stats/hits", "stats/toprefs", "stats/browsers"].entries()) {
            if (index > 0) {
                await wait(350);
            }
            stats.push(await fetchGoatCounter(endpoint, apiKey, start));
        }
        const [totals, pages, referrers, browsers] = stats;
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

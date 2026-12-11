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
            try {
                const response = await request(new URL(page, window.location.href), {
                    method: "HEAD",
                    cache: "no-store"
                });
                return response.ok;
            } catch {
                return false;
            }
        }));
        const failures = results.filter((result) => !result).length;
        if (failures === 0) {
            setStatus("status-site", "online", "En ligne", `${sitePages.length} pages publiques accessibles`);
        } else if (failures === sitePages.length) {
            setStatus("status-site", "offline", "Indisponible", "Impossible de joindre les pages du site");
        } else {
            setStatus("status-site", "warning", "À vérifier", `${failures} page(s) sur ${sitePages.length} injoignable(s)`);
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
        await Promise.all([checkSite(), checkWeb3Forms(), checkBotpress()]);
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

    async function fetchGoatCounter(endpoint, apiKey, start) {
        const url = new URL(`https://${configuredCode}.goatcounter.com/api/v0/${endpoint}`);
        url.searchParams.set("start", start);
        url.searchParams.set("end", roundedUtcDate(new Date()));
        if (endpoint === "stats/hits") {
            url.searchParams.set("limit", "100");
        }
        const response = await request(url, {
            headers: {
                Authorization: `Bearer ${apiKey}`,
                "Content-Type": "application/json"
            },
            cache: "no-store"
        });
        if (response.status === 404) {
            throw new Error(`Site ou API introuvable pour « ${configuredCode} ». Vérifiez le code du site GoatCounter.`);
        }
        if (response.status === 429) {
            throw new Error("Limite de requêtes atteinte. Attendez une seconde avant de réessayer.");
        }
        const data = await response.json();
        if (!response.ok) {
            throw new Error(data.error || data.errors?.key?.[0] || `GoatCounter a répondu HTTP ${response.status}.`);
        }
        return data;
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

    async function loadStats(apiKey) {
        if (!configuredCode || !/^[a-z0-9][a-z0-9-]*$/.test(configuredCode)) {
            throw new Error("Renseignez d’abord l’identifiant de votre site dans analytics-config.js.");
        }
        if (!apiKey) {
            throw new Error("Collez votre clé API GoatCounter pour continuer.");
        }

        const pages = await fetchGoatCounter("stats/hits", apiKey, periodStart(30));
        document.getElementById("visitors-month").textContent =
            new Intl.NumberFormat("fr-CH").format(pages.total || 0);
        renderTopPages(pages);
        document.getElementById("metrics").hidden = false;
        document.getElementById("top-pages").hidden = false;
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

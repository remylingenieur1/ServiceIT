(function () {
    "use strict";

    const sessionKey = "swissit-dashboard-unlocked";
    const config = window.SWISSIT_DASHBOARD_PASSWORD;
    const form = document.getElementById("login-form");
    const passwordInput = document.getElementById("dashboard-password");
    const loginButton = document.getElementById("login-button");
    const loginMessage = document.getElementById("login-message");
    const configured = config &&
        typeof config.salt === "string" &&
        typeof config.hash === "string" &&
        Number.isInteger(config.iterations) &&
        config.salt &&
        config.hash;

    function showDashboard() {
        document.body.classList.remove("dashboard-locked");
        const script = document.createElement("script");
        script.src = "dashboard.js";
        script.onerror = () => {
            document.body.classList.add("dashboard-locked");
            loginMessage.textContent = "Impossible de charger le tableau de bord. Rechargez la page.";
        };
        document.body.append(script);
    }

    if (sessionStorage.getItem(sessionKey) === "true") {
        showDashboard();
    } else if (!configured) {
        passwordInput.disabled = true;
        loginButton.disabled = true;
        loginMessage.textContent = "Configurez d’abord un mot de passe avec le lien ci-dessous.";
    } else {
        form.addEventListener("submit", async (event) => {
            event.preventDefault();
            loginButton.disabled = true;
            loginMessage.textContent = "Vérification…";

            try {
                const passwordKey = await crypto.subtle.importKey(
                    "raw",
                    new TextEncoder().encode(passwordInput.value),
                    "PBKDF2",
                    false,
                    ["deriveBits"]
                );
                const digest = await crypto.subtle.deriveBits({
                    name: "PBKDF2",
                    salt: Uint8Array.from(atob(config.salt), (character) => character.charCodeAt(0)),
                    iterations: config.iterations,
                    hash: "SHA-256"
                }, passwordKey, 256);
                const actualHash = btoa(String.fromCharCode(...new Uint8Array(digest)));

                if (actualHash === config.hash) {
                    sessionStorage.setItem(sessionKey, "true");
                    window.location.reload();
                    return;
                }

                loginMessage.textContent = "Mot de passe incorrect.";
            } catch {
                loginMessage.textContent = "Impossible de vérifier le mot de passe dans ce navigateur.";
            } finally {
                passwordInput.value = "";
                loginButton.disabled = false;
            }
        });
    }

    document.getElementById("lock-dashboard").addEventListener("click", () => {
        sessionStorage.removeItem(sessionKey);
        window.location.reload();
    });
})();

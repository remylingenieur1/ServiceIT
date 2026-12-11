(function () {
    "use strict";

    const iterations = 180000;
    const form = document.getElementById("password-setup-form");
    const passwordInput = document.getElementById("new-password");
    const confirmationInput = document.getElementById("confirm-password");
    const message = document.getElementById("setup-message");
    const outputContainer = document.getElementById("generated-config-container");
    const output = document.getElementById("generated-config");
    const generateButton = document.getElementById("generate-password-config");
    const copyButton = document.getElementById("copy-config");

    function toBase64(bytes) {
        return btoa(String.fromCharCode(...bytes));
    }

    form.addEventListener("submit", async (event) => {
        event.preventDefault();
        message.textContent = "";
        outputContainer.hidden = true;

        if (passwordInput.value !== confirmationInput.value) {
            message.textContent = "Les deux mots de passe ne correspondent pas.";
            return;
        }

        generateButton.disabled = true;
        generateButton.textContent = "Génération…";

        try {
            const salt = crypto.getRandomValues(new Uint8Array(16));
            const passwordKey = await crypto.subtle.importKey(
                "raw",
                new TextEncoder().encode(passwordInput.value),
                "PBKDF2",
                false,
                ["deriveBits"]
            );
            const digest = await crypto.subtle.deriveBits({
                name: "PBKDF2",
                salt,
                iterations,
                hash: "SHA-256"
            }, passwordKey, 256);
            const saltText = toBase64(salt);
            const hashText = toBase64(new Uint8Array(digest));
            output.value = `window.SWISSIT_DASHBOARD_PASSWORD = { salt: "${saltText}", hash: "${hashText}", iterations: ${iterations} };`;
            outputContainer.hidden = false;
            message.textContent = "Configuration générée. Copiez-la dans dashboard-auth-config.js.";
            passwordInput.value = "";
            confirmationInput.value = "";
        } catch {
            message.textContent = "Impossible de générer la configuration dans ce navigateur.";
        } finally {
            generateButton.disabled = false;
            generateButton.textContent = "Générer la configuration";
        }
    });

    copyButton.addEventListener("click", async () => {
        try {
            await navigator.clipboard.writeText(output.value);
            copyButton.textContent = "Copié";
        } catch {
            output.focus();
            output.select();
            copyButton.textContent = "Sélectionné — copiez le code";
        }
    });
})();

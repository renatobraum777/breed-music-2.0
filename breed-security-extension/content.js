(() => {
  "use strict";

  document.addEventListener("submit", event => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement) || form.id !== "breed-private-search") return;

    event.preventDefault();
    event.stopImmediatePropagation();

    const input = form.querySelector("#breed-private-query");
    const query = input ? input.value.trim() : "";
    const feedback = document.getElementById("breed-security-feedback");
    if (!query) return;

    const url = "https://www.erome.com/search?q=" + encodeURIComponent(query);
    chrome.runtime.sendMessage({ type: "BREED_OPEN_INCOGNITO", url }, response => {
      if (chrome.runtime.lastError || !response || !response.ok) {
        if (feedback) {
          feedback.textContent = "Não foi possível abrir a janela anônima. Verifique se a extensão está permitida no modo anônimo.";
        }
      } else {
        // Clear the query from the BREED MUSIC page only after the incognito
        // window has successfully opened. The search remains in that window.
        if (input) {
          input.value = "";
          input.dispatchEvent(new Event("input", { bubbles: true }));
          input.dispatchEvent(new Event("change", { bubbles: true }));
          input.blur();
        }
        if (feedback) {
          feedback.textContent = "Pesquisa aberta em uma janela anônima.";
        }
      }
    });
  }, true);
})();

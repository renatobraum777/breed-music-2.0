chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || message.type !== "BREED_OPEN_INCOGNITO" || typeof message.url !== "string") {
    return false;
  }

  let destination;
  try {
    destination = new URL(message.url);
  } catch (_) {
    sendResponse({ ok: false, error: "Endereço de pesquisa inválido." });
    return false;
  }

  if (destination.protocol !== "https:" || destination.hostname !== "www.erome.com" || !destination.pathname.startsWith("/search")) {
    sendResponse({ ok: false, error: "Destino de pesquisa não autorizado." });
    return false;
  }

  chrome.windows.create({ url: destination.href, incognito: true, focused: true }, windowInfo => {
    if (chrome.runtime.lastError || !windowInfo) {
      sendResponse({
        ok: false,
        error: chrome.runtime.lastError?.message || "Não foi possível abrir a janela anônima."
      });
      return;
    }
    sendResponse({ ok: true });
  });

  return true;
});

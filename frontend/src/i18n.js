const translations = {
  ca: {
    "Choose a username": "Tria un nom d'usuari",
    "Enter your name": "Escriu el teu nom",
    "Continue": "Continua",
    "Back": "Enrere",
    "Continue in room": "Continua a la sala",
    "Create a room": "Crea una sala",
    "Join with a code": "Uneix-te amb un codi",
    "Room code": "Codi de la sala",
    "Enter the room code": "Escriu el codi de la sala",
    "Join room": "Uneix-te a la sala",
    "Language": "Idioma",
    "Catalan": "Català",
    "English": "Anglès",
    "Round": "Ronda",
    "of": "de",
    "Submit": "Envia",
    "Vote": "Vota",
    "Ranking": "Classificació",
    "Podium": "Podi",
    "Leave": "Surt",
    "Unable to reach the server. Check your connection and try again.":
      "No s'ha pogut connectar amb el servidor. Comprova la connexió i torna-ho a provar.",
    "Configure your room": "Configura la teva sala",
    "Game mode": "Mode de joc",
    "Choose a game mode": "Tria un mode de joc",
    "Images": "Imatges",
    "Phrases": "Frases",
    "Number of rounds": "Nombre de rondes",
    "Choose the number of rounds": "Tria el nombre de rondes",
    "Maximum players": "Nombre màxim de jugadors",
    "Choose the player limit": "Tria el límit de jugadors",
    "Round duration": "Durada de la ronda",
    "Choose a duration": "Tria una durada",
    "Create room": "Crea la sala",
    "Time to vote!": "És hora de votar!",
    "Choose the funniest answer": "Tria la resposta més divertida",
    "Time to vote": "Hora de votar",
    "seconds": "segons",
    "The round starts in:": "La ronda comença en:",
    "Time remaining:": "Temps restant:",
    "FINAL PODIUM": "PODI FINAL",
    "Congratulations to the winners!": "Felicitats als guanyadors!",
    "0 points": "0 punts",
    "Final ranking": "Classificació final",
    "Waiting for players": "Esperant jugadors",
    "ROUND SCORES": "PUNTUACIÓ DE LA RONDA",
    "Next round in:": "Propera ronda en:"
  },
  en: {}
};

export function currentLanguage() {
  return localStorage.getItem("captionit-language") === "ca" ? "ca" : "en";
}

export function setLanguage(language) {
  localStorage.setItem("captionit-language", language === "ca" ? "ca" : "en");
  window.location.reload();
}

export function t(text) {
  const language = currentLanguage();
  return language === "ca" ? (translations.ca[text] || text) : text;
}

function translateTextNodes(root) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) {
    const trimmed = node.textContent.trim();
    if (currentLanguage() === "ca" && /^Round \d+$/.test(trimmed)) {
      node.textContent = node.textContent.replace(trimmed, trimmed.replace("Round", "Ronda"));
    } else if (trimmed && translations.ca[trimmed]) {
      node.textContent = node.textContent.replace(trimmed, t(trimmed));
    }
  }
  root.querySelectorAll("[placeholder]").forEach((element) => {
    if (translations.ca[element.placeholder]) {
      element.placeholder = t(element.placeholder);
    }
  });
}

export function applyTranslations() {
  document.documentElement.lang = currentLanguage();
  translateTextNodes(document.body);
}

export function initializeI18n() {
  applyTranslations();
  installLanguageSelector();
  const select = document.querySelector("#captionit-language-picker select");
  if (select) select.value = currentLanguage();
}

export function installLanguageSelector() {
  if (document.querySelector("#captionit-language-picker")) return;
  const picker = document.createElement("label");
  picker.id = "captionit-language-picker";
  picker.style.cssText = "position:fixed;top:.75rem;right:.75rem;z-index:50;color:#0f172a;background:#ffffff;padding:.35rem .5rem;border-radius:.75rem;font-size:.875rem;border:1px solid #cbd5e1;box-shadow:0 4px 12px rgba(15,23,42,.25)";
  picker.textContent = `${t("Language")}: `;
  const select = document.createElement("select");
  select.value = currentLanguage();
  select.innerHTML = currentLanguage() === "ca"
    ? `<option value="ca">${t("Catalan")}</option><option value="en">${t("English")}</option>`
    : '<option value="ca">Catalan</option><option value="en">English</option>';
  select.style.cssText = "margin-left:.35rem;color:#0f172a;background:#ffffff;border:1px solid #94a3b8;border-radius:.5rem;padding:.25rem";
  select.addEventListener("change", () => setLanguage(select.value));
  picker.appendChild(select);
  document.body.appendChild(picker);
}

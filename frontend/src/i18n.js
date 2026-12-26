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
    "Next round in:": "Propera ronda en:",
    "The most surprising thing in Area 51 is...": "La cosa més sorprenent de l'Àrea 51 és...",
    "Starting tomorrow, my diet will consist entirely of...": "A partir de demà, la meva dieta consistirà només en...",
    "The worst birthday present I could receive is...": "El pitjor regal d'aniversari que podria rebre és...",
    "The last thing you want to hear at a family dinner is...": "L'última cosa que vols sentir en un sopar familiar és...",
    "My resume says I am an expert in...": "El meu currículum diu que soc expert en...",
    "The strangest thing to hear before falling asleep is...": "La cosa més estranya que pots sentir abans d'adormir-te és...",
    "The secret to happiness can be summed up in one word: ...": "El secret de la felicitat es pot resumir en una paraula: ...",
    "I never expected to end up buying a...": "Mai hauria dit que acabaria comprant un...",
    "If I were in charge for a day, my first rule would be...": "Si manés durant un dia, la meva primera norma seria...",
    "If I won the lottery, the first thing I would buy is...": "Si em toqués la loteria, el primer que compraria seria...",
    "My worst nightmare is getting stuck in an elevator with...": "El meu pitjor malson és quedar-me atrapat en un ascensor amb...",
    "The mystery ingredient in the world's cheapest hot dog is...": "L'ingredient misteriós de l'entrepà més barat del món és...",
    "The next animated movie will be a love story between... and...": "La propera pel·lícula d'animació serà una història d'amor entre... i...",
    "The worst surprise inside a cereal box would be...": "La pitjor sorpresa dins d'una capsa de cereals seria...",
    "The worst way to spend a rainy weekend is...": "La pitjor manera de passar un cap de setmana plujós és...",
    "The reason my family stopped inviting me to dinner is...": "El motiu pel qual la meva família va deixar de convidar-me a sopar és...",
    "The weirdest thing in my grandparent's search history is...": "La cosa més estranya a l'historial de cerca dels meus avis és...",
    "The worst activity for a school field trip is...": "La pitjor activitat per a una excursió escolar és...",
    "The real reason the moon is so quiet is...": "El veritable motiu pel qual la Lluna és tan silenciosa és...",
    "The best way to ruin a wedding toast is to say...": "La millor manera d'arruïnar un brindis de casament és dir...",
    "The oddest thing to find in a time capsule is...": "La cosa més estranya que pots trobar en una càpsula del temps és...",
    "The real reason aliens have not visited us yet is...": "El veritable motiu pel qual els extraterrestres encara no ens han visitat és...",
    "What really happens in the office after everyone goes home?": "Què passa realment a l'oficina quan tothom se'n va a casa?",
    "The most confusing thing to find in a supermarket is...": "La cosa més confusa que pots trobar en un supermercat és...",
    "The secret ingredient in a five-star restaurant is...": "L'ingredient secret d'un restaurant de cinc estrelles és...",
    "The next world-changing invention will be...": "El proper invent que canviarà el món serà...",
    "The one thing robots will never understand about humans is...": "L'única cosa que els robots no entendran mai dels humans és...",
    "The worst possible name for a pet goldfish is...": "El pitjor nom possible per a un peix de colors és...",
    "The first thing I would do as mayor of a tiny town is...": "El primer que faria com a alcalde d'un poble petit és...",
    "The most suspicious thing to bring to a picnic is...": "La cosa més sospitosa que pots portar a un pícnic és...",
    "The worst slogan for a travel agency is...": "El pitjor eslògan per a una agència de viatges és...",
    "The most unexpected item in a magician's suitcase is...": "L'objecte més inesperat a la maleta d'un mag és...",
    "My personal theme song would be called...": "La meva cançó personal es diria...",
    "The strangest thing to say during a job interview is...": "La cosa més estranya que pots dir en una entrevista de feina és...",
    "The world's most pointless championship would be...": "El campionat més inútil del món seria...",
    "The best excuse for being late is...": "La millor excusa per arribar tard és..."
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

/* =========================================================
   Country Explorer
   API: REST Countries v3.1 (https://restcountries.com), no key needed
   Concepts used: fetch(), async/await, JSON, error handling,
   loading states, DOM rendering, localStorage, event handling
   ========================================================= */

const API = "https://restcountries.com/v3.1";
const LIST_FIELDS = "name,cca3,flags,region,population,capital";
const DETAIL_FIELDS =
  "name,cca3,flags,capital,region,subregion,population,area,languages,currencies,borders,timezones,maps";

/* ---------- DOM references ---------- */
const grid = document.getElementById("grid");
const statusBox = document.getElementById("status");
const resultCount = document.getElementById("resultCount");
const searchInput = document.getElementById("searchInput");
const regionSelect = document.getElementById("regionSelect");
const sortSelect = document.getElementById("sortSelect");
const favToggle = document.getElementById("favToggle");
const themeBtn = document.getElementById("themeBtn");
const modal = document.getElementById("modal");
const modalBody = document.getElementById("modalBody");

/* ---------- State ---------- */
const state = {
  loaded: false,
  usingFallback: false,
  countries: [],
  favorites: new Set(),
  favoritesOnly: false,
};

/* ---------- Small helpers ---------- */
function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  Object.entries(props).forEach(([key, value]) => {
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value);
  });
  [].concat(children).forEach((child) => child && node.append(child));
  return node;
}

const fmt = new Intl.NumberFormat("en-IN");

function readStorage(key) {
  try { return localStorage.getItem(key); } catch (e) { return null; }
}
function writeStorage(key, value) {
  try { localStorage.setItem(key, value); } catch (e) { /* ignore */ }
}

/* ---------- Fetch wrapper with error handling ---------- */
async function fetchJSON(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000); // 20s timeout
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) {
      throw new Error("Server responded with status " + response.status);
    }
    return await response.json();
  } catch (error) {
    if (error.name === "AbortError") throw new Error("The request timed out. Please try again.");
    if (error instanceof TypeError) throw new Error("Network error. Check your internet connection.");
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

/* ---------- Status UI (loading / error / empty) ---------- */
function showLoading(message) {
  statusBox.replaceChildren(
    el("div", { class: "spinner" }),
    el("p", { text: message || "Loading countries..." })
  );
}

function showError(message, retry) {
  const box = el("div", { class: "error-box" }, [
    el("p", { text: "⚠️ " + message }),
    retry && el("button", { class: "btn", text: "Try again", onclick: retry }),
  ]);
  statusBox.replaceChildren(box);
}

function showMessage(message) {
  statusBox.replaceChildren(el("p", { text: message }));
}

function clearStatus() {
  statusBox.replaceChildren();
}

/* ---------- Offline snapshot helpers (used only if the live API is down) ---------- */
function flagsFor(cca2) {
  const code = cca2.toLowerCase();
  return { svg: "https://flagcdn.com/" + code + ".svg", png: "https://flagcdn.com/w320/" + code + ".png" };
}

function toListShape(c) {
  return {
    name: c.name,
    cca3: c.cca3,
    flags: flagsFor(c.cca2),
    region: c.region || "Other",
    population: c.population,
    capital: c.capital,
  };
}

function toDetailShape(c) {
  let langNames = null, curNames = null;
  try { langNames = new Intl.DisplayNames(["en"], { type: "language" }); } catch (e) { /* unsupported */ }
  try { curNames = new Intl.DisplayNames(["en"], { type: "currency" }); } catch (e) { /* unsupported */ }

  const languages = {};
  c.languages.forEach((code) => {
    let label = code;
    try { label = (langNames && langNames.of(code)) || code; } catch (e) { /* keep code */ }
    languages[code] = label;
  });

  const currencies = {};
  c.currencies.forEach((code) => {
    let label = code;
    try { label = (curNames && curNames.of(code)) || code; } catch (e) { /* keep code */ }
    currencies[code] = { name: label, symbol: "" };
  });

  return {
    name: c.name,
    cca3: c.cca3,
    flags: flagsFor(c.cca2),
    capital: c.capital,
    region: c.region || "Other",
    subregion: c.subregion,
    population: c.population,
    area: c.area,
    languages,
    currencies,
    borders: c.borders,
    timezones: c.timezones,
    maps: { googleMaps: "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(c.name.common) },
  };
}

function updateNotice() {
  const notice = document.getElementById("notice");
  notice.replaceChildren();
  notice.hidden = !state.usingFallback;
  if (state.usingFallback) {
    notice.append(
      "⚠️ The live API is unreachable right now, so saved data is shown (population figures may be slightly out of date). ",
      el("button", { class: "link-btn", text: "Retry live data", onclick: loadCountries })
    );
  }
}

/* ---------- Load all countries ---------- */
async function loadCountries() {
  state.loaded = false;
  grid.replaceChildren();
  resultCount.textContent = "";
  showLoading();
  try {
    let data;
    state.usingFallback = false;
    try {
      data = await fetchJSON(API + "/all?fields=" + LIST_FIELDS);
      if (!Array.isArray(data) || data.length === 0) {
        throw new Error("The countries service returned no data.");
      }
    } catch (apiError) {
      // Live API failed (down, blocked, CORS, offline): use the saved snapshot if we have one
      console.warn("Live API failed, using offline snapshot:", apiError);
      if (!Array.isArray(window.COUNTRIES_FALLBACK)) throw apiError;
      data = window.COUNTRIES_FALLBACK.map(toListShape);
      state.usingFallback = true;
    }
    state.countries = data;
    state.loaded = true;
    clearStatus();
    updateNotice();
    render();
  } catch (error) {
    console.error("loadCountries failed:", error);
    showError(error.message, loadCountries);
  }
}

/* ---------- Filter + sort + render ---------- */
function getVisibleCountries() {
  const query = searchInput.value.trim().toLowerCase();
  const region = regionSelect.value;

  let list = state.countries.filter((c) => {
    const matchesName = c.name.common.toLowerCase().includes(query);
    const matchesRegion = region === "all" || c.region === region;
    const matchesFav = !state.favoritesOnly || state.favorites.has(c.cca3);
    return matchesName && matchesRegion && matchesFav;
  });

  const [key, dir] = sortSelect.value.split("-");
  list.sort((a, b) => {
    const result = key === "name"
      ? a.name.common.localeCompare(b.name.common)
      : a.population - b.population;
    return dir === "asc" ? result : -result;
  });

  return list;
}

function render() {
  if (!state.loaded) return; // keep the loading / error message visible until data arrives
  const list = getVisibleCountries();
  grid.replaceChildren(...list.map(createCard));
  resultCount.textContent = list.length + " countr" + (list.length === 1 ? "y" : "ies") + " found";

  if (list.length === 0) {
    showMessage(state.favoritesOnly
      ? "No favorites yet. Click the ♥ on a country to add one."
      : "No countries match your search. Try another name or region.");
  } else {
    clearStatus();
  }
}

function createCard(country) {
  const isFav = state.favorites.has(country.cca3);
  const capital = country.capital && country.capital.length ? country.capital[0] : "N/A";

  const favBtn = el("button", {
    class: "fav-btn" + (isFav ? " active" : ""),
    "aria-label": (isFav ? "Remove " : "Add ") + country.name.common + (isFav ? " from" : " to") + " favorites",
    text: "♥",
    onclick: (event) => {
      event.stopPropagation(); // don't open the modal
      toggleFavorite(country.cca3);
    },
  });

  const card = el("article", { class: "card", tabindex: "0", role: "button" }, [
    el("img", {
      src: country.flags.svg || country.flags.png,
      alt: country.flags.alt || "Flag of " + country.name.common,
      loading: "lazy",
    }),
    favBtn,
    el("div", { class: "card-body" }, [
      el("h2", { text: country.name.common }),
      el("p", {}, [el("strong", { text: "Capital: " }), capital]),
      el("p", {}, [el("strong", { text: "Region: " }), country.region || "N/A"]),
      el("p", {}, [el("strong", { text: "Population: " }), fmt.format(country.population)]),
    ]),
  ]);

  card.addEventListener("click", () => openDetails(country.cca3));
  card.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openDetails(country.cca3);
    }
  });
  return card;
}

/* ---------- Favorites (saved in localStorage) ---------- */
function loadFavorites() {
  try {
    const saved = JSON.parse(readStorage("favorites") || "[]");
    if (Array.isArray(saved)) state.favorites = new Set(saved);
  } catch (e) { /* corrupted data, start fresh */ }
}

function toggleFavorite(code) {
  if (state.favorites.has(code)) state.favorites.delete(code);
  else state.favorites.add(code);
  writeStorage("favorites", JSON.stringify([...state.favorites]));
  render();
}

/* ---------- Detail modal ---------- */
let lastFocused = null;

async function openDetails(code) {
  lastFocused = document.activeElement;
  modal.hidden = false;
  document.body.style.overflow = "hidden";
  modalBody.replaceChildren(
    el("div", { class: "status" }, [el("div", { class: "spinner" }), el("p", { text: "Loading details..." })])
  );

  try {
    let country = null;
    if (!state.usingFallback) {
      try {
        const data = await fetchJSON(API + "/alpha/" + encodeURIComponent(code) + "?fields=" + DETAIL_FIELDS);
        country = Array.isArray(data) ? data[0] : data;
      } catch (apiError) {
        console.warn("Detail API failed, trying offline snapshot:", apiError);
      }
    }
    if (!country && Array.isArray(window.COUNTRIES_FALLBACK)) {
      const saved = window.COUNTRIES_FALLBACK.find((x) => x.cca3 === code);
      if (saved) country = toDetailShape(saved);
    }
    if (!country) throw new Error("Could not load details for this country. Please try again.");
    modalBody.replaceChildren(buildDetails(country));
  } catch (error) {
    console.error("openDetails failed:", error);
    modalBody.replaceChildren(
      el("div", { class: "status" }, [
        el("div", { class: "error-box" }, [
          el("p", { text: "⚠️ " + error.message }),
          el("button", { class: "btn", text: "Try again", onclick: () => openDetails(code) }),
        ]),
      ])
    );
  }
}

function buildDetails(c) {
  const languages = c.languages ? Object.values(c.languages).join(", ") : "N/A";
  const currencies = c.currencies
    ? Object.values(c.currencies).map((cur) => cur.name + (cur.symbol ? " (" + cur.symbol + ")" : "")).join(", ")
    : "N/A";
  const capital = c.capital && c.capital.length ? c.capital.join(", ") : "N/A";

  const rows = [
    ["Capital", capital],
    ["Region", c.region || "N/A"],
    ["Subregion", c.subregion || "N/A"],
    ["Population", fmt.format(c.population)],
    ["Area", c.area ? fmt.format(c.area) + " km²" : "N/A"],
    ["Languages", languages],
    ["Currencies", currencies],
    ["Timezones", c.timezones ? c.timezones.join(", ") : "N/A"],
  ];

  const dl = el("dl");
  rows.forEach(([label, value]) => {
    dl.append(el("dt", { text: label }), el("dd", { text: value }));
  });

  const info = el("div", {}, [
    el("h2", { id: "modalTitle", text: c.name.common }),
    el("p", { class: "official", text: c.name.official }),
    dl,
  ]);

  if (c.maps && c.maps.googleMaps) {
    info.append(el("p", { style: "margin-top:14px" }, [
      el("a", { href: c.maps.googleMaps, target: "_blank", rel: "noopener", text: "View on Google Maps ↗" }),
    ]));
  }

  const detail = el("div", { class: "detail" }, [
    el("img", { src: c.flags.svg || c.flags.png, alt: c.flags.alt || "Flag of " + c.name.common }),
    info,
  ]);

  // Border countries: clickable chips that load the neighbour's details
  const wrapper = el("div", {}, [detail]);
  if (c.borders && c.borders.length) {
    const chips = el("div", { class: "border-chips" });
    c.borders.forEach((borderCode) => {
      const neighbour = state.countries.find((x) => x.cca3 === borderCode);
      chips.append(el("button", {
        class: "border-chip",
        text: neighbour ? neighbour.name.common : borderCode,
        onclick: () => openDetails(borderCode),
      }));
    });
    wrapper.append(el("div", { class: "borders" }, [el("h3", { text: "Border countries" }), chips]));
  }
  return wrapper;
}

function closeModal() {
  modal.hidden = true;
  document.body.style.overflow = "";
  if (lastFocused && lastFocused.focus) lastFocused.focus();
}

modal.addEventListener("click", (event) => {
  if (event.target.hasAttribute("data-close")) closeModal();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !modal.hidden) closeModal();
});

/* ---------- Controls ---------- */
function debounce(fn, delay) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delay);
  };
}

searchInput.addEventListener("input", debounce(render, 250));
regionSelect.addEventListener("change", render);
sortSelect.addEventListener("change", render);

favToggle.addEventListener("click", () => {
  state.favoritesOnly = !state.favoritesOnly;
  favToggle.setAttribute("aria-pressed", state.favoritesOnly);
  render();
});

/* ---------- Dark mode ---------- */
function applyTheme(mode) {
  document.body.classList.toggle("dark", mode === "dark");
  themeBtn.textContent = mode === "dark" ? "☀️" : "🌙";
}

themeBtn.addEventListener("click", () => {
  const next = document.body.classList.contains("dark") ? "light" : "dark";
  applyTheme(next);
  writeStorage("theme", next);
});

/* ---------- Start ---------- */
applyTheme(readStorage("theme") === "dark" ? "dark" : "light");
loadFavorites();
loadCountries();

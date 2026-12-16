// ============================================================
// Origine dei dati: archivio unico dei risultati paralimpici.
// Le pagine leggono l'app Apps Script del pannello (vista "clubazzurro"):
// elenco della stagione, fasce e classi arrivano dalla scheda Club Azzurro
// del Foglio, i risultati dalla scheda Risultati. Se l'app non risponde,
// si usa la copia di riserva salvata nel sito (dati-riserva.json).
// ============================================================
// La scheda di un atleta aperta dal Radar (tutti=1) legge tutto l'archivio, perché
// l'atleta può non essere nel Club Azzurro.
const URL_DATI = "https://script.google.com/macros/s/AKfycbxVwnzo-EBqHz3-ewydbLcv3H0gSx8UgqMK9Ora1BZufA3v58sn9DY_5AN5Lv0di-BZ8Q/exec?p=dati&vista="
  + (new URLSearchParams(window.location.search).get("tutti") ? "tutto" : "clubazzurro");

// "BAGAINI Riccardo" -> "Bagaini Riccardo", "D'ADDA Daniele" -> "D'Adda Daniele"
function nomeSito(nome) {
  return String(nome || "").trim().split(/\s+/).map(p => {
    if (p !== p.toUpperCase()) return p;
    return p.toLowerCase().replace(/(^|['\-])([a-zà-ÿ])/g, (m, a, b) => a + b.toUpperCase());
  }).join(" ");
}

function numeroConVirgola(n) {
  return n === "" || n == null ? "" : String(n).replace(".", ",");
}

// Scarica i dati dall'app; li tiene in memoria nella scheda del browser per 10 minuti,
// cosi' passando da una pagina all'altra non si riscaricano. Se l'app non risponde,
// usa la copia di riserva salvata nel sito.
async function caricaJSON(url, riserva) {
  const chiave = "archivio:" + url;
  try {
    const salvato = JSON.parse(sessionStorage.getItem(chiave) || "null");
    if (salvato && Date.now() - salvato.t < 10 * 60 * 1000) return salvato.d;
  } catch (e) { /* niente memoria disponibile */ }
  try {
    const r = await fetch(url, { cache: "no-store" });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const d = await r.json();
    try { sessionStorage.setItem(chiave, JSON.stringify({ t: Date.now(), d })); } catch (e) { /* troppo grande: pazienza */ }
    return d;
  } catch (e) {
    console.warn("Archivio non raggiungibile, uso la copia di riserva:", e.message);
    const r = await fetch(riserva);
    if (!r.ok) throw new Error("network");
    return r.json();
  }
}

let _archivio = null;
let _stagione = { anno: "", fascia: {}, classe: {}, ids: new Set() };

async function caricaArchivio() {
  if (_archivio) return _archivio;
  _archivio = (async () => {
    const dati = await caricaJSON(URL_DATI, "dati-riserva.json");
    // elenco della stagione: l'anno piu' recente presente nella scheda Club Azzurro
    const anni = [...new Set((dati.clubAzzurro || []).map(x => x.anno))].sort();
    const anno = anni[anni.length - 1] || "";
    (dati.clubAzzurro || []).filter(x => x.anno === anno).forEach(x => {
      const a = dati.atleti[x.id];
      if (!a) return;
      const nome = nomeSito(a[0]);
      _stagione.ids.add(nome);
      _stagione.fascia[nome] = x.fascia;
      _stagione.classe[nome] = x.classe;
    });
    _stagione.anno = anno;
    const C = {};
    dati.colonneRisultati.forEach((c, i) => { C[c] = i; });
    const atleti = Object.keys(dati.atleti).map(id => {
      const a = dati.atleti[id];
      return { id, "Atleta": nomeSito(a[0]), "Categoria/e": a[3], "Sesso": a[2], "Anno di nascita": a[1] };
    });
    const perId = {};
    atleti.forEach(a => { perId[a.id] = a; });
    const risultati = dati.risultati.map(r => {
      const m = dati.manifestazioni[r[C.idMan]] || [];
      const spec = r[C.specialita];
      const atleta = perId[r[C.idAtleta]];
      return {
        "Data": r[C.data], "Gara": m[0] || "", "Luogo": m[3] || "", "IdGara": r[C.idMan], "Specialità": spec,
        "Cat.": r[C.classe], "Sesso": (atleta && atleta["Sesso"]) || r[C.sesso], "Link": r[C.link],
        "Atleta": atleta ? atleta["Atleta"] : nomeSito(r[C.nome]), "Risultato": r[C.risultato],
        "Posizione": r[C.pos], "Note": r[C.note], "Tipo": /\d+ m\b/.test(spec) ? "tempo" : "misura",
        "Risultato numerico": r[C.num], "Vento": r[C.vento], "Attrezzo": r[C.attrezzo],
        "Anno": (String(r[C.data]).match(/\d{4}$/) || [""])[0],
        "Valido PB/SB": r[C.valido] ? r[C.num] : ""
      };
    });
    segnaPbSb(risultati);
    return { "Atleti": atleti, "Risultati": risultati, generato: dati.generato };
  })();
  return _archivio;
}

// Stessa interfaccia della versione precedente (che leggeva il vecchio Foglio):
// le pagine chiedono "Atleti" o "Risultati" e ricevono righe con le stesse colonne.
async function fetchSheet(sheetName) {
  let dati;
  try {
    dati = await caricaArchivio();
  } catch (e) {
    throw new Error("network");
  }
  return (dati[sheetName] || []).map(r => Object.assign({}, r));
}

// Converte una data in formato "gg/mm/aaaa" (o simile) in un valore
// ordinabile; se il formato non e' riconosciuto, ritorna 0 (va in fondo).
function parseDateValue(s) {
  if (!s) return 0;
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return new Date(+m[3], +m[2] - 1, +m[1]).getTime();
  const t = Date.parse(s);
  return isNaN(t) ? 0 : t;
}

function qs(name) {
  return new URLSearchParams(window.location.search).get(name);
}

// PB e SB automatici: per ogni atleta e specialità, in ordine di data, un risultato
// valido è PB se migliora il miglior risultato precedente dell'archivio, SB se
// migliora il migliore della stessa stagione (il primo risultato in assoluto e il
// primo della stagione non vengono segnati, perché non c'è un confronto).
function segnaPbSb(risultati) {
  const gruppi = {};
  risultati.forEach(r => {
    if (!r["Valido PB/SB"]) return;
    const v = parseFloat(String(r["Valido PB/SB"]).replace(",", "."));
    if (isNaN(v)) return;
    r._v = v;
    (gruppi[r["Atleta"] + "|" + r["Specialità"]] = gruppi[r["Atleta"] + "|" + r["Specialità"]] || []).push(r);
  });
  Object.values(gruppi).forEach(lista => {
    lista.sort((a, b) => parseDateValue(a["Data"]) - parseDateValue(b["Data"]));
    const tempo = lista[0]["Tipo"] === "tempo";
    const meglio = (a, b) => tempo ? a < b : a > b;
    let pb = null; const sb = {};
    lista.forEach(r => {
      const anno = r["Anno"];
      if (pb !== null && meglio(r._v, pb)) r["Segno"] = "PB";
      else if (sb[anno] !== undefined && meglio(r._v, sb[anno])) r["Segno"] = "SB";
      if (pb === null || meglio(r._v, pb)) pb = r._v;
      if (sb[anno] === undefined || meglio(r._v, sb[anno])) sb[anno] = r._v;
    });
  });
}

// Testo della colonna Note con la sigla PB/SB automatica, se non è già scritta
function noteConSegno(r) {
  let n = r["Note"] || "";
  const s = r["Segno"] || "";
  // un record (WR, RE, RI, MP, PI) è già anche PB e SB: le due sigle non si aggiungono
  if (/\b(WR|RE|RI|MP|PI)\b/.test(n)) return n.replace(/\s*\b(PB|SB)\b/g, "").trim();
  if (!s || new RegExp("\\b" + s + "\\b").test(n)) return n;
  return n ? n + " " + s : s;
}

// Determina l'evidenziazione della riga in base alle sigle scritte nella
// colonna Note e a quella automatica PB/SB: priorita' dal record piu' importante al piu' comune.
function rigaEvidenziata(note, segno) {
  const n = (note || "") + " " + (segno || "");
  if (/\bWR\b/.test(n)) return "is-wr";
  if (/\bRE\b/.test(n)) return "is-re";
  if (/\b(RI|MP)\b/.test(n)) return "is-ri"; // la MP ha lo stesso colore del record italiano
  if (/\bPB\b/.test(n)) return "is-pb";
  if (/\bSB\b/.test(n)) return "is-sb";
  return "";
}

// Converte un valore numerico (es. "145,50", secondi) nel formato tradizionale
// usato nel resto del database: 1'01"01 se sopra il minuto, 13"28 se sotto.
// Per le misure (lanci/salti) mostra semplicemente il numero con la virgola.
function formatRisultato(valore, tipo) {
  if (!valore) return "";
  const num = parseFloat(String(valore).replace(",", "."));
  if (isNaN(num)) return valore;
  if (tipo !== "tempo") return num.toFixed(2).replace(".", ",");
  if (num >= 60) {
    const minuti = Math.floor(num / 60);
    const secondi = (num - minuti * 60).toFixed(2).padStart(5, "0");
    const [s, c] = secondi.split(".");
    return `${minuti}'${s}"${c}`;
  }
  const [s, c] = num.toFixed(2).split(".");
  return `${s}"${c}`;
}

// Formatta il vento: segno "+" per i positivi, "-" gia' presente per i
// negativi, nessun segno per zero, e sempre un decimale (es. 0,0 / +1,1 / -2,0).
function formatVento(valore) {
  if (valore === "" || valore === null || valore === undefined) return "";
  const num = parseFloat(String(valore).replace(",", "."));
  if (isNaN(num)) return valore;
  const segno = num > 0 ? "+" : (num < 0 ? "-" : "");
  return segno + Math.abs(num).toFixed(1).replace(".", ",");
}

function linkToAtleta(nome, tutti) {
  return `atleta.html?nome=${encodeURIComponent(nome)}` + (tutti ? "&tutti=1" : "");
}
// Il nome della gara da solo non basta: la stessa manifestazione si ripete
// ogni anno con lo stesso nome, quindi aggiungiamo l'anno (ricavato dalla
// data del risultato) per distinguere le diverse edizioni.
function linkToGara(nome, data, id) {
  if (id) return `gara.html?id=${encodeURIComponent(id)}`;
  const anno = data ? (String(data).match(/\d{4}$/) || [])[0] : null;
  const base = `gara.html?nome=${encodeURIComponent(nome)}`;
  return anno ? `${base}&anno=${anno}` : base;
}

function escapeHtml(s) {
  return (s || "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}

// Mostra un messaggio di stato (caricamento / errore / vuoto) al posto di una tabella.
function renderState(container, message, isError) {
  container.innerHTML = `<p class="state-msg${isError ? " error" : ""}">${message}</p>`;
}

const ERROR_MSG = "Non riesco a leggere l'archivio dei risultati in questo momento. Riprova tra qualche minuto.";

// Toglie accenti, spazi e punteggiatura per confrontare due nomi in modo
// tollerante a piccole differenze di scrittura (es. "Mohamed" / "Mohammed").
function normalizzaNome(s) {
  return (s || "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "") // toglie accenti
    .toUpperCase()
    .replace(/[^A-Z]/g, "");
}

function distanzaLevenshtein(a, b) {
  const m = a.length, n = b.length;
  const d = [];
  for (let i = 0; i <= m; i++) d.push([i]);
  for (let j = 0; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const costo = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + costo);
    }
  }
  return d[m][n];
}

// ============================================================
// Elenco Club Azzurro della stagione, con fascia e classe: arrivano dalla
// scheda Club Azzurro dell'archivio (vedi caricaArchivio). Per cambiare
// l'elenco basta aggiungere le righe del nuovo anno in quella scheda.
// ============================================================
function nelRosterUfficiale(nome) {
  return _stagione.ids.has(nome);
}

function fasciaAtleta(nome) {
  return _stagione.fascia[nome] || "";
}

function classeUfficiale(nome) {
  return _stagione.classe[nome] || "";
}

function annoElenco() {
  return _stagione.anno;
}

// Ordine di visualizzazione delle specialita' su corsa, dalla piu' breve alla
// piu' lunga (l'indoor subito dopo l'equivalente all'aperto, es. 100 m poi
// indoor 60 m - non esistendo i 100 m indoor). Salti e lanci, non essendo
// una progressione di distanza, restano in ordine alfabetico e vengono
// mostrati dopo tutte le corse.
const ORDINE_SPECIALITA = [
  "100 m", "200 m", "400 m", "800 m", "1500 m",
  "lungo", "alto", "peso", "disco", "giavellotto",
  "indoor 60 m", "indoor 200 m", "indoor 400 m", "indoor 1500 m"
];
function confrontaSpecialita(a, b) {
  const ia = ORDINE_SPECIALITA.indexOf(a);
  const ib = ORDINE_SPECIALITA.indexOf(b);
  if (ia >= 0 && ib >= 0) return ia - ib;
  if (ia >= 0) return -1;
  if (ib >= 0) return 1;
  return a.localeCompare(b);
}

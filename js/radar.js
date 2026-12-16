// Pagina Radar: miglior risultato valido nella finestra di qualificazione dell'evento di riferimento
// (scheda Impostazioni dell'archivio) confrontato con il MES della gara (scheda MES).
// Mostra gli atleti che arrivano almeno alla soglia (es. 90% del MES).
const URL_EMERGENTI = URL_DATI.replace(/vista=[a-z]+/, "vista=emergenti");

function tempoDa(t) {
  const s = String(t || "").trim(); let m;
  if ((m = s.match(/^(\d+)'(\d{1,2})"(\d{1,2})$/))) return +m[1] * 60 + +m[2] + +m[3] / 100;
  if ((m = s.match(/^(\d+)"(\d{1,2})$/))) return +m[1] + +m[2] / 100;
  const n = parseFloat(s.replace(",", ".")); return isNaN(n) ? null : n;
}
const eCorsa = spec => /\d\s*m$/.test(spec);
const numeroClasse = c => (String(c || "").match(/\d+/) || [""])[0];

(async function () {
  const box = document.getElementById("table-container");
  let dati;
  try { dati = await caricaJSON(URL_EMERGENTI, "radar-riserva.json"); }
  catch (e) { renderState(box, "Impossibile caricare i dati.", true); return; }
  // pannello non ancora aggiornato alla versione 7: la risposta non ha i MES, si usa la copia di riserva
  if (!dati.mes) { try { dati = await (await fetch("radar-riserva.json")).json(); } catch (e) { renderState(box, "Impossibile caricare i dati.", true); return; } }

  const C = {}; dati.colonneRisultati.forEach((c, i) => { C[c] = i; });
  const soglia = parseFloat(String(dati.soglia || "90").replace(",", ".")) || 90;
  const ev = (dati.eventi || []).find(e => e.id === dati.evento) || { nome: dati.evento, finestra: "" };
  document.getElementById("titolo").textContent = "Radar — " + ev.nome;
  document.getElementById("info").innerHTML = "Evento di riferimento: <strong>" + escapeHtml(ev.nome) + "</strong> · " + escapeHtml(ev.finestra)
    + " · soglia: <strong>" + soglia + "% del MES</strong>. Soglia ed evento si cambiano nella scheda Impostazioni dell'archivio, i MES nella scheda MES. Dati aggiornati al " + escapeHtml(dati.generato || "") + ".";

  // elenco Club Azzurro della stagione più recente
  const anni = [...new Set((dati.clubAzzurro || []).map(x => x.anno))].sort();
  const annoCA = anni[anni.length - 1];
  const ca = {};
  (dati.clubAzzurro || []).filter(x => x.anno === annoCA).forEach(x => { ca[x.id] = x.fascia || "Club Azzurro"; });

  const monitorati = new Set(dati.monitorati || []);

  // MES: [sesso, specialità, gara, classi ammesse, MES]
  const mes = (dati.mes || []).map(m => ({ sesso: m[0], spec: m[1], gara: m[2], classi: String(m[3]).split(/[,\s]+/).map(numeroClasse), testo: m[4], n: tempoDa(m[4]) }));
  function trovaMes(sesso, spec, classe) {
    const n = numeroClasse(classe);
    return mes.find(m => m.sesso === sesso && m.spec === spec && n && m.classi.includes(n));
  }

  const annoOggi = new Date().getFullYear();
  const migliori = {};
  dati.risultati.forEach(r => {
    const a = dati.atleti[r[C.idAtleta]]; if (!a) return;
    const sesso = a[2] || r[C.sesso];
    let classe = r[C.classe];
    if (!/\d/.test(classe)) classe = a[3];
    const m = trovaMes(sesso, r[C.specialita], classe) || trovaMes(sesso, r[C.specialita], a[3]);
    if (!m || m.n == null) return;
    const v = parseFloat(String(r[C.num]).replace(",", ".")); if (isNaN(v) || !v) return;
    const pct = eCorsa(m.spec) ? m.n / v * 100 : v / m.n * 100;
    const k = r[C.idAtleta] + "|" + m.spec + "|" + m.gara;
    if (!migliori[k] || pct > migliori[k].pct) {
      const man = dati.manifestazioni[r[C.idMan]] || [];
      migliori[k] = { id: r[C.idAtleta], nome: nomeSito(a[0]), anno: a[1], sesso, classe, spec: m.spec, gara: m.spec + " " + m.gara,
        risultato: r[C.risultato], vento: r[C.vento], mes: m.testo, pct, data: r[C.data], gare: man[0] || "", luogo: man[3] || "", link: r[C.link] || man[5] || "", ca: ca[r[C.idAtleta]] || "", mon: monitorati.has(r[C.idAtleta]) };
    }
  });
  const righe = Object.values(migliori).filter(x => x.pct >= soglia).sort((x, y) => y.pct - x.pct);

  const fSpec = document.getElementById("filter-spec");
  [...new Set(righe.map(x => x.spec))].sort(confrontaSpecialita).forEach(s => { const o = document.createElement("option"); o.value = o.textContent = s; fSpec.appendChild(o); });

  function render() {
    const q = document.getElementById("search").value.trim().toLowerCase();
    const sex = document.getElementById("filter-sex").value, spec = fSpec.value;
    const gr = document.getElementById("filter-gruppo").value, soloMes = document.getElementById("filter-mes").checked;
    const vis = righe.filter(x => (!q || x.nome.toLowerCase().includes(q)) && (!sex || x.sesso === sex) && (!spec || x.spec === spec)
      && (!gr || (gr === "ca" ? x.ca : gr === "mon" ? (!x.ca && x.mon) : (!x.ca && !x.mon))) && (!soloMes || x.pct >= 100));
    const nEm = vis.filter(x => !x.ca && !x.mon).length;
    document.getElementById("count").textContent = vis.length + (vis.length === 1 ? " prestazione" : " prestazioni") + " (" + nEm + " di emergenti)";
    if (!vis.length) { renderState(box, "Nessun atleta corrisponde ai filtri."); return; }
    box.innerHTML = '<div class="table-wrap"><table><thead><tr><th>Atleta</th><th>Anno</th><th>Gara MES</th><th>Classe</th><th>Risultato</th><th>MES</th><th>% MES</th><th>Data</th><th>Manifestazione</th><th></th></tr></thead><tbody>'
      + vis.map(x => {
        const nome = '<a href="' + linkToAtleta(x.nome, !x.ca) + '">' + escapeHtml(x.nome) + '</a>';
        const eta = x.anno ? escapeHtml(x.anno) + ' <span style="color:var(--muted)">(' + (annoOggi + 1 - x.anno) + ' nel ' + (annoOggi + 1) + ')</span>' : '';
        const ris = escapeHtml(x.risultato) + (x.vento ? ' <span style="color:var(--muted)">(' + escapeHtml(x.vento) + ')</span>' : '');
        const gara = x.link ? '<a href="' + escapeHtml(x.link) + '" target="_blank" rel="noopener">' + escapeHtml(x.gare || "risultati") + '</a>' : escapeHtml(x.gare);
        const tag = x.ca ? '<span class="tag ca">' + escapeHtml(x.ca) + '</span>' : x.mon ? '<span class="tag mon">monitorato</span>' : '<span class="tag em">emergente</span>';
        return '<tr class="' + [x.pct >= 100 ? 'mes-ok' : '', x.ca ? 'ca-row' : ''].join(' ').trim() + '"><td class="wrap">' + nome + '</td><td>' + eta + '</td><td>' + escapeHtml(x.gara) + '</td><td>' + escapeHtml(x.classe) + '</td>'
          + '<td class="num-cell">' + ris + '</td><td class="num-cell">' + escapeHtml(x.mes) + '</td>'
          + '<td><span class="pct">' + x.pct.toFixed(1).replace(".", ",") + '%</span><span class="pct-bar"><i style="width:' + Math.min(100, Math.max(0, (x.pct - soglia) / (100 - soglia) * 100)) + '%"></i></span></td>'
          + '<td>' + escapeHtml(x.data) + '</td><td class="wrap">' + gara + (x.luogo ? ' <span style="color:var(--muted)">· ' + escapeHtml(x.luogo) + '</span>' : '') + '</td><td>' + tag + '</td></tr>';
      }).join("") + '</tbody></table></div>';
  }
  ["search", "filter-sex", "filter-spec", "filter-gruppo", "filter-mes"].forEach(id => { const el = document.getElementById(id); el.addEventListener("input", render); el.addEventListener("change", render); });
  render();
})();

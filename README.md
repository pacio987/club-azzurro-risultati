# Sito Club Azzurro — Risultati Nazionale Atletica Leggera Paralimpica

Sito statico che legge i dati **dall'archivio unico dei risultati paralimpici**
(Foglio "Archivio unico risultati paralimpici") tramite l'app Apps Script del
pannello di inserimento, indirizzo `.../exec?p=dati&vista=clubazzurro`.
Non serve ricaricare nulla su GitHub quando entra un risultato: il sito si
aggiorna da solo a ogni visita.

- **Elenco della stagione, fasce e classi**: scheda *Club Azzurro* del Foglio
  (una riga per atleta e anno). Il sito mostra l'anno più recente; per la nuova
  stagione basta aggiungere le righe del nuovo anno.
- **Risultati, gare, schede atleta**: tutti i risultati in archivio degli atleti
  che sono o sono stati nel Club Azzurro. PB e SB sono calcolati dalla colonna
  "Valido PB/SB" (esclude vento irregolare, DQ e risultati non numerici).
- **Copia di riserva**: se l'app non risponde, le pagine usano `dati-riserva.json`.

L'indirizzo dell'app si cambia in una sola riga di `js/data.js` (`URL_DATI`).

# Tagesplan – Tageskalender mit Live-Zeitlinie

Ein Tageskalender (00:00–24:00) mit einer roten Zeitlinie, die in Echtzeit über die Aktivitäten läuft, und einer To-do-Seitenleiste. Alle Daten bleiben im Browser (localStorage).

## Starten

**Variante A – ohne alles:** `index.html` im Browser öffnen (Doppelklick).

**Variante B – mit lokalem Server** (Node.js ≥ 16, keine Installation nötig):

```bash
cd tageskalender
npm start            # → http://localhost:5173
```

Zum Testen auf dem Handy im selben WLAN: `npm run start:lan` und dann `http://<IP-deines-Rechners>:5173` öffnen.

> Hinweis: localStorage ist pro „Adresse“ getrennt. Daten, die du unter `file://…/index.html` anlegst, siehst du unter `http://localhost:5173` nicht (und umgekehrt). Bleib also bei einer Variante.

## Bedienung

| Aktion | So geht's |
| --- | --- |
| Aktivität anlegen | Auf eine freie Stelle in der Zeitachse klicken (Startzeit vorausgefüllt) oder „+ Aktivität“ / Taste **N** |
| Bearbeiten | Block anklicken (bzw. antippen) oder fokussieren und **Enter** |
| Verschieben | Block ziehen (Raster: 15 Min). Auf dem Handy: kurz gedrückt halten, dann ziehen |
| Dauer ändern | Unteren Rand des Blocks ziehen |
| Löschen | Im Dialog „Löschen“ oder Block fokussieren und **Entf** – mit „Rückgängig“ |
| Auf anderen Tag legen | Im Dialog das Datum ändern |
| Tage wechseln | ‹ › bzw. **←** **→**, „Heute“ bzw. **T**, Klick aufs Datum öffnet den Datumswähler |
| To-do hinzufügen | Ins Feld tippen, **Enter** |
| To-do umsortieren | Am Griff ⋮⋮ ziehen |
| To-do einplanen | Am Griff ⋮⋮ in den Kalender ziehen → wird zu einer 1-Stunden-Aktivität |
| To-do umbenennen | Doppelklick auf den Text |
| Design | Knopf oben rechts: System → Hell → Dunkel |

## Technik

- Pures HTML, CSS und JavaScript – kein Framework, kein Build-Schritt, keine Abhängigkeiten.
- `index.html` (Struktur), `style.css` (Design inkl. Dark Mode & Responsive), `app.js` (Logik), `serve.js` (Mini-Server für `npm start`).
- Drag & Drop über Pointer Events → funktioniert mit Maus, Touch und Stift.
- Daten unter dem Schlüssel `tagesplan:v1` in localStorage; Änderungen werden zwischen offenen Tabs synchronisiert.
- Aktivitäten enden spätestens um 24:00 (über Mitternacht hinaus geht nicht).

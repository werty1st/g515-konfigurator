# G515 Konfigurator

*Web app that sets key bindings and RGB lighting of the Logitech G515 LIGHTSPEED TKL and saves them in the keyboard itself, without any Logitech software. Runs in Chrome or Edge through WebHID. Interface in English, German, French, Spanish, Italian, Portuguese, Dutch and Polish, chosen from the browser's language. Unofficial, not affiliated with Logitech.*

**[Konfigurator öffnen](https://werty1st.github.io/g515-konfigurator/)** · [Demo ohne Tastatur](https://werty1st.github.io/g515-konfigurator/?demo)

![Beleuchtung mit Regenbogen-Welle und Farbpaletten](docs/licht.png)

## Aufgebaut auf

Dieses Projekt gäbe es nicht ohne die Vorarbeit anderer, die das Protokoll der Tastatur entschlüsselt und dokumentiert haben. Danke!

| Projekt | Was hier davon steckt | Lizenz |
| --- | --- | --- |
| **[csmarvz/g-lite](https://github.com/csmarvz/g-lite)** | wichtigste Grundlage: Dateiformate für Belegung und Profil der G515, Mitschnitte für die Tests, Vorbild für die Oberfläche | MIT |
| **[mevdschee/logirgb](https://github.com/mevdschee/logirgb)** | HID++-Protokoll und Beleuchtungseffekte | MIT |
| **[HolyJoey/Lghub](https://github.com/HolyJoey/Lghub)** | Aufbau der Oberfläche, Schalter für die eigene Belegung | MIT |
| **[federico-duppa/logitech-g515-onboard](https://github.com/federico-duppa/logitech-g515-onboard)** | Ablauf beim Speichern in der G515 | GPL-3.0 |
| **[OpenMouse-Project/keyboard-protocol](https://github.com/OpenMouse-Project/keyboard-protocol)** | Kodierung und Übertragung eigener Animationen | AGPL-3.0 |
| **[theo-antonescu/logi-ghub-linux](https://github.com/theo-antonescu/logi-ghub-linux)** | Beschreibung der Effekt-Speicherplätze | GPL-2.0 |
| **[itsNintu/g502x-onboard-rgb](https://github.com/itsNintu/g502x-onboard-rgb)** | Protokollnotizen zum Speichern von Effekten, vor allem wie der Effektspeicher angesprochen wird | MIT |

## Benutzen

1. [Seite](https://werty1st.github.io/g515-konfigurator/) in Chrome oder Edge öffnen. Safari und Firefox können kein WebHID. Wer mag, installiert sie über das Symbol in der Adressleiste als eigene App; nach dem ersten Öffnen startet sie auch ohne Internet.
2. Tastatur per USB-Kabel oder Bluetooth anschließen und „Tastatur verbinden“ klicken. Über Bluetooth braucht der Browser unter macOS die Freigabe „Eingabeüberwachung“ (Systemeinstellungen → Datenschutz & Sicherheit).
3. Einstellen und „In Tastatur speichern“. Währenddessen die Verbindung nicht trennen.

**Zwischen USB und Bluetooth wechseln:** zuerst an der Tastatur selbst umschalten (für USB auch das Kabel anschließen), dann auf der Seite „USB / Bluetooth wechseln“ klicken und die G515 auswählen. Der Knopf auf der Seite allein ändert die Verbindung nicht.

| Einstellung | USB | Bluetooth |
| --- | --- | --- |
| Tastenbelegung, eingebaute Effekte, Helligkeit, Energie, Backup | ✓ | ✓ |
| Eigene Effekte und Farben einzelner Tasten **ansehen** | ✓ | ✓ (ruckelt) |
| Eigene Effekte und Farben einzelner Tasten **speichern** | ✓ | nur per USB, wartet so lange im Browser |

Ein Backup enthält Belegung, Licht samt eigenem Effekt, Helligkeit und Schalter. Fehlt der eigene Effekt in der Tastatur und ist kein Kabel angeschlossen, wird alles andere sofort eingespielt. Der Effekt bleibt im Browser vorgemerkt und lässt sich per USB nachträglich übertragen.

Belegung und Licht liegen danach in der Tastatur und gelten an jedem Rechner. Vor jedem Speichern sichert der Browser den alten Zustand, unter „Backup“ lässt er sich zurückholen. Die Seite überträgt keine Daten ins Netz.

Der LIGHTSPEED-Empfänger wird nicht unterstützt. Die Oberfläche startet in der Sprache des Browsers (Deutsch, Englisch, Französisch, Spanisch, Italienisch, Portugiesisch, Niederländisch, Polnisch), unten links lässt sie sich umstellen. Das Tastenbild zeigt immer das deutsche ISO-Layout.

## Tasten

Jede Taste außer Fn lässt sich mit Medienfunktionen, anderen Tasten, Kombinationen oder Mausklicks belegen. Ein Klick legt Mute, Leiser und Lauter auf DRU, ROL und P/U.

![Tastenbelegung mit Mute, Vol− und Vol+ auf DRU, ROL und P/U](docs/tasten.png)

## Licht

- **Eingebaute Effekte:** Statisch, Atmen, Farbzyklus, Welle, Ripple, Pulsar Point.
- **Eigene Effekte:** Fest, Farbverlauf, Welle, Farbwechsel, Atmen, Komet, Regen, Funkeln und Feuer, mit 16 Farbpaletten oder eigenen Farben, Richtung und Tempo.
- **Einzelne Tasten** behalten auf Wunsch eine feste Farbe, zum Beispiel Rot und Grün für Leiser und Lauter.

Änderungen sind sofort live auf der Tastatur zu sehen, nur Pulsar Point nicht.

![Dieselbe Ansicht im hellen Design](docs/hell.png)

## Grenzen

- Eigene Effekte lassen sich nur per USB-Kabel dauerhaft speichern. Auf einer G515 LIGHTSPEED TKL ist das bestätigt, auf der reinen Kabelversion noch nicht probiert. Die LIGHTSPEED hat Platz für einen eigenen Effekt, ein neuer ersetzt den alten.
- Auf Tastendruck reagiert nur der eingebaute Effekt Ripple.
- Die Tastatur gibt die Bilder eigener Effekte nicht zurück. Die Einstellungen dazu (Muster, Farben, Tempo) speichert die Seite deshalb mit im Namensfeld des Effekts, so erscheinen sie auch in einem anderen Browser. Dafür sind 35 Bytes Platz: Mit einer der Paletten reicht das für sieben einzeln gefärbte Tasten. Größere Effekte lassen sich nur in dem Browser bearbeiten, in dem sie entstanden sind.
- Makros lassen sich nicht aufnehmen, vorhandene bleiben erhalten.

## Entwickeln

Kein Build, keine Abhängigkeiten: `index.html` direkt öffnen, mit `?demo` läuft eine simulierte Tastatur. `node test.js` prüft Protokoll und Dateiformate. Jeder Push auf `main` testet und veröffentlicht die Seite.

| Datei | Inhalt |
| --- | --- |
| `index.html` | Oberfläche |
| `g515.js` | HID++-Protokoll, Dateiformat, Backup |
| `effects.js` | berechnet eigene Effekte |
| `lang.js` | Übersetzungen |
| `fake.js` | simulierte Tastatur für Tests und Demo |

## Lizenz

[AGPL-3.0](LICENSE), © 2026 werty1st. Hinweise zu übernommenen MIT-Teilen stehen in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Inoffiziell und nicht mit Logitech verbunden. Logitech, G HUB und LIGHTSPEED sind Marken von Logitech.

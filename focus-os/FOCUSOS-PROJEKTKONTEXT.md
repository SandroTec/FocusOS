# FocusOS – Projektkontext für die Weiterentwicklung

Stand: 7. Dezember 2026. Dieses Dokument beschreibt den lokalen Projektstand einschließlich noch nicht commiteter Änderungen. Es dient als Gesprächsgrundlage für Produkt- und Architekturentscheidungen. Die tatsächliche Implementierung und die Konfiguration der laufenden Supabase-Instanz sollten vor Änderungen überprüft werden.

## Idee und Ziel

FocusOS ist eine persönliche Produktivitäts- und Analytics-Web-App. Sie soll dabei helfen, Arbeitszeit, Lernen, Projekte, Gewohnheiten, Sport und persönliche Ziele an einem Ort zu erfassen und verständlich auszuwerten. Das Produkt entsteht aus praktischen Bedürfnissen des Entwicklers im Alltag und wird anhand eigener Nutzung laufend verfeinert.

Die zentrale Produktfrage lautet: Was habe ich gemacht, was habe ich mir vorgenommen und wie weit bin ich damit? Die App soll übersichtlich bleiben und nicht durch zu viele Kategorien oder zusätzliche Eingaben kompliziert werden. Bestehende Aktivitäten sollen nach Möglichkeit mehrfach sinnvoll ausgewertet werden, ohne sie erneut erfassen zu müssen.

Das ursprüngliche Design orientierte sich an einem dunklen Dashboard-Mock-up mit Karten, Diagrammen und leuchtenden Akzenten. Inzwischen gibt es auch einen hellen Modus und anpassbare Designprofile. Desktop, Widescreen und Smartphone sind relevante Einsatzorte; eine funktionierende, lesbare mobile Darstellung ist ein wiederkehrendes Ziel.

## Aktuelle Funktionen

### Dashboard

- Überblick über Focus, Habits, Aktivität und Ziele für einen ausgewählten Zeitraum.
- Aufteilung der Focus-Zeit in **Project work**, **Learning** und **Other**, als Donut- oder Balkendiagramm. Für die Focus-Karte kann zwischen einem einzelnen Tag und dem ausgewählten Zeitraum gewechselt werden.
- Wochenraster der Habits, Zeitdiagramm, Aktivitätenübersicht und Fortschritt aktiver Ziele.
- Wochenweise Navigation und Kalender für eine ganze Woche oder einen frei gewählten Datumsbereich. Die Auswahl wird seitenübergreifend genutzt und über URL-Parameter abgebildet.
- Die letzte lokale Anpassung gibt Beschriftungen in Habit-Raster und Zeitdiagramm mehr Platz und erlaubt bei schmalen Ansichten horizontales Scrollen. Sie wurde gebaut, aber noch nicht auf einem echten Smartphone visuell geprüft.

### Focus

- Timer für eine Focus-Session mit Titel, Aktivitätsbereich und optionaler Projektverknüpfung. Nach dem Beenden folgt eine Bewertung; eine noch ausstehende Bewertung wird im Datenmodell berücksichtigt.
- Vergangene Sessions lassen sich manuell über Tag und Dauer in Minuten oder Stunden erfassen; außerdem sind Bewertung und Notizen möglich.
- Sessions können angezeigt, bearbeitet und gelöscht werden. Die Daten fließen in Dashboard, Projekte und Ziele ein.
- **Deep Work ist keine aktive zusätzliche Kategorie oder Checkbox mehr.** Diese Einteilung wurde nach praktischer Nutzung bewusst entfernt, weil sie sich mit Projektarbeit überschnitt. Historische Daten und Migrationen können noch entsprechende Altbegriffe enthalten.

### Projekte

- Projekte mit Name, Beschreibung, Farbe und Status: Active, Paused oder Completed.
- Optionale Deadline als Datum oder Datum mit Uhrzeit.
- Focus-Sessions können Projekten zugeordnet werden. Projektkarten zeigen die Zeit im ausgewählten Zeitraum und zusätzlich die Gesamtzeit sowie die Anzahl verknüpfter Sessions.
- Projekte können bearbeitet und gelöscht werden.

### Habits und Sport

- Habits lassen sich anlegen, bearbeiten, archivieren und an einzelnen Tagen abhaken. Die App zeigt Wochenansichten und Auswertungen für ausgewählte Zeiträume.
- Sportaktivitäten werden mit Sportart, Dauer, Datum, Intensität und optionalen Notizen erfasst und können bearbeitet oder gelöscht werden.
- Ein automatisch getrackter **Sport-Habit** wird aus Sporteinträgen abgeleitet. Mehrere Einträge an einem Tag zählen dabei als ein Sporttag; der Habit wird nicht manuell abgehakt.

### Ziele

- Ziele definieren einen Bereich (**Focus**, **Sport**, **Habit**), eine Metrik, einen Zielwert, eine Woche oder einen Monat und gegebenenfalls zusätzliche Filter.
- Zieldefinition und Zielauswertung sind getrennt: Die App berechnet Fortschritt aus vorhandenen Focus-Sessions, Sporteinträgen und Habit-Abschlüssen. Ein Ziel legt keine zweite Aktivität an.
- Zieldefinitionen sind versioniert. Änderungen gelten ab einer späteren Periode, damit historische Auswertungen frühere Zielwerte berücksichtigen können. Ziele können pausiert und archiviert werden.
- Dashboard und Goals-Seite zeigen Fortschritt und vergangene Zeiträume. Die Goals-Seite soll vor allem zeigen, was vorgenommen wurde, wo man steht und was noch fehlt.

### Konto und Darstellung

- Registrierung und Anmeldung per E-Mail und Passwort, E-Mail-Bestätigung, erneutes Senden der Bestätigung und Passwort-Reset.
- Auf der Account-Seite können E-Mail-Änderungen und ein Link zur Passwortänderung angefordert werden. Die E-Mail-Änderung ist für Bestätigung an alter und neuer Adresse vorgesehen; das setzt die passende Supabase-Einstellung voraus.
- Unter **Appearance**: festes Standarddesign plus drei benennbare persönliche Profile. Pro Profil sind Dark/Light, zwei globale Akzentfarben, Farben der drei Focus-Kategorien und der Diagrammtyp einstellbar. Eine Vorschau wird vor dem Speichern gezeigt; gespeicherte Einstellungen werden dem Konto zugeordnet.
- Google-Anmeldung wurde als späteres Feature diskutiert, ist aber noch nicht implementiert.

## Technologie und Datenfluss

- **Frontend:** statische Angular-Anwendung mit Standalone Components, TypeScript, Signals, Angular Router und SCSS. Das Repository verwendet Angular 21 und `@supabase/supabase-js`.
- **Backend:** Supabase Auth und PostgreSQL. Supabase ist die maßgebliche Datenquelle für angemeldete Nutzer; es gibt im MVP keine Offline-Warteschlange.
- **Sicherheit:** Daten sind Nutzern zugeordnet und sollen durch Row Level Security auf Datenbankebene geschützt sein. Im Frontend gehören nur öffentliche Projektwerte; Service-Role-Schlüssel dürfen nicht in den Browser gelangen.
- **Organisation:** `AuthService` verwaltet die Anmeldung, Repository-Services kapseln Datenbankzugriffe, `FocusStore` und `GoalsStore` halten Anwendungszustand, `AppearanceService` verwaltet Designprofile. `PeriodSelection` verwaltet den ausgewählten Zeitraum; Zielberechnungen liegen getrennt im Goal Evaluator.
- **Altbestand:** Vor der Supabase-Anbindung nutzte FocusOS Local Storage. Für vorhandene lokale Daten gibt es einen bestätigungspflichtigen Import in ein leeres Konto; der alte Bestand wird erst nach erfolgreichem Import entfernt.
- **E-Mails:** Supabase Auth nutzt einen konfigurierten SMTP-Versand; Resend wurde dafür eingerichtet. Tatsächliche Anbieter- und Dashboard-Einstellungen sind extern und können vom Repository abweichen.
- **Deployment:** statischer Angular-Build unter `/focus-os/`. Produktions-Build: `npm run build` bzw. `npm run build:server`; Upload des Inhalts von `dist/focus-os/browser` einschließlich `.htaccess`. Die Base-Href und das Server-Rewrite für direkte Routen und Reloads sind wichtig.
- **Datenbankänderungen:** SQL-Migrationen liegen in `supabase/migrations/` und müssen in Supabase in der richtigen Reihenfolge ausgeführt werden. Eine lokale Datei oder ein erfolgreicher Build bedeutet nicht, dass die Migration auf dem Server bereits ausgeführt wurde.

## Bisheriger Entwicklungsweg

1. Aus einem Mock-up entstand ein erstes lokales MVP als Produktivitätsdashboard. Funktionen und Gestaltung wurden gemeinsam iterativ entwickelt und anhand tatsächlicher Nutzung verbessert.
2. Der Einstieg nutzte Local Storage. Für mehrere Nutzer und serverübergreifende Nutzung folgte Supabase mit E-Mail-Authentifizierung, nutzergetrennten Daten, RLS und einem bestätigten Import des lokalen Altbestands.
3. Focus, Projektarbeit, Sport und Habits wurden verbunden. Der automatisch abgeleitete Sport-Habit vermeidet doppelte Eingaben.
4. Ziele kamen als eigener Kernbereich hinzu, mit einer ausdrücklich getrennten Definition und Auswertung vorhandener Aktivitäten sowie historisch nachvollziehbaren Versionen.
5. Die zunächst eingeführte Unterscheidung von Deep Work und Projektarbeit wurde nach erneuter Bewertung wieder entfernt. Projekte erhielten optionale Deadlines.
6. Historische Wochen und frei wählbare Zeiträume wurden über mehrere Bereiche hinweg zugänglich gemacht; Projektkarten zeigen sowohl Zeitraum- als auch Gesamtzeit.
7. Login und Account-Verwaltung wurden vereinfacht; anschließend kamen persönliche Erscheinungsbilder und alternative Diagramme hinzu.
8. Ein Schwerpunkt liegt weiterhin auf responsiver Gestaltung: Lesbarkeit, Abstände und konkrete Probleme werden anhand von Screenshots auf Desktop und Smartphone nachgebessert.

Die Unterhaltung zeigt eine enge Zusammenarbeit zwischen dem Projekteigentümer und einem KI-Programmierassistenten: Der Eigentümer formuliert Produktideen, prüft die App praktisch, liefert Screenshots und trifft Richtungsentscheidungen. Größere Funktionen werden zuerst gemeinsam geplant und nach Freigabe umgesetzt. Die Entwicklung erfolgt schrittweise mit Builds und Git-Commits. Über den persönlichen Ausbildungsstand oder darüber, welche Codeanteile eigenständig geschrieben wurden, macht dieses Dokument keine Annahmen.

## Arbeitsweise und Produktpräferenzen

- Zuerst planen, wenn eine Funktion ausdrücklich als Planung angefragt wird; Entscheidungen und Datenbankfolgen verständlich machen.
- Bestehende Arbeitsabläufe und Nutzerdaten erhalten; nicht unnötig weitere Eingaben verlangen.
- UI-Probleme konkret auf verschiedenen Bildschirmbreiten beheben. Mobile Lesbarkeit ist wichtig; früher wurde für Mobile eine Mindestschriftgröße von etwa 14 px gewünscht, soweit das Layout es erlaubt.
- Klarer, wartbarer Code und englische JSDoc-Kommentare für TypeScript. Kleine Funktionen sind bevorzugt; als Richtwert wurden etwa 14 bis 15 Zeilen genannt, mit begründeten Ausnahmen.
- Datenbankmigrationen, Produktionsbuilds und Schritte im Supabase-Dashboard deutlich benennen. Den Nutzer nicht im Glauben lassen, eine lokale Änderung oder Migration sei bereits veröffentlicht.
- Bestehende Projekt- und Habitfarben sowie personenbezogene Daten bei Designänderungen bewusst behandeln.

## Bekannte Grenzen und Diskussionspunkte

- Die App ist für Speicherung auf eine Netzwerkverbindung angewiesen. Offline-Synchronisation und Konfliktauflösung sind derzeit kein MVP-Bestandteil.
- Die letzte Build-Ausgabe war erfolgreich, meldete aber Warnungen wegen überschrittener Größenbudgets. Die jüngste responsive Anpassung wartet noch auf eine visuelle Prüfung am Gerät.
- Authentifizierungs- und E-Mail-Flows, RLS und Designprofile sollten bei Änderungen mit echten Testkonten und den tatsächlichen Supabase-Einstellungen geprüft werden. Der Passwort-Änderungsablauf in der UI verlangt einen E-Mail-Link; eine ausnahmslose serverseitige Mailpflicht für direkte API-Aufrufe ist damit nicht automatisch garantiert.
- Lange Zeiträume und große Datenbestände können zusätzliche Fragen zu Datenmenge, Diagrammlesbarkeit, Performance und Zeitzonen aufwerfen. Historische Zieldefinitionen und lokale Kalendertage müssen dabei erhalten bleiben.
- Google-Login ist eine konkrete Zukunftsidee. Vor einer Umsetzung sollten Kontoverknüpfung, bestehende E-Mail-Konten, Redirects und Datenschutz bedacht werden.
- Weitere sinnvolle Gesprächsthemen sind Tagesabläufe, Datenexport und Backups, Barrierefreiheit, Kontrast frei gewählter Farben, Benachrichtigungen zu Deadlines sowie die Frage, welche Auswertungen tatsächlich einen praktischen Mehrwert bieten. Dies sind Ideen, keine beschlossenen Features.

## Hinweise für weitere Modelle

Nutze dieses Dokument als Ausgangspunkt und prüfe vor konkreten Implementierungsvorschlägen den aktuellen Code. Frage bei offenen Produktentscheidungen nach, unterscheide bestätigte Anforderungen von eigenen Vorschlägen und zeige Auswirkungen auf Nutzer, bestehende Daten, Sicherheit und Supabase auf. Halte Vorschläge alltagstauglich und priorisiere ein übersichtliches MVP.

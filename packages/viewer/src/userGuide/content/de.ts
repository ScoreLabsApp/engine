import type { UserGuide } from '../types';

// German: follow documents/i18n/GERMAN_STYLE_GUIDE.md (register, music terms, typography, sources).
// This guide quotes the editor's German labels: keep it in sync with packages/viewer/src/i18n/translations.ts.

export const de: UserGuide = {
  language: 'de',
  slug: 'benutzerhandbuch',
  title: 'Benutzerhandbuch für den ScoreLabs-Noteneditor',
  description:
    'Alles, was der Noteneditor von ScoreLabs kann – Noten per Tastatur, Maus oder MIDI eingeben, auswählen, bearbeiten, Akkorde, Liedtext, Layout und Wiedergabe – mit Schritt-für-Schritt-Beispielen und allen Tastenkürzeln.',
  intro: `<p>Dieses Handbuch beschreibt alles, was Sie im Noteneditor von ScoreLabs tun können: Musik mit der Computertastatur, der Maus oder einem MIDI-Keyboard schreiben, Geschriebenes auswählen und ändern, Liedtext und Akkordsymbole hinzufügen, das Layout gestalten und alles anhören. Jedes Kapitel beginnt mit den Grundlagen und endet mit Beispielen aus der Praxis.</p>
<p class="ug-tip">Am schnellsten finden Sie einen Befehl über das Suchfeld oben in der Seitenleiste (<kbd>⌘</kbd><kbd>F</kbd>). Drücken Sie im Editor <kbd>?</kbd>, um alle Tastenkürzel zu sehen.</p>`,
  labels: {
    contents: 'Inhalt',
    search: 'Im Handbuch suchen',
    noResults: 'Nichts im Handbuch passt dazu.',
    close: 'Schließen',
    openFullPage: 'Als Seite öffnen',
    backToTop: 'Nach oben',
  },
  chapters: [
    {
      id: 'getting-started',
      title: 'Erste Schritte',
      sections: [
        {
          id: 'the-editor',
          title: 'Der Editor auf einen Blick',
          html: `<p>Ist eine Partitur zum Bearbeiten geöffnet, besteht der Bildschirm aus drei Teilen:</p>
<ul>
<li><strong>Die Seitenleiste</strong> links, mit einem Reiter pro Werkzeugart: <em>Partitur</em>, <em>Bearbeiten</em>, <em>Takte</em>, <em>Note</em>, <em>Ausdruck</em>, <em>Verzierungen</em>, <em>Linien</em>, <em>Notensatz</em> und <em>Text</em> (dazu <em>Gitarre</em>, wenn die Partitur ein Tabulatursystem hat). Ganz unten schalten die Schaltflächen unter <em>Eingabe</em> die MIDI-Eingabe, die Bildschirmtastatur, die Seitenwendepedale, Summen zu Noten und die KI-Funktionen ein.</li>
<li><strong>Die Partitur</strong> selbst. Was Sie auswählen, wird grün hervorgehoben, und eine blinkende grüne Linie – der Cursor – zeigt, wo die nächste Note hinkommt.</li>
<li><strong>Die Bearbeitungsleiste</strong>, eine kleine schwebende Leiste neben der Auswahl mit den passenden Aktionen: Dauer halbieren oder verdoppeln, Punkt hinzufügen, Note in Pause umwandeln, Haltebogen, Bindebogen, löschen und mehr. Sie können sie beiseiteziehen oder ganz ausblenden (siehe <a href="#panels">Bedienfelder</a>).</li>
</ul>
<p>Eine neue Partitur öffnet sich mit der ersten Pause bereits ausgewählt, sodass Sie sofort Noten eingeben können.</p>`,
        },
        {
          id: 'basic-and-all-notation',
          title: 'Grundlegende und vollständige Notation',
          html: `<p>Die Seitenleiste beginnt im Modus <em>Basis</em>, der die Notation zeigt, die die meisten Partituren brauchen. Schalten Sie unten in der Seitenleiste <em>Gesamte Notation anzeigen</em> ein, um den Rest zu sehen: sehr kurze Notenwerte (64tel und kürzer), Doppelkreuze und Doppel-b, Verzierungen, Strichbezeichnungen und seltenere Artikulationen. Einige Tastenkürzel in diesem Handbuch funktionieren nur bei vollständiger Notation; sie sind mit <em>(vollständige Notation)</em> gekennzeichnet.</p>`,
        },
        {
          id: 'finding-commands',
          title: 'Jeden Befehl finden',
          html: `<ul>
<li><strong>Suche:</strong> Drücken Sie <kbd>⌘</kbd><kbd>F</kbd> (oder klicken Sie auf das Suchfeld oben in der Seitenleiste) und tippen Sie, was Sie möchten – „Staccato“, „Zu Takt springen“, „Transponieren“. Klicken Sie auf ein Ergebnis, um es zu verwenden.</li>
<li><strong>Kürzelliste:</strong> Drücken Sie <kbd>?</kbd>, um alle Tastenkürzel nach Art gruppiert zu sehen. Dort können Sie sie auch ändern (siehe <a href="#custom-shortcuts">Tastenkürzel anpassen</a>).</li>
<li><strong>Tooltips:</strong> Fahren Sie mit der Maus über eine Schaltfläche, um ihren Namen und ihr Kürzel zu sehen.</li>
</ul>`,
        },
        {
          id: 'keys-in-this-guide',
          title: 'Wie Tasten in diesem Handbuch geschrieben werden',
          html: `<p>Kürzel werden mit den Mac-Symbolen geschrieben: <kbd>⌘</kbd> Befehl, <kbd>⌥</kbd> Wahl, <kbd>⇧</kbd> Umschalt. Unter Windows und Linux verwenden Sie <kbd>Strg</kbd> statt <kbd>⌘</kbd> und <kbd>Alt</kbd> statt <kbd>⌥</kbd>. Gleichzeitig gedrückte Tasten stehen nebeneinander: <kbd>⇧</kbd><kbd>⌘</kbd><kbd>A</kbd> heißt Umschalt und Befehl halten und A drücken.</p>`,
        },
      ],
    },
    {
      id: 'entering-notes',
      title: 'Noten eingeben',
      sections: [
        {
          id: 'keyboard-entry',
          title: 'Noten mit der Tastatur eingeben',
          html: `<p>Tippen ist der schnellste Weg, Musik einzugeben. Die ausgewählte Pause ist der Ort für Ihre Note:</p>
<ol>
<li>Wählen Sie eine Pause aus – per Klick oder mit den Pfeiltasten.</li>
<li>Wählen Sie mit den Zifferntasten eine Dauer: <kbd>1</kbd> Ganze, <kbd>2</kbd> Halbe, <kbd>3</kbd> Viertel, <kbd>4</kbd> Achtel, <kbd>5</kbd> Sechzehntel, <kbd>6</kbd> Zweiunddreißigstel. <kbd>.</kbd> fügt einen Punkt hinzu.</li>
<li>Tippen Sie die Notennamen <kbd>A</kbd> bis <kbd>G</kbd>. Die Buchstaben folgen der englischen Benennung: <kbd>B</kbd> ist H. Jede Note wird mit der gewählten Dauer eingefügt und der Cursor rückt zur nächsten Zählzeit vor, sodass Sie weitertippen können.</li>
</ol>
<p>Die Dauer bleibt gewählt, bis Sie sie ändern – wie ein Stift, mit dem Sie weiterschreiben. Jeder Buchstabe landet in der Oktave, die der vorigen Note am nächsten liegt; eine aufwärts getippte Tonleiter steigt also weiter. Die Buchstaben folgen der Tonart: In G-Dur ergibt <kbd>F</kbd> ein Fis.</p>
<p>Drücken Sie <kbd>0</kbd>, um statt einer Note eine Pause einzugeben. Wenn Sie über den letzten Takt hinaus tippen, wird automatisch ein neuer Takt angefügt.</p>
<div class="ug-usecase"><p class="ug-usecase-title">Beispiel: den Anfang von „Morgen kommt der Weihnachtsmann“ eingeben</p>
<ol>
<li>Klicken Sie auf die erste Pause der Partitur und drücken Sie <kbd>3</kbd> für Viertel.</li>
<li>Tippen Sie <kbd>C</kbd> <kbd>C</kbd> <kbd>G</kbd> <kbd>G</kbd> <kbd>A</kbd> <kbd>A</kbd>.</li>
<li>Drücken Sie <kbd>2</kbd> für eine Halbe und tippen Sie <kbd>G</kbd>.</li>
<li>Drücken Sie wieder <kbd>3</kbd> und fahren Sie mit <kbd>F</kbd> <kbd>F</kbd> <kbd>E</kbd> <kbd>E</kbd> <kbd>D</kbd> <kbd>D</kbd> fort, dann <kbd>2</kbd> <kbd>C</kbd>.</li>
</ol></div>`,
        },
        {
          id: 'fixing-notes',
          title: 'Die gerade getippte Note korrigieren',
          html: `<p>Nach dem Tippen einer Note rückt der Cursor weiter – die folgenden Tasten ändern aber weiterhin die gerade getippte Note, Sie müssen also nie zurückgehen:</p>
<table class="ug-keys">
<tr><td><kbd>↑</kbd> <kbd>↓</kbd></td><td>Eine Tonleiterstufe höher oder tiefer</td></tr>
<tr><td><kbd>⇧</kbd><kbd>↑</kbd> <kbd>⇧</kbd><kbd>↓</kbd></td><td>Einen Halbton höher oder tiefer</td></tr>
<tr><td><kbd>⌘</kbd><kbd>↑</kbd> <kbd>⌘</kbd><kbd>↓</kbd></td><td>Eine Oktave höher oder tiefer</td></tr>
<tr><td><kbd>+</kbd> <kbd>-</kbd> <kbd>=</kbd></td><td>Kreuz, b, Auflösungszeichen</td></tr>
<tr><td><kbd>J</kbd></td><td>Enharmonisch umdeuten (Cis ↔ Des)</td></tr>
<tr><td><kbd>⌥</kbd> + Buchstabe</td><td>Artikulation hinzufügen (siehe <a href="#articulations">Artikulationen</a>)</td></tr>
</table>
<p>Sobald Sie woanders klicken oder den Cursor bewegen, wirken diese Tasten wieder auf die jeweilige Auswahl.</p>`,
        },
        {
          id: 'chords',
          title: 'Akkorde und Intervalle',
          html: `<ul>
<li><strong>Eine Note zum Akkord hinzufügen:</strong> Halten Sie <kbd>⇧</kbd> und tippen Sie einen Buchstaben. Die Note wird über dem höchsten Ton des gerade eingegebenen Akkords gestapelt.</li>
<li><strong>Ein Intervall hinzufügen:</strong> Drücken Sie <kbd>⌥</kbd> und eine Zahl von <kbd>2</kbd> bis <kbd>9</kbd>, um dieses Intervall über dem höchsten Ton hinzuzufügen – <kbd>⌥</kbd><kbd>3</kbd> eine Terz, <kbd>⌥</kbd><kbd>5</kbd> eine Quinte  – , passend zur Tonart geschrieben.</li>
<li><strong>Mit der Maus:</strong> Klicken Sie knapp über oder unter die gerade eingegebene Note, um diese Tonhöhe hinzuzufügen.</li>
</ul>
<div class="ug-usecase"><p class="ug-usecase-title">Beispiel: die Folge C-Dur – F-Dur – G-Dur in Halben</p>
<ol>
<li>Wählen Sie die erste Pause und drücken Sie <kbd>2</kbd>.</li>
<li>Tippen Sie <kbd>C</kbd>, dann <kbd>⌥</kbd><kbd>3</kbd> und nochmals <kbd>⌥</kbd><kbd>3</kbd>: C, E und G.</li>
<li>Tippen Sie <kbd>F</kbd>, dann <kbd>⇧</kbd><kbd>A</kbd> <kbd>⇧</kbd><kbd>C</kbd>: F, A und C.</li>
<li>Tippen Sie <kbd>G</kbd>, dann <kbd>⌥</kbd><kbd>3</kbd> <kbd>⌥</kbd><kbd>3</kbd>.</li>
</ol></div>`,
        },
        {
          id: 'mouse-entry',
          title: 'Noten mit der Maus eingeben',
          html: `<ol>
<li>Klicken Sie auf eine Pause, um den Cursor dorthin zu setzen.</li>
<li>Bewegen Sie die Maus über das Notensystem: Eine grüne Vorschaunote zeigt Tonhöhe und Dauer.</li>
<li>Klicken Sie, um die Note zu setzen. Der Cursor rückt vor, und der nächste Klick setzt die nächste Note.</li>
</ol>
<p>Der erste Klick auf eine nicht ausgewählte Pause wählt sie nur aus – so können Sie Pausen auswählen, ohne sie zu ändern. Geben Sie Noten nacheinander ein, genügt ein Klick pro Note.</p>
<p>Um die Tonhöhe einer Note später zu ändern, ziehen Sie sie nach oben oder unten.</p>`,
        },
        {
          id: 'long-notes',
          title: 'Noten über den Taktstrich und Haltebögen',
          html: `<p>Ist eine Note länger als der Rest des Taktes, wird sie am Taktstrich geteilt und automatisch übergebunden – eine Halbe auf der letzten Zählzeit eines 4/4-Taktes wird zu einer Viertel mit Haltebogen zu einer weiteren Viertel. Um zwei Noten gleicher Höhe selbst zu verbinden, wählen Sie die erste und drücken Sie <kbd>,</kbd> (Komma).</p>`,
        },
        {
          id: 'insert-mode',
          title: 'Überschreiben und einfügen',
          html: `<p>Normalerweise ersetzt eine neue Note, was unter dem Cursor steht. Im <em>Einfügemodus</em> schiebt sie stattdessen die folgende Musik weiter. Ist der Einfügemodus aktiv, erscheint über dem Cursor ein orangefarbenes <strong>INS</strong>.</p>`,
        },
        {
          id: 'midi-entry',
          title: 'Ein MIDI-Keyboard verwenden',
          html: `<p>Schließen Sie ein MIDI-Keyboard an und klicken Sie unten in der Seitenleiste auf <em>MIDI-Eingabe</em> (eine Premium-Funktion). Spielen Sie dann eine Note oder einen Akkord nach dem anderen: Jeder wird mit der gewählten Dauer eingefügt und der Cursor rückt vor, genau wie beim Tippen. Gleichzeitig gedrückte Tasten ergeben einen Akkord. Ändern Sie die Dauer zwischen den Noten mit den Zifferntasten und korrigieren Sie eine Note gleich nach dem Spielen mit den Pfeiltasten.</p>`,
        },
        {
          id: 'other-input',
          title: 'Weitere Eingabemöglichkeiten',
          html: `<ul>
<li><strong>Bildschirmtastatur:</strong> <em>Tastatur einblenden</em> unten in der Seitenleiste öffnet ein Klavier. Ein Klick auf eine Taste setzt die Tonhöhe der ausgewählten Noten.</li>
<li><strong>Vom Summen zur Partitur:</strong> Wählen Sie die Startnote, klicken Sie auf <em>Vom Summen zur Partitur</em> und singen oder summen Sie; Ihre Melodie wird in die Partitur geschrieben.</li>
<li><strong>MIDI transkribieren:</strong> Spielen Sie in Echtzeit auf einem MIDI-Keyboard, und ScoreLabs schreibt es auf – vom Anfang oder ab einem gewählten Takt.</li>
<li><strong>KI-Harmonisierer:</strong> Wählen Sie die Takte einer Melodie aus, und die KI schreibt Alt, Tenor und Bass darunter (unter <em>KI-Funktionen</em>).</li>
<li><strong>Importieren:</strong> <kbd>⌘</kbd><kbd>O</kbd> öffnet eine MusicXML-Datei.</li>
</ul>`,
        },
      ],
    },
    {
      id: 'rhythm',
      title: 'Rhythmus, N-tolen und Stimmen',
      sections: [
        {
          id: 'durations',
          title: 'Dauern ändern',
          html: `<p>Wählen Sie Noten aus und drücken Sie eine Zifferntaste für eine neue Dauer, oder <kbd>[</kbd> zum Halbieren und <kbd>]</kbd> zum Verdoppeln. <kbd>.</kbd> schaltet den Punkt um. Die Bearbeitungsleiste hat dieselben Schaltflächen. Wird eine Note länger, nimmt sie sich die Zeit vom Folgenden; passt sie nicht mehr in den Takt, erscheint ein Hinweis.</p>
<p><em>Rhythmus nach Zählzeiten gruppieren</em> (im Reiter <em>Takte</em>) schreibt den Rhythmus der ausgewählten Takte so um, dass die Zählzeiten sichtbar werden, und teilt und bindet Noten, wo nötig.</p>`,
        },
        {
          id: 'tuplets',
          title: 'N-tolen',
          html: `<p>Wählen Sie eine Note oder Pause und drücken Sie <kbd>⌥</kbd><kbd>⌘</kbd> mit einer Zahl: <kbd>⌥</kbd><kbd>⌘</kbd><kbd>3</kbd> ergibt eine Triole, <kbd>⌥</kbd><kbd>⌘</kbd><kbd>5</kbd> eine Quintole und so weiter bis 9. Die N-tole füllt die Dauer der ausgewählten Note, und die Eingabe geht mit dem Notenwert der N-tole weiter, sodass Sie ihre Noten sofort tippen können. Der Reiter <em>Note</em> hat Schaltflächen für Triole, Quintole und Septole sowie ein eigenes Verhältnis für jede andere N-tole.</p>
<div class="ug-usecase"><p class="ug-usecase-title">Beispiel: ein Takt Vierteltriolen im 4/4-Takt</p>
<ol>
<li>Wählen Sie die erste Pause und drücken Sie <kbd>2</kbd> für eine Halbe, damit die Triole zwei Zählzeiten umfasst.</li>
<li>Drücken Sie <kbd>⌥</kbd><kbd>⌘</kbd><kbd>3</kbd> und tippen Sie drei Noten.</li>
<li>Wiederholen Sie das für die zweite Takthälfte.</li>
</ol></div>`,
        },
        {
          id: 'grace-cue',
          title: 'Vorschlags- und Stichnoten',
          html: `<p>Im Reiter <em>Note</em> machen die Werkzeuge <em>Vorschlagsnote</em> und <em>Stichnote</em> die nächsten eingegebenen Noten zu Vorschlagsnoten (mit oder ohne Strich) oder zu Stichnoten.</p>`,
        },
        {
          id: 'voices',
          title: 'Zwei Stimmen in einem Notensystem',
          html: `<p>Jedes Notensystem kann zwei unabhängige Stimmen enthalten – zum Beispiel Sopran und Alt in einem System. Wählen Sie vor der Eingabe <em>Stimme 1</em> oder <em>Stimme 2</em> im Reiter <em>Note</em>. <kbd>⌥</kbd><kbd>↑</kbd> und <kbd>⌥</kbd><kbd>↓</kbd> bewegen die Auswahl zwischen den Stimmen eines Taktes und dann zwischen den Systemen, sodass Sie jede Linie ohne Maus erreichen.</p>`,
        },
        {
          id: 'ties-slurs',
          title: 'Halte- und Bindebögen',
          html: `<p>Wählen Sie eine Note und drücken Sie <kbd>,</kbd> für einen Haltebogen zur nächsten Note gleicher Höhe oder <kbd>S</kbd> für einen Bindebogen. Für einen Bindebogen über mehrere Noten wählen Sie zuerst alle aus. Ein Bindebogen lässt sich danach an seinen Enden ziehen.</p>`,
        },
      ],
    },
    {
      id: 'selecting',
      title: 'Auswählen und navigieren',
      sections: [
        {
          id: 'selecting-mouse',
          title: 'Mit der Maus auswählen',
          html: `<table class="ug-keys">
<tr><td>Klick</td><td>Eine Note, Pause oder Markierung auswählen</td></tr>
<tr><td>Klick auf eine leere Stelle eines Systems</td><td>Den ganzen Takt auswählen</td></tr>
<tr><td><kbd>⇧</kbd> + Klick</td><td>Alles von der aktuellen Auswahl bis dorthin auswählen</td></tr>
<tr><td><kbd>⌘</kbd> + Klick</td><td>Eine Note zur Auswahl hinzufügen oder daraus entfernen</td></tr>
<tr><td>Auf der Seite ziehen</td><td>Alles innerhalb des Rahmens auswählen</td></tr>
</table>`,
        },
        {
          id: 'selecting-keyboard',
          title: 'Mit der Tastatur auswählen',
          html: `<table class="ug-keys">
<tr><td><kbd>←</kbd> <kbd>→</kbd></td><td>Vorige oder nächste Note</td></tr>
<tr><td><kbd>⇧</kbd><kbd>←</kbd> <kbd>⇧</kbd><kbd>→</kbd></td><td>Auswahl um eine Note vergrößern oder verkleinern</td></tr>
<tr><td><kbd>⇧</kbd><kbd>⌘</kbd><kbd>←</kbd> <kbd>⇧</kbd><kbd>⌘</kbd><kbd>→</kbd></td><td>Auswahl bis zum Taktrand erweitern, dann Takt für Takt</td></tr>
<tr><td><kbd>⌘</kbd><kbd>A</kbd></td><td>Alles auswählen</td></tr>
<tr><td><kbd>⇧</kbd><kbd>⌘</kbd><kbd>A</kbd></td><td>Ähnliche auswählen (siehe unten)</td></tr>
<tr><td><kbd>Esc</kbd></td><td>Auswahl aufheben</td></tr>
</table>`,
        },
        {
          id: 'navigation',
          title: 'In der Partitur springen',
          html: `<table class="ug-keys">
<tr><td><kbd>⌘</kbd><kbd>←</kbd> <kbd>⌘</kbd><kbd>→</kbd></td><td>Anfang des vorigen oder nächsten Taktes</td></tr>
<tr><td><kbd>⌘</kbd><kbd>Pos1</kbd> <kbd>⌘</kbd><kbd>Ende</kbd></td><td>Anfang oder Ende der Partitur</td></tr>
<tr><td><kbd>⌥</kbd><kbd>⌘</kbd><kbd>G</kbd></td><td>Zu Takt springen: Taktnummer eingeben und Eingabe drücken</td></tr>
<tr><td><kbd>⌥</kbd><kbd>↑</kbd> <kbd>⌥</kbd><kbd>↓</kbd></td><td>Die Stimme oder das System darüber oder darunter</td></tr>
</table>
<p>Das funktioniert auch ohne Auswahl, und die Partitur scrollt mit. <em>Zu Takt springen</em> verwendet die in der Partitur gedruckten Taktnummern, ein Auftakt zählt also so, wie Sie ihn sehen.</p>`,
        },
        {
          id: 'select-similar',
          title: 'Ähnliche auswählen und Auswahlfilter',
          html: `<p><kbd>⇧</kbd><kbd>⌘</kbd><kbd>A</kbd> wählt alle Noten des Systems aus, wenn eine Note ausgewählt ist, oder alle Pausen, wenn eine Pause ausgewählt ist. Drücken Sie es erneut, um auf die ganze Partitur zu erweitern.</p>
<p>Die Filter unter <em>Bearbeiten → Auswahl filtern</em> verkleinern die Auswahl: <em>Nur Stimme 1 behalten</em> (<kbd>⇧</kbd><kbd>⌥</kbd><kbd>⌘</kbd><kbd>1</kbd>), <em>Nur Stimme 2 behalten</em> (<kbd>⇧</kbd><kbd>⌥</kbd><kbd>⌘</kbd><kbd>2</kbd>) und <em>Nur Noten</em>.</p>
<div class="ug-usecase"><p class="ug-usecase-title">Beispiel: jede Note einer Melodie mit Staccato versehen, aber nicht die Pausen</p>
<ol>
<li>Klicken Sie auf den ersten Takt der Melodie und mit <kbd>⇧</kbd> auf den letzten.</li>
<li>Wählen Sie <em>Bearbeiten → Auswahl filtern → Nur Noten</em>.</li>
<li>Drücken Sie <kbd>⌥</kbd><kbd>S</kbd>.</li>
</ol></div>`,
        },
      ],
    },
    {
      id: 'editing',
      title: 'Musik bearbeiten',
      sections: [
        {
          id: 'copy-paste',
          title: 'Kopieren, ausschneiden, einfügen und wiederholen',
          html: `<p>Wählen Sie Noten oder ganze Takte aus und verwenden Sie <kbd>⌘</kbd><kbd>C</kbd>, <kbd>⌘</kbd><kbd>X</kbd> und <kbd>⌘</kbd><kbd>V</kbd>. Einfügen überschreibt die Musik ab der ausgewählten Note. Als Takte kopierte Takte behalten Schlüssel-, Tonart- und Taktartwechsel, wo sie wichtig sind.</p>
<p><kbd>R</kbd> wiederholt die Auswahl direkt hinter sich selbst – der schnellste Weg, ein wiederkehrendes Muster zu schreiben.</p>`,
        },
        {
          id: 'deleting',
          title: 'Löschen',
          html: `<ul>
<li><kbd>Entf</kbd> oder <kbd>⌫</kbd> macht aus den ausgewählten Noten Pausen und erhält den Rhythmus des Taktes.</li>
<li>Sind ganze Takte ausgewählt, entfernt <kbd>Entf</kbd> die Takte aus der Partitur.</li>
<li><kbd>⌘</kbd><kbd>⌫</kbd> <em>löscht und schließt die Lücke</em>: Die ausgewählten Noten verschwinden, der Rest des Taktes rückt nach, und Pausen füllen das Taktende.</li>
</ul>`,
        },
        {
          id: 'paste-variants',
          title: 'Mit halber oder doppelter Dauer einfügen und mit der Zwischenablage tauschen',
          html: `<p>Die Einfügevarianten finden Sie unter <em>Bearbeiten → Einfügevarianten</em>:</p>
<ul>
<li><strong>Mit halber Dauer einfügen</strong> (<kbd>⌥</kbd><kbd>⌘</kbd><kbd>V</kbd>) fügt die Zwischenablage mit jeder Note und Pause in halber Länge ein: Aus Achteln werden Sechzehntel.</li>
<li><strong>Mit doppelter Dauer einfügen</strong> (<kbd>⇧</kbd><kbd>⌥</kbd><kbd>⌘</kbd><kbd>V</kbd>) fügt sie in doppelter Länge ein: Aus Achteln werden Viertel. Noten über einen Taktstrich werden übergebunden.</li>
<li><strong>Mit Zwischenablage tauschen</strong> (<kbd>⇧</kbd><kbd>⌘</kbd><kbd>X</kbd>) fügt über der Auswahl ein und legt das Ersetzte in die Zwischenablage.</li>
</ul>
<div class="ug-usecase"><p class="ug-usecase-title">Beispiel: ein Thema in Augmentation wiederbringen</p>
<ol>
<li>Wählen Sie die Takte des Themas und drücken Sie <kbd>⌘</kbd><kbd>C</kbd>.</li>
<li>Wählen Sie die erste Note des Taktes, in dem es wiederkehren soll.</li>
<li>Drücken Sie <kbd>⇧</kbd><kbd>⌥</kbd><kbd>⌘</kbd><kbd>V</kbd>: Das Thema kehrt doppelt so langsam wieder.</li>
</ol></div>
<div class="ug-usecase"><p class="ug-usecase-title">Beispiel: zwei gleich lange Phrasen vertauschen</p>
<ol>
<li>Wählen Sie Phrase A und schneiden Sie sie mit <kbd>⌘</kbd><kbd>X</kbd> aus.</li>
<li>Wählen Sie den Anfang von Phrase B und drücken Sie <kbd>⇧</kbd><kbd>⌘</kbd><kbd>X</kbd>. A steht jetzt, wo B war, und B liegt in der Zwischenablage.</li>
<li>Wählen Sie die Stelle, an der A begann, und fügen Sie mit <kbd>⌘</kbd><kbd>V</kbd> ein.</li>
</ol></div>`,
        },
        {
          id: 'transposing',
          title: 'Transponieren',
          html: `<ul>
<li>Bei ausgewählten Noten verschieben <kbd>↑</kbd> und <kbd>↓</kbd> sie um eine Tonleiterstufe, <kbd>⇧</kbd><kbd>↑</kbd> <kbd>⇧</kbd><kbd>↓</kbd> um einen Halbton und <kbd>⌘</kbd><kbd>↑</kbd> <kbd>⌘</kbd><kbd>↓</kbd> um eine Oktave.</li>
<li><em>Transponieren</em> (im Reiter <em>Partitur</em> oder in der Bearbeitungsleiste) verschiebt Musik um beliebig viele Halbtöne. Ist Musik ausgewählt, bietet es <em>Auswahl</em> oder <em>Ganze Partitur</em> an; beim Transponieren einer Auswahl bleibt die Vorzeichnung, und die Akkordsymbole wandern mit den Noten. Die ganze Partitur zu transponieren ändert auch die Tonart.</li>
<li><em>Klingend</em> im Reiter <em>Partitur</em> schaltet transponierende Instrumente zwischen notierter und klingender Tonhöhe um.</li>
</ul>`,
        },
        {
          id: 'undo',
          title: 'Rückgängig und wiederherstellen',
          html: `<p><kbd>⌘</kbd><kbd>Z</kbd> macht rückgängig, <kbd>⇧</kbd><kbd>⌘</kbd><kbd>Z</kbd> (oder <kbd>⌘</kbd><kbd>Y</kbd>) stellt wieder her. Nach dem Rückgängigmachen springt der Cursor an die geänderte Stelle, sodass Sie dort weitertippen können.</p>`,
        },
        {
          id: 'cross-staff',
          title: 'Noten zwischen den Notensystemen',
          html: `<p>In einem Klaviersystem verschieben <kbd>⇧</kbd><kbd>⌘</kbd><kbd>↑</kbd> und <kbd>⇧</kbd><kbd>⌘</kbd><kbd>↓</kbd> die ausgewählten Noten ins System darüber oder darunter, ohne die Stimme zu wechseln – praktisch für Passagen, die zwischen den Händen wechseln. <kbd>⇧</kbd><kbd>⌘</kbd><kbd>⌫</kbd> stellt sie zurück.</p>`,
        },
      ],
    },
    {
      id: 'structure',
      title: 'Takte, Vorzeichnungen und Form',
      sections: [
        {
          id: 'bars',
          title: 'Takte hinzufügen und entfernen',
          html: `<p>Der Reiter <em>Takte</em> fügt einen Takt vor oder nach der Auswahl ein oder entfernt die ausgewählten Takte. Beim Schreiben brauchen Sie das selten: Tippen über den letzten Takt hinaus fügt automatisch neue Takte an.</p>`,
        },
        {
          id: 'signatures',
          title: 'Taktarten, Tonarten, Schlüssel und Tempo',
          html: `<ul>
<li><kbd>⌘</kbd><kbd>M</kbd> ändert die Taktart und <kbd>⌘</kbd><kbd>K</kbd> die Tonart ab dem ausgewählten Takt.</li>
<li>Schlüssel, Tempoangaben, Auftakte und Takte ohne Metrum finden Sie im Reiter <em>Takte</em>.</li>
<li>Klicken Sie auf die Tempoangabe oben in der Partitur oder auf den Titel, um sie zu bearbeiten.</li>
</ul>`,
        },
        {
          id: 'repeats',
          title: 'Wiederholungen, Volten und Taktstriche',
          html: `<p>Der Reiter <em>Takte</em> bietet Wiederholungszeichen für Anfang und Ende (mit Anzahl), erste, zweite und dritte Volta, <em>D.C.</em>, <em>D.S.</em>, Segno, Coda und <em>Fine</em> sowie doppelte, End-, gestrichelte und weitere Taktstriche. Die Wiedergabe folgt den Wiederholungen.</p>`,
        },
        {
          id: 'breaks',
          title: 'System- und Seitenumbrüche',
          html: `<p>Wählen Sie einen Takt und drücken Sie <kbd>Eingabe</kbd>, um danach ein neues System zu beginnen, oder <kbd>⌘</kbd><kbd>Eingabe</kbd> für eine neue Seite. Dieselben Tasten entfernen den Umbruch wieder.</p>`,
        },
        {
          id: 'movements',
          title: 'Sätze',
          html: `<p>Ein <em>Satzumbruch</em> (unter <em>Takte → Umbrüche</em>) beginnt am ausgewählten Takt einen neuen Satz mit eigener Nummer, eigenem Titel, Tempo, eigener Tonart und Taktart und auf Wunsch auf einer neuen Seite. In einer mehrsätzigen Partitur listet die <em>Satzübersicht</em> rechts die Sätze auf: Klicken Sie auf einen, um hinzuspringen, ziehen Sie sie zum Umordnen, oder blenden Sie einen Satz aus, an dem Sie gerade nicht arbeiten.</p>
<div class="ug-usecase"><p class="ug-usecase-title">Beispiel: eine dreisätzige Sonatine</p>
<ol>
<li>Schreiben Sie den ersten Satz.</li>
<li>Wählen Sie den Takt nach seinem letzten Takt und wählen Sie <em>Satzumbruch</em>. Geben Sie ihm die Nummer II und den Titel „Andante“.</li>
<li>Setzen Sie die neue Tonart und Taktart mit <kbd>⌘</kbd><kbd>K</kbd> und <kbd>⌘</kbd><kbd>M</kbd>; sie gelten nur für diesen Satz.</li>
<li>Wiederholen Sie das für den dritten Satz und wechseln Sie über die Satzübersicht zwischen den Sätzen.</li>
</ol></div>`,
        },
      ],
    },
    {
      id: 'markings',
      title: 'Artikulationen, Dynamik und Linien',
      sections: [
        {
          id: 'articulations',
          title: 'Artikulationen',
          html: `<p>Wählen Sie Noten aus und drücken Sie:</p>
<table class="ug-keys">
<tr><td><kbd>⌥</kbd><kbd>S</kbd></td><td>Staccato</td></tr>
<tr><td><kbd>⌥</kbd><kbd>A</kbd></td><td>Akzent</td></tr>
<tr><td><kbd>⌥</kbd><kbd>T</kbd></td><td>Tenuto</td></tr>
<tr><td><kbd>⌥</kbd><kbd>F</kbd></td><td>Fermate</td></tr>
<tr><td><kbd>⌥</kbd><kbd>M</kbd></td><td>Marcato <em>(vollständige Notation)</em></td></tr>
<tr><td><kbd>⌥</kbd><kbd>I</kbd></td><td>Staccatissimo <em>(vollständige Notation)</em></td></tr>
</table>
<p>Dasselbe Kürzel entfernt sie wieder. Die Reiter <em>Note</em> und <em>Ausdruck</em> enthalten den vollständigen Satz, einschließlich Zäsuren, Atemzeichen und Jazz-Artikulationen.</p>`,
        },
        {
          id: 'dynamics-hairpins',
          title: 'Dynamik und Gabeln',
          html: `<p>Der Reiter <em>Ausdruck</em> bietet Dynamik von <em>ppp</em> bis <em>fff</em>, <em>sfz</em> und <em>fp</em> sowie Crescendo- und Diminuendo-Gabeln (oder ihre ausgeschriebenen Formen <em>cresc.</em> und <em>dim.</em>). Wählen Sie die Noten, die eine Gabel umfassen soll, bevor Sie sie auswählen. Die Wiedergabe folgt der Dynamik.</p>`,
        },
        {
          id: 'ornaments-techniques',
          title: 'Verzierungen, Strichbezeichnungen und Spieltechniken',
          html: `<p>Bei vollständiger Notation fügt der Reiter <em>Verzierungen</em> Triller (<kbd>⌥</kbd><kbd>R</kbd>), Mordente (<kbd>⌥</kbd><kbd>O</kbd>), Doppelschläge (<kbd>⌥</kbd><kbd>U</kbd>) und Tremoli hinzu sowie Ab- und Aufstrich (<kbd>⌥</kbd><kbd>V</kbd>, <kbd>⇧</kbd><kbd>⌥</kbd><kbd>V</kbd>). Spieltechniken wie <em>pizz.</em>, <em>arco</em> und <em>con sord.</em> finden Sie im Reiter <em>Text</em>.</p>`,
        },
        {
          id: 'lines',
          title: 'Linien: Pedal, Oktavierung, Glissando und mehr',
          html: `<p>Der Reiter <em>Linien</em> fügt Haltepedal und andere Klavierpedale, 8va- und 8vb-Linien, Trillerlinien, Glissandi, Arpeggien und Tremoli zwischen Noten hinzu. Wählen Sie zuerst die Noten aus, die die Linie abdecken soll. Ziehen Sie die Enden einer ausgewählten Linie, um sie zu verlängern.</p>`,
        },
        {
          id: 'engraving',
          title: 'Notenköpfe, Hälse, Balken und Farben',
          html: `<p>Der Reiter <em>Notensatz</em> ändert das Aussehen der Noten, ohne ihren Klang zu ändern: Notenkopfformen, Halsrichtung, Balkensetzung (Balken verbinden oder trennen), Systemeinstellungen und Notenfarben – praktisch für den Unterricht. Warnvorzeichen und eingeklammerte Vorzeichen finden Sie im Reiter <em>Note</em>.</p>`,
        },
      ],
    },
    {
      id: 'text',
      title: 'Text, Liedtext und Akkordsymbole',
      sections: [
        {
          id: 'lyrics',
          title: 'Liedtext',
          html: `<p>Wählen Sie die erste Note und drücken Sie <kbd>⌘</kbd><kbd>L</kbd> (oder wählen Sie <em>Liedtext</em> im Reiter <em>Text</em>). Tippen Sie eine Silbe, dann:</p>
<table class="ug-keys">
<tr><td><kbd>Leertaste</kbd></td><td>Nächste Note</td></tr>
<tr><td><kbd>-</kbd></td><td>Bindestrich zur nächsten Silbe und nächste Note</td></tr>
<tr><td><kbd>Eingabe</kbd></td><td>Eine weitere Strophe unter derselben Note beginnen</td></tr>
<tr><td><kbd>Esc</kbd></td><td>Liedtexteingabe beenden</td></tr>
</table>`,
        },
        {
          id: 'chord-symbols',
          title: 'Akkordsymbole',
          html: `<p>Wählen Sie die Note für den ersten Akkord und drücken Sie <kbd>⇧</kbd><kbd>⌘</kbd><kbd>K</kbd> (oder wählen Sie <em>Akkordsymbol</em> im Reiter <em>Text</em>). Über dem System öffnet sich ein Feld. Tippen Sie den Akkord – <em>C</em>, <em>Am7</em>, <em>F/A</em>, <em>Bb7sus4</em>  – , dann:</p>
<table class="ug-keys">
<tr><td><kbd>Leertaste</kbd></td><td>Nächste Note oder Zählzeit (<kbd>⇧</kbd><kbd>Leertaste</kbd> geht zurück)</td></tr>
<tr><td><kbd>Tab</kbd></td><td>Anfang des nächsten Taktes (<kbd>⇧</kbd><kbd>Tab</kbd> geht zurück)</td></tr>
<tr><td><kbd>Eingabe</kbd></td><td>Fertig</td></tr>
<tr><td><kbd>Esc</kbd></td><td>Verlassen, ohne den gerade getippten Akkord zu speichern</td></tr>
</table>
<p>Wenn Sie eine Auswahl transponieren, wandern ihre Akkordsymbole mit. Klicken Sie auf ein vorhandenes Akkordsymbol, um es zu bearbeiten.</p>
<div class="ug-usecase"><p class="ug-usecase-title">Beispiel: ein Leadsheet</p>
<ol>
<li>Geben Sie die Melodie ein.</li>
<li>Wählen Sie ihre erste Note und drücken Sie <kbd>⇧</kbd><kbd>⌘</kbd><kbd>K</kbd>.</li>
<li>Tippen Sie <em>C</em>, <kbd>Tab</kbd>, <em>Am</em>, <kbd>Tab</kbd>, <em>F</em>, <kbd>Leertaste</kbd>, <em>G7</em>, <kbd>Eingabe</kbd> – ein Akkord pro Takt, zwei im dritten.</li>
</ol></div>`,
        },
        {
          id: 'other-text',
          title: 'Systemtext, Studierzeichen und Analyse',
          html: `<p>Der Reiter <em>Text</em> bietet außerdem Notenzeilentext (für ein Notensystem), Systemtext (für alle Notensysteme), Studierzeichen, Fingersatz und Analysezeichen: Stufenbezeichnungen, Generalbass und Handsatz.</p>`,
        },
        {
          id: 'chord-charts',
          title: 'Akkordraster',
          html: `<p>In einer Partitur vom Typ Akkordraster wählen Sie einen Takt und tippen einfach den Akkord; <kbd>Eingabe</kbd> springt zum nächsten Takt, sodass Sie das ganze Raster in einem Zug schreiben können.</p>`,
        },
      ],
    },
    {
      id: 'guitar',
      title: 'Gitarre und Tabulatur',
      sections: [
        {
          id: 'tablature',
          title: 'Tabulatur eingeben',
          html: `<p>In einem Tabulatursystem tippen die Zifferntasten Bundnummern:</p>
<table class="ug-keys">
<tr><td><kbd>0</kbd>–<kbd>9</kbd></td><td>Bundnummer auf der aktuellen Saite (für Bünde über 9 zwei Ziffern schnell hintereinander tippen)</td></tr>
<tr><td><kbd>⌘</kbd><kbd>↑</kbd> <kbd>⌘</kbd><kbd>↓</kbd></td><td>Die Note auf die Nachbarsaite verschieben, bei gleicher Tonhöhe</td></tr>
<tr><td><kbd>⇧</kbd> + Zahl</td><td>Dauer (wie die Zahlen allein in einem normalen System)</td></tr>
<tr><td><kbd>;</kbd></td><td>Pause</td></tr>
</table>
<p>Der Reiter <em>Gitarre</em> bietet Hammer-ons, Pull-offs, Bendings, Slides, Palm Mute und Flageoletts.</p>`,
        },
      ],
    },
    {
      id: 'percussion',
      title: 'Schlagzeug',
      sections: [
        {
          id: 'drum-entry',
          title: 'Schlagzeug eingeben',
          html: `<p>Auf einem Schlagzeugsystem stehen die Buchstabentasten für Trommeln statt für Tonhöhen, und jede Trommel wird auf ihrer Linie mit ihrem Notenkopf notiert:</p>
<table class="ug-keys">
<tr><td><kbd>A</kbd></td><td>Hi-Hat</td></tr>
<tr><td><kbd>B</kbd></td><td>Bassdrum</td></tr>
<tr><td><kbd>C</kbd></td><td>Crash</td></tr>
<tr><td><kbd>D</kbd></td><td>Snare</td></tr>
<tr><td><kbd>E</kbd></td><td>Ride</td></tr>
<tr><td><kbd>F</kbd></td><td>Standtom</td></tr>
<tr><td><kbd>G</kbd></td><td>Hohes Tom</td></tr>
<tr><td><kbd>⇧</kbd> + Buchstabe</td><td>Fügt diese Trommel zum gerade eingegebenen Schlag hinzu (Hi-Hat und Bassdrum zusammen)</td></tr>
<tr><td><kbd>↑</kbd> <kbd>↓</kbd></td><td>Wechselt zur nächsten Trommel im Set, nach oben oder unten: Snare zu Cross-Stick, Ride zu Ride-Glocke, Hi-Hat zu offener Hi-Hat</td></tr>
</table>
<p>Hier ist die Taste <kbd>B</kbd> die Taste B auf der Tastatur und nicht der Ton H.</p>
<p>Hände und Füße werden in zwei Stimmen notiert, wie Schlagzeugnoten gelesen werden: Becken, Snare und Toms mit Hälsen nach oben, Bassdrum und Hi-Hat-Pedal mit Hälsen nach unten. Du gibst einen Groove Schlag für Schlag ein, und jede Trommel landet in ihrer Stimme.</p>
<p>Solange der Cursor auf einem Schlagzeugsystem steht, erscheint unter <em>Note</em> ein Reiter <em>Schlagzeug</em> mit allen Trommeln beim Namen. Ein Klick gibt sie ein, <kbd>⇧</kbd>-Klick fügt sie zum Schlag hinzu. Ein Klick ins System gibt die Trommel dieser Linie ein.</p>
<p>Bei einem Instrument auf einer Linie (Kleine Trommel, Triangel, Becken…) gibt jeder Buchstabe das Instrument ein.</p>
<p>Der Holzblock hat zwei Blöcke auf zwei Linien: <kbd>C</kbd> gibt den hohen Block auf der oberen Linie ein, <kbd>A</kbd> den tiefen auf der unteren, und <kbd>↑</kbd> <kbd>↓</kbd> wechseln zwischen ihnen.</p>
<p>Unter den Trommeln sammelt der Reiter, was Schlagzeuger am häufigsten brauchen – dieselben Knöpfe wie in den anderen Reitern: <em>Schläge</em> (Akzent, Marcato, Staccato, abgedämpft bzw. Choke <kbd>+</kbd>, offen <kbd>o</kbd>, Geisternote in Klammern), <em>Wirbel</em> (ein bis drei Tremolostriche und der Presswirbel, ein Z am Hals), <em>Flams &amp; Drags</em> (Vorschläge), <em>Handsatz &amp; Stimmen</em> und <em>Wiederholungen &amp; Time</em> (Taktwiederholungen und Slashes). Die Kleine Trommel hat außerdem den Rimshot (durchgestrichener Kopf), die Triangel einen gedämpften Schlag (mit <kbd>+</kbd>) und das hängende Becken seine Glocke.</p>
<p>Pauken werden wie üblich ohne Vorzeichen notiert: Jedes Versetzungszeichen steht an seiner Note.</p>
<p>Fährst du mit der Maus über das System, siehst du die Trommel, die ein Klick eingeben würde, mit ihrem Namen. Tippen auf eine Note ersetzt sie durch die Trommel und behält den Rhythmus; im Einfügemodus schiebt die Trommel das Folgende in beiden Stimmen weiter.</p>
<p>Ein E-Drum-Set oder ein Pad-Controller funktioniert wie ein MIDI-Keyboard: Jedes Pad gibt seine Trommel ein, gleichzeitig angeschlagene Pads landen auf demselben Schlag.</p>
<p>Schalte <em>Schlagzeuglegende drucken</em> im Reiter <em>Schlagzeug</em> ein, um unter dem Titel eine Legende zu drucken: jede Trommel, die das Stück verwendet, auf ihrer Linie, mit ihrem Namen.</p>`,
        },
      ],
    },
    {
      id: 'view',
      title: 'Layout, Ansicht und Bedienfelder',
      sections: [
        {
          id: 'views',
          title: 'Ansichten und Zoom',
          html: `<p>Der Reiter <em>Partitur</em> wechselt zwischen <em>Seitenansicht</em> (klassische Noten), <em>Fortlaufende Ansicht</em> (durchgehendes Scrollen) und <em>Aufführung</em> (zwei Seiten nebeneinander, an den Bildschirm angepasst). Zoomen Sie mit <kbd>⌘</kbd><kbd>+</kbd> und <kbd>⌘</kbd><kbd>-</kbd>; <kbd>⌘</kbd><kbd>0</kbd> setzt ihn zurück.</p>`,
        },
        {
          id: 'layout',
          title: 'Instrumente, Layout und Partiturdaten',
          html: `<ul>
<li><em>Instrumente</em> fügt Instrumente hinzu, entfernt oder ordnet sie und fasst Systeme mit Klammern zusammen.</li>
<li><em>Partitur-Layout</em> legt Systemabstände und Stile fest; <em>Seite einrichten</em> Papierformat und Ränder.</li>
<li><em>Titelblatt</em> fügt eine Titelseite hinzu.</li>
<li><em>Partiturdaten</em> bearbeitet Titel, Komponist, Texter und weitere Angaben (oder klicken Sie auf den Titel in der Partitur).</li>
</ul>`,
        },
        {
          id: 'panels',
          title: 'Bedienfelder',
          html: `<p><em>Bearbeiten → Bedienfelder</em> hat zwei Schalter:</p>
<ul>
<li><strong>Bearbeitungsleiste</strong> blendet die schwebende Leiste neben der Auswahl ein oder aus. Alle ihre Aktionen gibt es auch über die Tastatur und in der Seitenleiste.</li>
<li><strong>Satzübersicht</strong> blendet die Liste der Sätze rechts in einer mehrsätzigen Partitur ein oder aus.</li>
</ul>
<p>Ihre Wahl wird in diesem Browser gespeichert.</p>`,
        },
      ],
    },
    {
      id: 'playback-export',
      title: 'Wiedergabe, Speichern und Export',
      sections: [
        {
          id: 'playback',
          title: 'Wiedergabe',
          html: `<p><kbd>Leertaste</kbd> startet und pausiert die Wiedergabe. Sie beginnt bei der Auswahl, folgt Wiederholungen und Dynamik, und die Partitur scrollt mit. Das Menü <em>Wiedergabeoptionen</em> neben der Wiedergabetaste bietet Metronom, Tempo, Swing, Hall und das <em>Mischpult</em> (Lautstärke, Stereoposition und Hall pro Instrument). Seitenwendepedale können beim Spielen umblättern.</p>`,
        },
        {
          id: 'saving-exporting',
          title: 'Speichern und exportieren',
          html: `<p><kbd>⌘</kbd><kbd>S</kbd> speichert die Partitur in Ihrer Bibliothek. <em>Partitur exportieren</em> im Reiter <em>Partitur</em> lädt MusicXML (zum Öffnen in anderen Notenprogrammen), MIDI, MP3 oder PDF herunter. Der PDF-Export (<kbd>⌘</kbd><kbd>P</kbd>) ist eine Premium-Funktion.</p>`,
        },
      ],
    },
    {
      id: 'shortcuts',
      title: 'Übersicht der Tastenkürzel',
      sections: [
        {
          id: 'shortcut-table',
          title: 'Alle Tastenkürzel',
          html: `<table class="ug-keys">
<tr><th colspan="2">Noten eingeben</th></tr>
<tr><td><kbd>A</kbd>–<kbd>G</kbd></td><td>Note eingeben (<kbd>B</kbd> = H)</td></tr>
<tr><td><kbd>⇧</kbd> + <kbd>A</kbd>–<kbd>G</kbd></td><td>Note zum Akkord hinzufügen</td></tr>
<tr><td><kbd>1</kbd>–<kbd>6</kbd></td><td>Ganze bis Zweiunddreißigstel</td></tr>
<tr><td><kbd>.</kbd></td><td>Punkt</td></tr>
<tr><td><kbd>0</kbd></td><td>Pause</td></tr>
<tr><td><kbd>+</kbd> <kbd>-</kbd> <kbd>=</kbd></td><td>Kreuz, b, Auflösungszeichen</td></tr>
<tr><td><kbd>J</kbd></td><td>Enharmonisch umdeuten</td></tr>
<tr><td><kbd>⌥</kbd><kbd>2</kbd>–<kbd>9</kbd></td><td>Intervall darüber hinzufügen</td></tr>
<tr><td><kbd>⌥</kbd><kbd>⌘</kbd><kbd>2</kbd>–<kbd>9</kbd></td><td>N-tole</td></tr>
<tr><td><kbd>[</kbd> <kbd>]</kbd></td><td>Dauer halbieren oder verdoppeln</td></tr>
<tr><td><kbd>,</kbd> / <kbd>S</kbd></td><td>Haltebogen / Bindebogen</td></tr>
<tr><th colspan="2">Tonhöhe</th></tr>
<tr><td><kbd>↑</kbd> <kbd>↓</kbd></td><td>Eine Stufe höher oder tiefer</td></tr>
<tr><td><kbd>⇧</kbd><kbd>↑</kbd> <kbd>⇧</kbd><kbd>↓</kbd></td><td>Einen Halbton höher oder tiefer</td></tr>
<tr><td><kbd>⌘</kbd><kbd>↑</kbd> <kbd>⌘</kbd><kbd>↓</kbd></td><td>Eine Oktave höher oder tiefer</td></tr>
<tr><td><kbd>⇧</kbd><kbd>⌘</kbd><kbd>↑</kbd> <kbd>⇧</kbd><kbd>⌘</kbd><kbd>↓</kbd></td><td>Ins System darüber oder darunter</td></tr>
<tr><th colspan="2">Auswählen und navigieren</th></tr>
<tr><td><kbd>←</kbd> <kbd>→</kbd></td><td>Vorige oder nächste Note</td></tr>
<tr><td><kbd>⇧</kbd><kbd>←</kbd> <kbd>⇧</kbd><kbd>→</kbd></td><td>Auswahl um eine Note erweitern</td></tr>
<tr><td><kbd>⇧</kbd><kbd>⌘</kbd><kbd>←</kbd> <kbd>⇧</kbd><kbd>⌘</kbd><kbd>→</kbd></td><td>Auswahl um einen Takt erweitern</td></tr>
<tr><td><kbd>⌘</kbd><kbd>←</kbd> <kbd>⌘</kbd><kbd>→</kbd></td><td>Voriger oder nächster Takt</td></tr>
<tr><td><kbd>⌘</kbd><kbd>Pos1</kbd> <kbd>⌘</kbd><kbd>Ende</kbd></td><td>Anfang oder Ende der Partitur</td></tr>
<tr><td><kbd>⌥</kbd><kbd>⌘</kbd><kbd>G</kbd></td><td>Gehe zu Takt</td></tr>
<tr><td><kbd>⌥</kbd><kbd>↑</kbd> <kbd>⌥</kbd><kbd>↓</kbd></td><td>Stimme oder System darüber oder darunter</td></tr>
<tr><td><kbd>⌘</kbd><kbd>A</kbd> / <kbd>⇧</kbd><kbd>⌘</kbd><kbd>A</kbd></td><td>Alles auswählen / Ähnliche auswählen</td></tr>
<tr><td><kbd>⇧</kbd><kbd>⌥</kbd><kbd>⌘</kbd><kbd>1</kbd> / <kbd>2</kbd></td><td>Nur Stimme 1 / Stimme 2 behalten</td></tr>
<tr><td><kbd>Esc</kbd></td><td>Auswahl aufheben</td></tr>
<tr><th colspan="2">Bearbeiten</th></tr>
<tr><td><kbd>⌘</kbd><kbd>C</kbd> <kbd>⌘</kbd><kbd>X</kbd> <kbd>⌘</kbd><kbd>V</kbd></td><td>Kopieren, ausschneiden, einfügen</td></tr>
<tr><td><kbd>⌥</kbd><kbd>⌘</kbd><kbd>V</kbd> / <kbd>⇧</kbd><kbd>⌥</kbd><kbd>⌘</kbd><kbd>V</kbd></td><td>Mit halber / doppelter Dauer einfügen</td></tr>
<tr><td><kbd>⇧</kbd><kbd>⌘</kbd><kbd>X</kbd></td><td>Mit Zwischenablage tauschen</td></tr>
<tr><td><kbd>R</kbd></td><td>Auswahl wiederholen</td></tr>
<tr><td><kbd>Entf</kbd></td><td>Löschen (Noten werden zu Pausen; ganze Takte werden entfernt)</td></tr>
<tr><td><kbd>⌘</kbd><kbd>⌫</kbd></td><td>Löschen und Lücke schließen</td></tr>
<tr><td><kbd>⌘</kbd><kbd>Z</kbd> / <kbd>⇧</kbd><kbd>⌘</kbd><kbd>Z</kbd></td><td>Rückgängig / wiederherstellen</td></tr>
<tr><th colspan="2">Partitur</th></tr>
<tr><td><kbd>⌘</kbd><kbd>K</kbd> / <kbd>⌘</kbd><kbd>M</kbd></td><td>Tonart / Taktart</td></tr>
<tr><td><kbd>⌘</kbd><kbd>L</kbd></td><td>Liedtext</td></tr>
<tr><td><kbd>⇧</kbd><kbd>⌘</kbd><kbd>K</kbd></td><td>Akkordsymbole</td></tr>
<tr><td><kbd>Eingabe</kbd> / <kbd>⌘</kbd><kbd>Eingabe</kbd></td><td>Systemumbruch / Seitenumbruch</td></tr>
<tr><td><kbd>Leertaste</kbd></td><td>Wiedergabe oder Pause</td></tr>
<tr><td><kbd>⌘</kbd><kbd>+</kbd> <kbd>⌘</kbd><kbd>-</kbd> <kbd>⌘</kbd><kbd>0</kbd></td><td>Vergrößern, verkleinern, zurücksetzen</td></tr>
<tr><td><kbd>⌘</kbd><kbd>F</kbd></td><td>Befehle suchen</td></tr>
<tr><td><kbd>?</kbd></td><td>Alle Tastenkürzel anzeigen</td></tr>
</table>`,
        },
        {
          id: 'custom-shortcuts',
          title: 'Tastenkürzel anpassen',
          html: `<p>Drücken Sie <kbd>?</kbd>, um die Kürzelliste zu öffnen. Wählen Sie eine Vorlage – <em>ScoreLabs</em>, <em>MuseScore</em> oder <em>Noteflight</em>  – , um die Zifferntasten wie in diesen Programmen zu verwenden, oder klicken Sie auf ein Kürzel und drücken Sie neue Tasten, um es zu ändern. Die Buchstaben A–G bleiben immer für die Noteneingabe reserviert.</p>`,
        },
      ],
    },
  ],
};

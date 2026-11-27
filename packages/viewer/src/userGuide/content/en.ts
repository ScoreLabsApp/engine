import type { UserGuide } from '../types';

export const en: UserGuide = {
  language: 'en',
  slug: 'user-guide',
  title: 'ScoreLabs Score Editor User Guide',
  description:
    'Everything the ScoreLabs score editor can do — entering notes by keyboard, mouse or MIDI, selecting, editing, chords, lyrics, layout and playback — with step-by-step examples and a complete shortcut reference.',
  intro: `<p>This guide covers everything you can do in the ScoreLabs score editor: writing music with the computer keyboard, the mouse or a MIDI keyboard, selecting and changing what you have written, adding lyrics and chord symbols, shaping the layout, and playing it back. Each chapter starts with the basics and ends with worked examples of real tasks.</p>
<p class="ug-tip">The fastest way to find a command is the search box at the top of the sidebar (<kbd>⌘</kbd><kbd>F</kbd>). Press <kbd>?</kbd> in the editor for the full list of keyboard shortcuts.</p>`,
  labels: {
    contents: 'Contents',
    search: 'Search the guide',
    noResults: 'Nothing in the guide matches that.',
    close: 'Close',
    openFullPage: 'Open as a page',
    backToTop: 'Back to top',
  },
  chapters: [
    {
      id: 'getting-started',
      title: 'Getting started',
      sections: [
        {
          id: 'the-editor',
          title: 'The editor at a glance',
          html: `<p>When a score is open for editing, the screen has three parts:</p>
<ul>
<li><strong>The sidebar</strong> on the left, with one tab per kind of tool: <em>Score</em>, <em>Edit</em>, <em>Measures</em>, <em>Note</em>, <em>Expression</em>, <em>Ornaments</em>, <em>Lines</em>, <em>Engraving</em> and <em>Text</em> (plus <em>Guitar</em> when the score has a tablature staff). At the bottom, the <em>Input</em> buttons switch on MIDI input, the on-screen keyboard, page-turner pedals, Hum-to-Score and the AI features.</li>
<li><strong>The score</strong> itself. Whatever you select is highlighted in green, and a blinking green line — the cursor — shows where the next note will go.</li>
<li><strong>The editing panel</strong>, a small floating toolbar that appears next to the selection with the actions that make sense for it: halve or double a duration, add a dot, turn a note into a rest, tie, slur, delete, and more. You can drag it out of the way, or hide it altogether (see <a href="#panels">Panels</a>).</li>
</ul>
<p>A new score opens with the first rest already selected, so you can start typing notes straight away.</p>`,
        },
        {
          id: 'basic-and-all-notation',
          title: 'Basic and full notation',
          html: `<p>The sidebar starts in <em>Basic</em> mode, which shows the notation most scores need. Switch on <em>Show all notation</em> at the bottom of the sidebar to reveal everything else: very short note values (64th and shorter), double sharps and flats, ornaments, bowings, and the rarer articulations. Some keyboard shortcuts in this guide only work when full notation is shown; they are marked <em>(full notation)</em>.</p>`,
        },
        {
          id: 'finding-commands',
          title: 'Finding any command',
          html: `<ul>
<li><strong>Search:</strong> press <kbd>⌘</kbd><kbd>F</kbd> (or click the search box at the top of the sidebar) and type what you want — "staccato", "go to bar", "transpose". Click a result to use it.</li>
<li><strong>Shortcut list:</strong> press <kbd>?</kbd> to see every keyboard shortcut, grouped by kind. You can change any of them there (see <a href="#custom-shortcuts">Customising shortcuts</a>).</li>
<li><strong>Tooltips:</strong> hover over any button to see its name and shortcut.</li>
</ul>`,
        },
        {
          id: 'keys-in-this-guide',
          title: 'How keys are written in this guide',
          html: `<p>Shortcuts are written with Mac symbols: <kbd>⌘</kbd> Command, <kbd>⌥</kbd> Option, <kbd>⇧</kbd> Shift. On Windows and Linux use <kbd>Ctrl</kbd> for <kbd>⌘</kbd> and <kbd>Alt</kbd> for <kbd>⌥</kbd>. Keys pressed together are shown side by side: <kbd>⇧</kbd><kbd>⌘</kbd><kbd>A</kbd> means hold Shift and Command and press A.</p>`,
        },
      ],
    },
    {
      id: 'entering-notes',
      title: 'Entering notes',
      sections: [
        {
          id: 'keyboard-entry',
          title: 'Typing notes with the keyboard',
          html: `<p>Typing is the fastest way to write music. The selected rest is where your note goes:</p>
<ol>
<li>Select a rest — click it, or use the arrow keys.</li>
<li>Choose a duration with the number keys: <kbd>1</kbd> whole, <kbd>2</kbd> half, <kbd>3</kbd> quarter, <kbd>4</kbd> eighth, <kbd>5</kbd> 16th, <kbd>6</kbd> 32nd. Press <kbd>.</kbd> to add a dot.</li>
<li>Type the note names <kbd>A</kbd> to <kbd>G</kbd>. Each note goes in at the chosen duration and the cursor moves on to the next beat, so you can keep typing.</li>
</ol>
<p>The duration stays chosen until you change it, like a pen you keep writing with. Each letter lands in the octave closest to the previous note, so typing up a scale keeps going up. Letters follow the key signature: in G major, <kbd>F</kbd> gives F sharp.</p>
<p>Press <kbd>0</kbd> to enter a rest instead of a note. When you type past the last bar, a new bar is added for you.</p>
<div class="ug-usecase"><p class="ug-usecase-title">Example: typing the opening of "Twinkle, Twinkle, Little Star"</p>
<ol>
<li>Click the first rest of the score and press <kbd>3</kbd> for quarter notes.</li>
<li>Type <kbd>C</kbd> <kbd>C</kbd> <kbd>G</kbd> <kbd>G</kbd> <kbd>A</kbd> <kbd>A</kbd>.</li>
<li>Press <kbd>2</kbd> for a half note and type <kbd>G</kbd>.</li>
<li>Press <kbd>3</kbd> again and carry on with <kbd>F</kbd> <kbd>F</kbd> <kbd>E</kbd> <kbd>E</kbd> <kbd>D</kbd> <kbd>D</kbd>, then <kbd>2</kbd> <kbd>C</kbd>.</li>
</ol></div>`,
        },
        {
          id: 'fixing-notes',
          title: 'Fixing the note you just typed',
          html: `<p>After you type a note, the cursor moves on — but the keys below still change the note you just typed, so you never need to step back:</p>
<table class="ug-keys">
<tr><td><kbd>↑</kbd> <kbd>↓</kbd></td><td>Move it up or down one step of the scale</td></tr>
<tr><td><kbd>⇧</kbd><kbd>↑</kbd> <kbd>⇧</kbd><kbd>↓</kbd></td><td>Move it up or down a semitone</td></tr>
<tr><td><kbd>⌘</kbd><kbd>↑</kbd> <kbd>⌘</kbd><kbd>↓</kbd></td><td>Move it up or down an octave</td></tr>
<tr><td><kbd>+</kbd> <kbd>-</kbd> <kbd>=</kbd></td><td>Sharp, flat, natural</td></tr>
<tr><td><kbd>J</kbd></td><td>Respell it enharmonically (C♯ ↔ D♭)</td></tr>
<tr><td><kbd>⌥</kbd> + letter</td><td>Add an articulation (see <a href="#articulations">Articulations</a>)</td></tr>
</table>
<p>As soon as you click somewhere else or move the cursor, these keys go back to acting on whatever is selected.</p>`,
        },
        {
          id: 'chords',
          title: 'Chords and intervals',
          html: `<ul>
<li><strong>Add a note to a chord:</strong> hold <kbd>⇧</kbd> and type a letter. The note is stacked above the top note of the chord you just entered.</li>
<li><strong>Add an interval:</strong> press <kbd>⌥</kbd> and a number from <kbd>2</kbd> to <kbd>9</kbd> to add that interval above the top note — <kbd>⌥</kbd><kbd>3</kbd> a third, <kbd>⌥</kbd><kbd>5</kbd> a fifth — spelt in the key.</li>
<li><strong>With the mouse:</strong> click just above or below the note you have just entered to add that pitch to it.</li>
</ul>
<div class="ug-usecase"><p class="ug-usecase-title">Example: a C major – F major – G major progression in half notes</p>
<ol>
<li>Select the first rest and press <kbd>2</kbd>.</li>
<li>Type <kbd>C</kbd>, then <kbd>⌥</kbd><kbd>3</kbd> and <kbd>⌥</kbd><kbd>3</kbd> again: C, E and G.</li>
<li>Type <kbd>F</kbd>, then <kbd>⇧</kbd><kbd>A</kbd> <kbd>⇧</kbd><kbd>C</kbd>: F, A and C.</li>
<li>Type <kbd>G</kbd>, then <kbd>⌥</kbd><kbd>3</kbd> <kbd>⌥</kbd><kbd>3</kbd>.</li>
</ol></div>`,
        },
        {
          id: 'mouse-entry',
          title: 'Entering notes with the mouse',
          html: `<ol>
<li>Click a rest to put the cursor there.</li>
<li>Move the mouse over the staff: a green preview note shows the pitch and duration you will get.</li>
<li>Click to place the note. The cursor moves on, so the next click places the next note.</li>
</ol>
<p>The first click on a rest you have not selected only selects it — that way you can select rests without changing them. Once you are entering notes in sequence, it is one click per note.</p>
<p>To change the pitch of a note later, drag it up or down.</p>`,
        },
        {
          id: 'long-notes',
          title: 'Notes across the barline and ties',
          html: `<p>If a note is longer than what is left of the bar, it is split at the barline and tied over automatically — a half note typed on the last beat of a 4/4 bar becomes a quarter tied to a quarter. To tie two notes of the same pitch yourself, select the first and press <kbd>,</kbd> (comma).</p>`,
        },
        {
          id: 'insert-mode',
          title: 'Overwrite and insert',
          html: `<p>Normally a new note replaces what is under the cursor. In <em>insert</em> mode it pushes the music after it along instead. When insert mode is on, an orange <strong>INS</strong> tag appears above the cursor.</p>`,
        },
        {
          id: 'midi-entry',
          title: 'Using a MIDI keyboard',
          html: `<p>Connect a MIDI keyboard and click the <em>MIDI Input</em> button at the bottom of the sidebar (a Premium feature). Then play one note or chord at a time: each goes in at the chosen duration and the cursor moves on, just like typing. Keys pressed together become one chord. Change the duration with the number keys between notes, and use the arrow keys to correct a note straight after playing it.</p>`,
        },
        {
          id: 'other-input',
          title: 'Other ways to enter music',
          html: `<ul>
<li><strong>On-screen keyboard:</strong> <em>Show Keyboard</em> at the bottom of the sidebar opens a piano. Clicking a key sets the pitch of the selected notes.</li>
<li><strong>Hum-to-Score:</strong> select the note where you want to start, click <em>Hum-to-Score</em> and sing or hum; your melody is written into the score.</li>
<li><strong>Transcribe MIDI:</strong> play in real time from a MIDI keyboard and let ScoreLabs write it down, from the beginning or from a chosen bar.</li>
<li><strong>AI Harmonizer:</strong> select the bars of a melody and let the AI write alto, tenor and bass parts under it (in <em>AI Features</em>).</li>
<li><strong>Import:</strong> <kbd>⌘</kbd><kbd>O</kbd> opens a MusicXML file.</li>
</ul>`,
        },
      ],
    },
    {
      id: 'rhythm',
      title: 'Rhythm, tuplets and voices',
      sections: [
        {
          id: 'durations',
          title: 'Changing durations',
          html: `<p>Select notes and press a number key to give them a new duration, or use <kbd>[</kbd> to halve and <kbd>]</kbd> to double. <kbd>.</kbd> toggles a dot. The editing panel has the same buttons. When a note grows, it takes the time from what follows; if there is no room in the bar, a message tells you.</p>
<p><em>Regroup rhythm to show the beat</em> (in the <em>Measures</em> tab) rewrites the rhythm of the selected bars so that the beats are visible, splitting and tying notes where needed.</p>`,
        },
        {
          id: 'tuplets',
          title: 'Tuplets',
          html: `<p>Select a note or rest and press <kbd>⌥</kbd><kbd>⌘</kbd> with a number: <kbd>⌥</kbd><kbd>⌘</kbd><kbd>3</kbd> makes a triplet, <kbd>⌥</kbd><kbd>⌘</kbd><kbd>5</kbd> a quintuplet, and so on up to 9. The tuplet fills the length of the selected note, and typing carries on at the tuplet's note value, so you can type its notes straight away. The <em>Note</em> tab has triplet, quintuplet and septuplet buttons, and a custom tuplet for any ratio.</p>
<div class="ug-usecase"><p class="ug-usecase-title">Example: a bar of quarter-note triplets in 4/4</p>
<ol>
<li>Select the first rest, press <kbd>2</kbd> for a half note so the tuplet spans two beats.</li>
<li>Press <kbd>⌥</kbd><kbd>⌘</kbd><kbd>3</kbd>, then type three notes.</li>
<li>Repeat for the second half of the bar.</li>
</ol></div>`,
        },
        {
          id: 'grace-cue',
          title: 'Grace notes and cue notes',
          html: `<p>In the <em>Note</em> tab, the <em>Grace</em> and <em>Cue</em> tools make the next notes you enter grace notes (with or without a slash) or small cue notes.</p>`,
        },
        {
          id: 'voices',
          title: 'Two voices on one staff',
          html: `<p>Each staff can hold two independent voices — for example soprano and alto on one staff. Choose <em>Voice 1</em> or <em>Voice 2</em> in the <em>Note</em> tab before entering notes. <kbd>⌥</kbd><kbd>↑</kbd> and <kbd>⌥</kbd><kbd>↓</kbd> move the selection between the voices of a bar and then between staves, so you can reach every line without the mouse.</p>`,
        },
        {
          id: 'ties-slurs',
          title: 'Ties and slurs',
          html: `<p>Select a note and press <kbd>,</kbd> for a tie to the next note of the same pitch, or <kbd>S</kbd> for a slur. For a slur over several notes, select them all first. A slur can be stretched afterwards by dragging its ends.</p>`,
        },
      ],
    },
    {
      id: 'selecting',
      title: 'Selecting and moving around',
      sections: [
        {
          id: 'selecting-mouse',
          title: 'Selecting with the mouse',
          html: `<table class="ug-keys">
<tr><td>Click</td><td>Select a note, rest or marking</td></tr>
<tr><td>Click an empty part of a staff</td><td>Select the whole bar</td></tr>
<tr><td><kbd>⇧</kbd> + click</td><td>Select everything from the current selection to there</td></tr>
<tr><td><kbd>⌘</kbd> + click</td><td>Add a note to the selection, or take it out</td></tr>
<tr><td>Drag on the page</td><td>Select everything inside the box</td></tr>
</table>`,
        },
        {
          id: 'selecting-keyboard',
          title: 'Selecting with the keyboard',
          html: `<table class="ug-keys">
<tr><td><kbd>←</kbd> <kbd>→</kbd></td><td>Previous or next note</td></tr>
<tr><td><kbd>⇧</kbd><kbd>←</kbd> <kbd>⇧</kbd><kbd>→</kbd></td><td>Grow or shrink the selection by one note</td></tr>
<tr><td><kbd>⇧</kbd><kbd>⌘</kbd><kbd>←</kbd> <kbd>⇧</kbd><kbd>⌘</kbd><kbd>→</kbd></td><td>Grow the selection to the edge of the bar, then bar by bar</td></tr>
<tr><td><kbd>⌘</kbd><kbd>A</kbd></td><td>Select all</td></tr>
<tr><td><kbd>⇧</kbd><kbd>⌘</kbd><kbd>A</kbd></td><td>Select similar (see below)</td></tr>
<tr><td><kbd>Esc</kbd></td><td>Clear the selection</td></tr>
</table>`,
        },
        {
          id: 'navigation',
          title: 'Jumping around the score',
          html: `<table class="ug-keys">
<tr><td><kbd>⌘</kbd><kbd>←</kbd> <kbd>⌘</kbd><kbd>→</kbd></td><td>Start of the previous or next bar</td></tr>
<tr><td><kbd>⌘</kbd><kbd>Home</kbd> <kbd>⌘</kbd><kbd>End</kbd></td><td>Start or end of the score</td></tr>
<tr><td><kbd>⌥</kbd><kbd>⌘</kbd><kbd>G</kbd></td><td>Go to bar: type a bar number and press Enter</td></tr>
<tr><td><kbd>⌥</kbd><kbd>↑</kbd> <kbd>⌥</kbd><kbd>↓</kbd></td><td>The voice or staff above or below</td></tr>
</table>
<p>These work even when nothing is selected, and the score scrolls to follow you. <em>Go to Bar</em> uses the bar numbers printed on the score, so a pickup bar is counted the way you see it.</p>`,
        },
        {
          id: 'select-similar',
          title: 'Select similar and selection filters',
          html: `<p><kbd>⇧</kbd><kbd>⌘</kbd><kbd>A</kbd> selects every note on the staff if a note is selected, or every rest if a rest is selected. Press it again to extend it to the whole score.</p>
<p>The filters in <em>Edit → Filter Selection</em> narrow what is selected: <em>Keep Voice 1</em> (<kbd>⇧</kbd><kbd>⌥</kbd><kbd>⌘</kbd><kbd>1</kbd>), <em>Keep Voice 2</em> (<kbd>⇧</kbd><kbd>⌥</kbd><kbd>⌘</kbd><kbd>2</kbd>) and <em>Keep Notes Only</em>.</p>
<div class="ug-usecase"><p class="ug-usecase-title">Example: add a staccato to every note of a melody, but not to the rests</p>
<ol>
<li>Click the first bar of the melody and <kbd>⇧</kbd> + click the last bar.</li>
<li>Choose <em>Edit → Filter Selection → Keep Notes Only</em>.</li>
<li>Press <kbd>⌥</kbd><kbd>S</kbd>.</li>
</ol></div>`,
        },
      ],
    },
    {
      id: 'editing',
      title: 'Editing music',
      sections: [
        {
          id: 'copy-paste',
          title: 'Copy, cut, paste and repeat',
          html: `<p>Select notes or whole bars and use <kbd>⌘</kbd><kbd>C</kbd>, <kbd>⌘</kbd><kbd>X</kbd> and <kbd>⌘</kbd><kbd>V</kbd>. Pasting writes over the music from the selected note on. Bars copied as bars keep their clef, key and time changes where they matter.</p>
<p><kbd>R</kbd> repeats the selection straight after itself — the quickest way to write a repeated pattern.</p>`,
        },
        {
          id: 'deleting',
          title: 'Deleting',
          html: `<ul>
<li><kbd>Delete</kbd> or <kbd>⌫</kbd> turns the selected notes into rests, keeping the rhythm of the bar.</li>
<li>With whole bars selected, <kbd>Delete</kbd> removes the bars from the score.</li>
<li><kbd>⌘</kbd><kbd>⌫</kbd> <em>deletes and closes the gap</em>: the selected notes go, the rest of the bar moves back, and rests fill the end of the bar.</li>
</ul>`,
        },
        {
          id: 'paste-variants',
          title: 'Paste at half or double speed, and swap with clipboard',
          html: `<p>The paste variants live in <em>Edit → Paste Variants</em>:</p>
<ul>
<li><strong>Paste Half Duration</strong> (<kbd>⌥</kbd><kbd>⌘</kbd><kbd>V</kbd>) pastes the clipboard with every note and rest at half its length: eighths become sixteenths.</li>
<li><strong>Paste Double Duration</strong> (<kbd>⇧</kbd><kbd>⌥</kbd><kbd>⌘</kbd><kbd>V</kbd>) pastes it at twice its length: eighths become quarters. Notes that cross a barline are tied over.</li>
<li><strong>Swap with Clipboard</strong> (<kbd>⇧</kbd><kbd>⌘</kbd><kbd>X</kbd>) pastes over the selection and puts what it replaced on the clipboard.</li>
</ul>
<div class="ug-usecase"><p class="ug-usecase-title">Example: bringing a theme back in augmentation</p>
<ol>
<li>Select the bars of the theme and press <kbd>⌘</kbd><kbd>C</kbd>.</li>
<li>Select the first note of the bar where it should return.</li>
<li>Press <kbd>⇧</kbd><kbd>⌥</kbd><kbd>⌘</kbd><kbd>V</kbd>: the theme comes back twice as slow.</li>
</ol></div>
<div class="ug-usecase"><p class="ug-usecase-title">Example: swapping two phrases of the same length</p>
<ol>
<li>Select phrase A and cut it with <kbd>⌘</kbd><kbd>X</kbd>.</li>
<li>Select the start of phrase B and press <kbd>⇧</kbd><kbd>⌘</kbd><kbd>X</kbd>. A is now where B was, and B is on the clipboard.</li>
<li>Select where A used to start and paste with <kbd>⌘</kbd><kbd>V</kbd>.</li>
</ol></div>`,
        },
        {
          id: 'transposing',
          title: 'Transposing',
          html: `<ul>
<li>With notes selected, <kbd>↑</kbd> and <kbd>↓</kbd> move them by a step of the scale, <kbd>⇧</kbd><kbd>↑</kbd> <kbd>⇧</kbd><kbd>↓</kbd> by a semitone and <kbd>⌘</kbd><kbd>↑</kbd> <kbd>⌘</kbd><kbd>↓</kbd> by an octave.</li>
<li><em>Transpose</em> (in the <em>Score</em> tab, or from the editing panel) moves music by any number of semitones. With music selected it offers <em>Selection</em> or <em>Whole score</em>; transposing a selection keeps the key signature and moves the chord symbols along with the notes. Transposing the whole score also changes the key.</li>
<li><em>Concert</em> in the <em>Score</em> tab switches transposing instruments between written and sounding pitch.</li>
</ul>`,
        },
        {
          id: 'undo',
          title: 'Undo and redo',
          html: `<p><kbd>⌘</kbd><kbd>Z</kbd> undoes and <kbd>⇧</kbd><kbd>⌘</kbd><kbd>Z</kbd> (or <kbd>⌘</kbd><kbd>Y</kbd>) redoes. After an undo, the cursor goes back to the spot that changed, so you can carry on typing from there.</p>`,
        },
        {
          id: 'cross-staff',
          title: 'Cross-staff notes',
          html: `<p>On a piano staff, <kbd>⇧</kbd><kbd>⌘</kbd><kbd>↑</kbd> and <kbd>⇧</kbd><kbd>⌘</kbd><kbd>↓</kbd> move the selected notes to the staff above or below while they stay in the same voice — useful for passages shared between the hands. <kbd>⇧</kbd><kbd>⌘</kbd><kbd>⌫</kbd> puts them back.</p>`,
        },
      ],
    },
    {
      id: 'structure',
      title: 'Bars, signatures and form',
      sections: [
        {
          id: 'bars',
          title: 'Adding and removing bars',
          html: `<p>The <em>Measures</em> tab adds a bar before or after the selection, or removes the selected bars. You rarely need it while writing: typing past the last bar adds new bars automatically.</p>`,
        },
        {
          id: 'signatures',
          title: 'Time signatures, key signatures, clefs and tempo',
          html: `<ul>
<li><kbd>⌘</kbd><kbd>M</kbd> changes the time signature and <kbd>⌘</kbd><kbd>K</kbd> the key signature from the selected bar on.</li>
<li>Clefs, tempo marks, pickup bars and unmetered bars are in the <em>Measures</em> tab.</li>
<li>Click the tempo mark at the top of the score, or the title, to edit them.</li>
</ul>`,
        },
        {
          id: 'repeats',
          title: 'Repeats, endings and barlines',
          html: `<p>The <em>Measures</em> tab has start and end repeats (with a play count), first, second and third endings, <em>D.C.</em>, <em>D.S.</em>, segno, coda and <em>Fine</em>, as well as double, final, dashed and other barlines. Playback follows the repeats.</p>`,
        },
        {
          id: 'breaks',
          title: 'System and page breaks',
          html: `<p>Select a bar and press <kbd>Enter</kbd> to start a new system after it, or <kbd>⌘</kbd><kbd>Enter</kbd> to start a new page. Press the same keys again to remove the break.</p>`,
        },
        {
          id: 'movements',
          title: 'Movements',
          html: `<p>A <em>Movement Break</em> (in <em>Measures → Breaks</em>) starts a new movement at the selected bar, with its own number, title, tempo, key and time signature, and optionally a new page. In a score with several movements, the <em>Movements panel</em> on the right lists them: click one to jump to it, drag to reorder, or hide a movement you are not working on.</p>
<div class="ug-usecase"><p class="ug-usecase-title">Example: a three-movement sonatina</p>
<ol>
<li>Write the first movement.</li>
<li>Select the bar after its last bar and choose <em>Movement Break</em>. Give it the number II and the title "Andante".</li>
<li>Set the new key and time signature with <kbd>⌘</kbd><kbd>K</kbd> and <kbd>⌘</kbd><kbd>M</kbd>; they only affect this movement.</li>
<li>Repeat for the third movement, then use the Movements panel to move between them.</li>
</ol></div>`,
        },
      ],
    },
    {
      id: 'markings',
      title: 'Articulations, dynamics and lines',
      sections: [
        {
          id: 'articulations',
          title: 'Articulations',
          html: `<p>Select notes and press:</p>
<table class="ug-keys">
<tr><td><kbd>⌥</kbd><kbd>S</kbd></td><td>Staccato</td></tr>
<tr><td><kbd>⌥</kbd><kbd>A</kbd></td><td>Accent</td></tr>
<tr><td><kbd>⌥</kbd><kbd>T</kbd></td><td>Tenuto</td></tr>
<tr><td><kbd>⌥</kbd><kbd>F</kbd></td><td>Fermata</td></tr>
<tr><td><kbd>⌥</kbd><kbd>M</kbd></td><td>Marcato <em>(full notation)</em></td></tr>
<tr><td><kbd>⌥</kbd><kbd>I</kbd></td><td>Staccatissimo <em>(full notation)</em></td></tr>
</table>
<p>Press the same shortcut again to remove it. The <em>Note</em> and <em>Expression</em> tabs have the complete set, including caesuras, breath marks and jazz articulations.</p>`,
        },
        {
          id: 'dynamics-hairpins',
          title: 'Dynamics and hairpins',
          html: `<p>The <em>Expression</em> tab has dynamics from <em>ppp</em> to <em>fff</em>, <em>sfz</em> and <em>fp</em>, and crescendo and diminuendo hairpins (or their written forms, <em>cresc.</em> and <em>dim.</em>). Select the notes a hairpin should span before choosing it. Playback follows the dynamics.</p>`,
        },
        {
          id: 'ornaments-techniques',
          title: 'Ornaments, bowings and techniques',
          html: `<p>With full notation shown, the <em>Ornaments</em> tab adds trills (<kbd>⌥</kbd><kbd>R</kbd>), mordents (<kbd>⌥</kbd><kbd>O</kbd>), turns (<kbd>⌥</kbd><kbd>U</kbd>) and tremolos, and down-bow and up-bow marks (<kbd>⌥</kbd><kbd>V</kbd>, <kbd>⇧</kbd><kbd>⌥</kbd><kbd>V</kbd>). Playing techniques such as <em>pizz.</em>, <em>arco</em> and <em>con sord.</em> are in the <em>Text</em> tab.</p>`,
        },
        {
          id: 'lines',
          title: 'Lines: pedal, ottava, glissando and more',
          html: `<p>The <em>Lines</em> tab adds sustain and other piano pedals, 8va and 8vb lines, trill lines, glissandi, arpeggios and tremolo spans. Select the notes the line should cover first. Drag the ends of a selected line to stretch it.</p>`,
        },
        {
          id: 'engraving',
          title: 'Noteheads, stems, beams and colours',
          html: `<p>The <em>Engraving</em> tab changes how notes look without changing what they sound like: notehead shapes, stem direction, beaming (join or break beams), staff settings and note colours — handy for teaching. Cautionary and bracketed accidentals are in the <em>Note</em> tab.</p>`,
        },
      ],
    },
    {
      id: 'text',
      title: 'Text, lyrics and chord symbols',
      sections: [
        {
          id: 'lyrics',
          title: 'Lyrics',
          html: `<p>Select the first note and press <kbd>⌘</kbd><kbd>L</kbd> (or choose <em>Lyrics</em> in the <em>Text</em> tab). Type a syllable, then:</p>
<table class="ug-keys">
<tr><td><kbd>Space</kbd></td><td>Next note</td></tr>
<tr><td><kbd>-</kbd></td><td>Hyphen to the next syllable, and next note</td></tr>
<tr><td><kbd>Enter</kbd></td><td>Start another verse under the same note</td></tr>
<tr><td><kbd>Esc</kbd></td><td>Stop entering lyrics</td></tr>
</table>`,
        },
        {
          id: 'chord-symbols',
          title: 'Chord symbols',
          html: `<p>Select the note where the first chord goes and press <kbd>⇧</kbd><kbd>⌘</kbd><kbd>K</kbd> (or choose <em>Chord symbol</em> in the <em>Text</em> tab). A box opens above the staff. Type the chord — <em>C</em>, <em>Am7</em>, <em>F/A</em>, <em>Bb7sus4</em> — then:</p>
<table class="ug-keys">
<tr><td><kbd>Space</kbd></td><td>Next note or beat (<kbd>⇧</kbd><kbd>Space</kbd> goes back)</td></tr>
<tr><td><kbd>Tab</kbd></td><td>Start of the next bar (<kbd>⇧</kbd><kbd>Tab</kbd> goes back)</td></tr>
<tr><td><kbd>Enter</kbd></td><td>Finish</td></tr>
<tr><td><kbd>Esc</kbd></td><td>Leave without saving the chord being typed</td></tr>
</table>
<p>When you transpose a selection, its chord symbols move with it. Click an existing chord symbol to edit it.</p>
<div class="ug-usecase"><p class="ug-usecase-title">Example: a lead sheet</p>
<ol>
<li>Enter the melody.</li>
<li>Select its first note and press <kbd>⇧</kbd><kbd>⌘</kbd><kbd>K</kbd>.</li>
<li>Type <em>C</em>, <kbd>Tab</kbd>, <em>Am</em>, <kbd>Tab</kbd>, <em>F</em>, <kbd>Space</kbd>, <em>G7</em>, <kbd>Enter</kbd> — one chord per bar, with two chords in the third.</li>
</ol></div>`,
        },
        {
          id: 'other-text',
          title: 'Staff text, rehearsal marks and analysis',
          html: `<p>The <em>Text</em> tab also has staff text (for one staff), system text (for all staves), rehearsal marks, fingering, and analysis marks: Roman numerals, figured bass and sticking.</p>`,
        },
        {
          id: 'chord-charts',
          title: 'Chord charts',
          html: `<p>In a score of the chord chart type, select a bar and simply type the chord; <kbd>Enter</kbd> moves to the next bar, so a whole chart can be typed in one go.</p>`,
        },
      ],
    },
    {
      id: 'guitar',
      title: 'Guitar and tablature',
      sections: [
        {
          id: 'tablature',
          title: 'Entering tablature',
          html: `<p>On a tablature staff the number keys type fret numbers:</p>
<table class="ug-keys">
<tr><td><kbd>0</kbd>–<kbd>9</kbd></td><td>Fret number on the current string (type two digits quickly for frets above 9)</td></tr>
<tr><td><kbd>⌘</kbd><kbd>↑</kbd> <kbd>⌘</kbd><kbd>↓</kbd></td><td>Move the note to the next string, keeping its pitch</td></tr>
<tr><td><kbd>⇧</kbd> + number</td><td>Duration (as the plain numbers do on a normal staff)</td></tr>
<tr><td><kbd>;</kbd></td><td>Rest</td></tr>
</table>
<p>The <em>Guitar</em> tab has hammer-ons, pull-offs, bends, slides, palm muting and harmonics.</p>`,
        },
      ],
    },
    {
      id: 'percussion',
      title: 'Percussion',
      sections: [
        {
          id: 'drum-entry',
          title: 'Entering drums',
          html: `<p>On a drum staff the letter keys name drums instead of pitches, and each drum is written on its line, with its notehead:</p>
<table class="ug-keys">
<tr><td><kbd>A</kbd></td><td>Hi-hat</td></tr>
<tr><td><kbd>B</kbd></td><td>Bass drum</td></tr>
<tr><td><kbd>C</kbd></td><td>Crash</td></tr>
<tr><td><kbd>D</kbd></td><td>Snare</td></tr>
<tr><td><kbd>E</kbd></td><td>Ride</td></tr>
<tr><td><kbd>F</kbd></td><td>Floor tom</td></tr>
<tr><td><kbd>G</kbd></td><td>High tom</td></tr>
<tr><td><kbd>⇧</kbd> + letter</td><td>Add that drum to the beat you just entered (hi-hat and bass drum together)</td></tr>
<tr><td><kbd>↑</kbd> <kbd>↓</kbd></td><td>Change the drum to the next one up or down the kit: snare to cross-stick, ride to ride bell, hi-hat to open hi-hat</td></tr>
</table>
<p>Hands and feet are written in two voices, the way drum charts are read: cymbals, snare and toms with their stems up, the bass drum and hi-hat pedal with their stems down. You type a groove beat by beat and each drum goes to its own voice.</p>
<p>While the cursor is on a drum staff, a <em>Drum kit</em> tab appears below <em>Note</em>, with every drum by name. Click one to enter it, or <kbd>⇧</kbd>-click to add it to the beat. Clicking on the staff enters the drum written on that line.</p>
<p>On a single-line instrument (snare drum, triangle, cymbals…) any letter enters the instrument.</p>
<p>The wood block has two blocks on two lines: <kbd>C</kbd> enters the high block on the top line, <kbd>A</kbd> the low block on the bottom line, and <kbd>↑</kbd> <kbd>↓</kbd> switch between them.</p>
<p>Under the drums, the tab gathers what drummers use most, the same buttons as in the other tabs: <em>Strokes</em> (accent, marcato, staccato, dead stroke or choke <kbd>+</kbd>, open <kbd>o</kbd>, ghost note in parentheses), <em>Rolls</em> (one to three tremolo strokes and the buzz roll, a Z on the stem), <em>Flams &amp; drags</em> (grace notes), <em>Sticking &amp; voices</em> and <em>Repeats &amp; time</em> (bar repeats and slashes). The snare drum also has a rimshot (a slashed head), the triangle a muted stroke (with <kbd>+</kbd>), and the suspended cymbal its bell.</p>
<p>Timpani are printed without a key signature, as is usual: each accidental is written on its note.</p>
<p>Hovering over the staff shows the drum a click would enter, with its name. Typing over a note replaces it with the drum, keeping its rhythm; in insert mode the drum pushes what follows along, in both voices.</p>
<p>An electronic drum kit or pad controller works as a MIDI keyboard does: each pad enters its drum, and pads struck together go on the same beat.</p>
<p>Switch on <em>Print drum key</em> in the <em>Drum kit</em> tab to print a key under the title: each drum the chart uses, on its line, with its name.</p>`,
        },
      ],
    },
    {
      id: 'view',
      title: 'Layout, view and panels',
      sections: [
        {
          id: 'views',
          title: 'Views and zoom',
          html: `<p>The <em>Score</em> tab switches between <em>Page View</em> (classic sheet music), <em>Flow View</em> (continuous scrolling) and <em>Performance</em> (two pages side by side, fit to the screen). Zoom with <kbd>⌘</kbd><kbd>+</kbd> and <kbd>⌘</kbd><kbd>-</kbd>; <kbd>⌘</kbd><kbd>0</kbd> resets it.</p>`,
        },
        {
          id: 'layout',
          title: 'Instruments, layout and score details',
          html: `<ul>
<li><em>Instruments</em> adds, removes and reorders instruments and groups staves with brackets.</li>
<li><em>Score Layout</em> sets staff spacing and styles; <em>Page Setup</em> sets the paper size and margins.</li>
<li><em>Cover page</em> adds a title page.</li>
<li><em>Score Data</em> edits the title, composer, lyricist and other details (or click the title on the score).</li>
</ul>`,
        },
        {
          id: 'panels',
          title: 'Panels',
          html: `<p><em>Edit → Panels</em> has two switches:</p>
<ul>
<li><strong>Editing Panel</strong> shows or hides the floating toolbar next to the selection. Every action in it is also on the keyboard and in the sidebar.</li>
<li><strong>Movements Panel</strong> shows or hides the list of movements on the right of a multi-movement score.</li>
</ul>
<p>Your choice is remembered in this browser.</p>`,
        },
      ],
    },
    {
      id: 'playback-export',
      title: 'Playback, saving and export',
      sections: [
        {
          id: 'playback',
          title: 'Playback',
          html: `<p><kbd>Space</kbd> plays and pauses. Playback starts from the selection, follows repeats and dynamics, and the score scrolls along. The playback menu next to the play button has the metronome, speed, swing, reverb and the <em>Mixer</em> (level, stereo position and reverb per instrument). Page-turner pedals can turn pages while you play.</p>`,
        },
        {
          id: 'saving-exporting',
          title: 'Saving and exporting',
          html: `<p><kbd>⌘</kbd><kbd>S</kbd> saves the score to your library. <em>Export Score</em> in the <em>Score</em> tab downloads MusicXML (to open in other notation programs), MIDI, MP3 or PDF. PDF export (<kbd>⌘</kbd><kbd>P</kbd>) is a Premium feature.</p>`,
        },
      ],
    },
    {
      id: 'shortcuts',
      title: 'Keyboard shortcut reference',
      sections: [
        {
          id: 'shortcut-table',
          title: 'All shortcuts',
          html: `<table class="ug-keys">
<tr><th colspan="2">Entering notes</th></tr>
<tr><td><kbd>A</kbd>–<kbd>G</kbd></td><td>Enter a note</td></tr>
<tr><td><kbd>⇧</kbd> + <kbd>A</kbd>–<kbd>G</kbd></td><td>Add a note to the chord</td></tr>
<tr><td><kbd>1</kbd>–<kbd>6</kbd></td><td>Whole note to 32nd note</td></tr>
<tr><td><kbd>.</kbd></td><td>Dot</td></tr>
<tr><td><kbd>0</kbd></td><td>Rest</td></tr>
<tr><td><kbd>+</kbd> <kbd>-</kbd> <kbd>=</kbd></td><td>Sharp, flat, natural</td></tr>
<tr><td><kbd>J</kbd></td><td>Enharmonic respelling</td></tr>
<tr><td><kbd>⌥</kbd><kbd>2</kbd>–<kbd>9</kbd></td><td>Add an interval above</td></tr>
<tr><td><kbd>⌥</kbd><kbd>⌘</kbd><kbd>2</kbd>–<kbd>9</kbd></td><td>Tuplet</td></tr>
<tr><td><kbd>[</kbd> <kbd>]</kbd></td><td>Halve or double the duration</td></tr>
<tr><td><kbd>,</kbd> / <kbd>S</kbd></td><td>Tie / slur</td></tr>
<tr><th colspan="2">Pitch</th></tr>
<tr><td><kbd>↑</kbd> <kbd>↓</kbd></td><td>Up or down a step</td></tr>
<tr><td><kbd>⇧</kbd><kbd>↑</kbd> <kbd>⇧</kbd><kbd>↓</kbd></td><td>Up or down a semitone</td></tr>
<tr><td><kbd>⌘</kbd><kbd>↑</kbd> <kbd>⌘</kbd><kbd>↓</kbd></td><td>Up or down an octave</td></tr>
<tr><td><kbd>⇧</kbd><kbd>⌘</kbd><kbd>↑</kbd> <kbd>⇧</kbd><kbd>⌘</kbd><kbd>↓</kbd></td><td>To the staff above or below</td></tr>
<tr><th colspan="2">Selecting and moving</th></tr>
<tr><td><kbd>←</kbd> <kbd>→</kbd></td><td>Previous or next note</td></tr>
<tr><td><kbd>⇧</kbd><kbd>←</kbd> <kbd>⇧</kbd><kbd>→</kbd></td><td>Extend the selection by a note</td></tr>
<tr><td><kbd>⇧</kbd><kbd>⌘</kbd><kbd>←</kbd> <kbd>⇧</kbd><kbd>⌘</kbd><kbd>→</kbd></td><td>Extend the selection by a bar</td></tr>
<tr><td><kbd>⌘</kbd><kbd>←</kbd> <kbd>⌘</kbd><kbd>→</kbd></td><td>Previous or next bar</td></tr>
<tr><td><kbd>⌘</kbd><kbd>Home</kbd> <kbd>⌘</kbd><kbd>End</kbd></td><td>Start or end of the score</td></tr>
<tr><td><kbd>⌥</kbd><kbd>⌘</kbd><kbd>G</kbd></td><td>Go to bar</td></tr>
<tr><td><kbd>⌥</kbd><kbd>↑</kbd> <kbd>⌥</kbd><kbd>↓</kbd></td><td>Voice or staff above or below</td></tr>
<tr><td><kbd>⌘</kbd><kbd>A</kbd> / <kbd>⇧</kbd><kbd>⌘</kbd><kbd>A</kbd></td><td>Select all / select similar</td></tr>
<tr><td><kbd>⇧</kbd><kbd>⌥</kbd><kbd>⌘</kbd><kbd>1</kbd> / <kbd>2</kbd></td><td>Keep only voice 1 / voice 2</td></tr>
<tr><td><kbd>Esc</kbd></td><td>Clear the selection</td></tr>
<tr><th colspan="2">Editing</th></tr>
<tr><td><kbd>⌘</kbd><kbd>C</kbd> <kbd>⌘</kbd><kbd>X</kbd> <kbd>⌘</kbd><kbd>V</kbd></td><td>Copy, cut, paste</td></tr>
<tr><td><kbd>⌥</kbd><kbd>⌘</kbd><kbd>V</kbd> / <kbd>⇧</kbd><kbd>⌥</kbd><kbd>⌘</kbd><kbd>V</kbd></td><td>Paste at half / double duration</td></tr>
<tr><td><kbd>⇧</kbd><kbd>⌘</kbd><kbd>X</kbd></td><td>Swap with clipboard</td></tr>
<tr><td><kbd>R</kbd></td><td>Repeat the selection</td></tr>
<tr><td><kbd>Delete</kbd></td><td>Delete (notes become rests; whole bars are removed)</td></tr>
<tr><td><kbd>⌘</kbd><kbd>⌫</kbd></td><td>Delete and close the gap</td></tr>
<tr><td><kbd>⌘</kbd><kbd>Z</kbd> / <kbd>⇧</kbd><kbd>⌘</kbd><kbd>Z</kbd></td><td>Undo / redo</td></tr>
<tr><th colspan="2">Score</th></tr>
<tr><td><kbd>⌘</kbd><kbd>K</kbd> / <kbd>⌘</kbd><kbd>M</kbd></td><td>Key signature / time signature</td></tr>
<tr><td><kbd>⌘</kbd><kbd>L</kbd></td><td>Lyrics</td></tr>
<tr><td><kbd>⇧</kbd><kbd>⌘</kbd><kbd>K</kbd></td><td>Chord symbols</td></tr>
<tr><td><kbd>Enter</kbd> / <kbd>⌘</kbd><kbd>Enter</kbd></td><td>System break / page break</td></tr>
<tr><td><kbd>Space</kbd></td><td>Play or pause</td></tr>
<tr><td><kbd>⌘</kbd><kbd>+</kbd> <kbd>⌘</kbd><kbd>-</kbd> <kbd>⌘</kbd><kbd>0</kbd></td><td>Zoom in, out, reset</td></tr>
<tr><td><kbd>⌘</kbd><kbd>F</kbd></td><td>Search commands</td></tr>
<tr><td><kbd>?</kbd></td><td>Show all shortcuts</td></tr>
</table>`,
        },
        {
          id: 'custom-shortcuts',
          title: 'Customising shortcuts',
          html: `<p>Press <kbd>?</kbd> to open the shortcut list. Choose a preset — <em>ScoreLabs</em>, <em>MuseScore</em> or <em>Noteflight</em> — to use the number keys the way those programs do, or click any shortcut and press new keys to change it. The letters A–G are always kept for entering notes.</p>`,
        },
      ],
    },
  ],
};

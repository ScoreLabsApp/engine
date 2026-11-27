import type { UserGuide } from '../types';

// Catalan: follow documents/i18n/CATALAN_STYLE_GUIDE.md (register, music terms, typography, sources).
// This guide quotes the editor's Catalan labels: keep it in sync with packages/viewer/src/i18n/translations.ts.

export const ca: UserGuide = {
  language: 'ca',
  slug: 'guia-d-usuari',
  title: 'Guia d’usuari de l’editor de partitures ScoreLabs',
  description:
    'Tot el que pot fer l’editor de partitures de ScoreLabs — escriure notes amb el teclat, el ratolí o MIDI, seleccionar, editar, acords, lletra, disposició i reproducció — amb exemples pas a pas i la llista completa de dreceres.',
  intro: `<p>Aquesta guia recull tot el que pots fer a l’editor de partitures de ScoreLabs: escriure música amb el teclat de l’ordinador, el ratolí o un teclat MIDI, seleccionar i canviar el que has escrit, afegir lletra i xifrats d’acord, ajustar la disposició i escoltar-ho. Cada capítol comença pel més bàsic i acaba amb exemples de tasques reals.</p>
<p class="ug-tip">La manera més ràpida de trobar una ordre és el cercador de la part superior de la barra lateral (<kbd>⌘</kbd><kbd>F</kbd>). Prem <kbd>?</kbd> a l’editor per veure totes les dreceres de teclat.</p>`,
  labels: {
    contents: 'Índex',
    search: 'Cerca a la guia',
    noResults: 'No hi ha res a la guia que hi coincideixi.',
    close: 'Tanca',
    openFullPage: 'Obre com a pàgina',
    backToTop: 'Torna a l’inici',
  },
  chapters: [
    {
      id: 'getting-started',
      title: 'Primers passos',
      sections: [
        {
          id: 'the-editor',
          title: 'L’editor d’un cop d’ull',
          html: `<p>Quan tens una partitura oberta per editar, la pantalla té tres parts:</p>
<ul>
<li><strong>La barra lateral</strong>, a l’esquerra, amb una pestanya per a cada tipus d’eina: <em>Partitura</em>, <em>Edició</em>, <em>Compassos</em>, <em>Nota</em>, <em>Expressió</em>, <em>Ornaments</em>, <em>Línies</em>, <em>Gravat</em> i <em>Text</em> (i <em>Guitarra</em> quan la partitura té un pentagrama de tabulatura). A baix de tot, els botons d'<em>Entrada</em> activen l’entrada MIDI, el teclat en pantalla, els pedals passapàgines, <em>Del taral·leig a la partitura</em> i les funcions d’IA.</li>
<li><strong>La partitura</strong>. El que seleccionis es ressalta en verd, i una línia verda intermitent —el cursor— indica on anirà la nota següent.</li>
<li><strong>El panell d’edició</strong>, una petita barra flotant que apareix al costat de la selecció amb les accions que hi tenen sentit: dividir o doblar la durada, afegir un puntet, convertir una nota en silenci, afegir lligadures de prolongació i d’expressió, esborrar i més. Pots arrossegar-la on no molesti o amagar-la (consulta <a href="#panels">Panells</a>).</li>
</ul>
<p>Una partitura nova s’obre amb el primer silenci ja seleccionat, així que pots començar a escriure notes de seguida.</p>`,
        },
        {
          id: 'basic-and-all-notation',
          title: 'Notació bàsica i completa',
          html: `<p>La barra lateral comença en mode <em>Bàsica</em>, que mostra la notació que fan servir la majoria de les partitures. Activa <em>Mostra tota la notació</em> a baix de la barra lateral per veure la resta: valors molt curts (de la fusa avall), dobles sostinguts i dobles bemolls, ornaments, arcades i les articulacions menys habituals. Algunes dreceres d’aquesta guia només funcionen amb la notació completa; estan marcades amb <em>(notació completa)</em>.</p>`,
        },
        {
          id: 'finding-commands',
          title: 'Trobar qualsevol ordre',
          html: `<ul>
<li><strong>Cerca:</strong> prem <kbd>⌘</kbd><kbd>F</kbd> (o fes clic al cercador de dalt de la barra lateral) i escriu el que vols: «staccato», «ves al compàs», «transporta». Fes clic a un resultat per fer-lo servir.</li>
<li><strong>Llista de dreceres:</strong> prem <kbd>?</kbd> per veure totes les dreceres de teclat, agrupades. Des d’allà les pots canviar (consulta <a href="#custom-shortcuts">Personalitzar les dreceres</a>).</li>
<li><strong>Informació emergent:</strong> passa el ratolí per sobre de qualsevol botó per veure’n el nom i la drecera.</li>
</ul>`,
        },
        {
          id: 'keys-in-this-guide',
          title: 'Com s’escriuen les tecles en aquesta guia',
          html: `<p>Les dreceres s’escriuen amb els símbols del Mac: <kbd>⌘</kbd> Ordre, <kbd>⌥</kbd> Opció, <kbd>⇧</kbd> Majúscules. A Windows i Linux fes servir <kbd>Ctrl</kbd> en lloc de <kbd>⌘</kbd> i <kbd>Alt</kbd> en lloc de <kbd>⌥</kbd>. Les tecles que es premen alhora apareixen juntes: <kbd>⇧</kbd><kbd>⌘</kbd><kbd>A</kbd> vol dir mantenir premudes Majúscules i Ordre i prémer A.</p>`,
        },
      ],
    },
    {
      id: 'entering-notes',
      title: 'Escriure notes',
      sections: [
        {
          id: 'keyboard-entry',
          title: 'Escriure notes amb el teclat',
          html: `<p>Escriure amb el teclat és la manera més ràpida d’introduir música. La nota va al silenci seleccionat:</p>
<ol>
<li>Selecciona un silenci: fes-hi clic o fes servir les fletxes.</li>
<li>Tria una durada amb les tecles numèriques: <kbd>1</kbd> rodona, <kbd>2</kbd> blanca, <kbd>3</kbd> negra, <kbd>4</kbd> corxera, <kbd>5</kbd> semicorxera, <kbd>6</kbd> fusa. Prem <kbd>.</kbd> per afegir un puntet.</li>
<li>Escriu els noms de les notes, de <kbd>A</kbd> a <kbd>G</kbd> (A = la, B = si, C = do, D = re, E = mi, F = fa, G = sol). Cada nota s’escriu amb la durada triada i el cursor avança al temps següent, així que pots continuar escrivint.</li>
</ol>
<p>La durada es manté fins que la canvies, com un llapis amb què continues escrivint. Cada lletra cau a l’octava més propera a la nota anterior, de manera que si escrius una escala cap amunt, continua pujant. Les lletres segueixen l’armadura: en sol major, <kbd>F</kbd> dona fa sostingut.</p>
<p>Prem <kbd>0</kbd> per escriure un silenci en lloc d’una nota. Quan escrius més enllà de l’últim compàs, se n’afegeix un de nou automàticament.</p>
<div class="ug-usecase"><p class="ug-usecase-title">Exemple: escriure el començament de «Brilla, brilla, estrelleta»</p>
<ol>
<li>Fes clic al primer silenci de la partitura i prem <kbd>3</kbd> per a negres.</li>
<li>Escriu <kbd>C</kbd> <kbd>C</kbd> <kbd>G</kbd> <kbd>G</kbd> <kbd>A</kbd> <kbd>A</kbd>.</li>
<li>Prem <kbd>2</kbd> per a una blanca i escriu <kbd>G</kbd>.</li>
<li>Torna a prémer <kbd>3</kbd> i continua amb <kbd>F</kbd> <kbd>F</kbd> <kbd>E</kbd> <kbd>E</kbd> <kbd>D</kbd> <kbd>D</kbd>, i després <kbd>2</kbd> <kbd>C</kbd>.</li>
</ol></div>`,
        },
        {
          id: 'fixing-notes',
          title: 'Corregir la nota que acabes d’escriure',
          html: `<p>Després d’escriure una nota el cursor avança, però aquestes tecles continuen canviant la nota que acabes d’escriure, així que no cal tornar enrere:</p>
<table class="ug-keys">
<tr><td><kbd>↑</kbd> <kbd>↓</kbd></td><td>Pujar-la o baixar-la un grau de l’escala</td></tr>
<tr><td><kbd>⇧</kbd><kbd>↑</kbd> <kbd>⇧</kbd><kbd>↓</kbd></td><td>Pujar-la o baixar-la un semitò</td></tr>
<tr><td><kbd>⌘</kbd><kbd>↑</kbd> <kbd>⌘</kbd><kbd>↓</kbd></td><td>Pujar-la o baixar-la una octava</td></tr>
<tr><td><kbd>+</kbd> <kbd>-</kbd> <kbd>=</kbd></td><td>Sostingut, bemoll, becaire</td></tr>
<tr><td><kbd>J</kbd></td><td>Canviar-ne l’escriptura enharmònica (do♯ ↔ re♭)</td></tr>
<tr><td><kbd>⌥</kbd> + lletra</td><td>Afegir una articulació (consulta <a href="#articulations">Articulacions</a>)</td></tr>
</table>
<p>Tan bon punt fas clic en un altre lloc o mous el cursor, aquestes tecles tornen a actuar sobre el que estigui seleccionat.</p>`,
        },
        {
          id: 'chords',
          title: 'Acords i intervals',
          html: `<ul>
<li><strong>Afegir una nota a un acord:</strong> mantén <kbd>⇧</kbd> i escriu una lletra. La nota s’apila per sobre de la nota més aguda de l’acord que acabes d’escriure.</li>
<li><strong>Afegir un interval:</strong> prem <kbd>⌥</kbd> i un número del <kbd>2</kbd> al <kbd>9</kbd> per afegir aquest interval per sobre de la nota més aguda —<kbd>⌥</kbd><kbd>3</kbd> una tercera, <kbd>⌥</kbd><kbd>5</kbd> una quinta—, escrit segons la tonalitat.</li>
<li><strong>Amb el ratolí:</strong> fes clic just per sobre o per sota de la nota que acabes d’escriure per afegir-hi aquella altura.</li>
</ul>
<div class="ug-usecase"><p class="ug-usecase-title">Exemple: la progressió do major – fa major – sol major en blanques</p>
<ol>
<li>Selecciona el primer silenci i prem <kbd>2</kbd>.</li>
<li>Escriu <kbd>C</kbd> i després <kbd>⌥</kbd><kbd>3</kbd> i un altre cop <kbd>⌥</kbd><kbd>3</kbd>: do, mi i sol.</li>
<li>Escriu <kbd>F</kbd> i després <kbd>⇧</kbd><kbd>A</kbd> <kbd>⇧</kbd><kbd>C</kbd>: fa, la i do.</li>
<li>Escriu <kbd>G</kbd> i després <kbd>⌥</kbd><kbd>3</kbd> <kbd>⌥</kbd><kbd>3</kbd>.</li>
</ol></div>`,
        },
        {
          id: 'mouse-entry',
          title: 'Escriure notes amb el ratolí',
          html: `<ol>
<li>Fes clic a un silenci per posar-hi el cursor.</li>
<li>Mou el ratolí per sobre del pentagrama: una nota verda de previsualització mostra l’altura i la durada que obtindràs.</li>
<li>Fes clic per posar la nota. El cursor avança, i el clic següent posa la nota següent.</li>
</ol>
<p>El primer clic en un silenci que no tens seleccionat només el selecciona; així pots seleccionar silencis sense canviar-los. Un cop escrius notes seguides, és un clic per nota.</p>
<p>Per canviar després l’altura d’una nota, arrossega-la amunt o avall.</p>`,
        },
        {
          id: 'long-notes',
          title: 'Notes que travessen la barra de compàs i lligadures',
          html: `<p>Si una nota és més llarga que el que queda del compàs, es divideix a la barra i es lliga automàticament: una blanca escrita a l’últim temps d’un compàs de 4/4 esdevé una negra lligada a una altra negra. Per lligar tu mateix dues notes de la mateixa altura, selecciona la primera i prem <kbd>,</kbd> (coma).</p>`,
        },
        {
          id: 'insert-mode',
          title: 'Sobreescriure i inserir',
          html: `<p>Normalment una nota nova substitueix el que hi ha sota el cursor. En mode <em>inserció</em>, en canvi, empeny la música que ve després. Quan el mode inserció és actiu, apareix una etiqueta taronja <strong>INS</strong> a sobre del cursor.</p>`,
        },
        {
          id: 'midi-entry',
          title: 'Fer servir un teclat MIDI',
          html: `<p>Connecta un teclat MIDI i fes clic al botó <em>Entrada MIDI</em> de baix de la barra lateral (funció Premium). Després toca les notes o els acords d’un en un: cadascun s’escriu amb la durada triada i el cursor avança, igual que en escriure. Les tecles que prems alhora formen un sol acord. Canvia la durada amb les tecles numèriques entre notes i fes servir les fletxes per corregir una nota just després de tocar-la.</p>`,
        },
        {
          id: 'other-input',
          title: 'Altres maneres d’introduir música',
          html: `<ul>
<li><strong>Teclat en pantalla:</strong> <em>Mostra el teclat</em>, a baix de la barra lateral, obre un piano. Fer clic a una tecla fixa l’altura de les notes seleccionades.</li>
<li><strong>Del taral·leig a la partitura:</strong> selecciona la nota on vols començar, fes clic a <em>Del taral·leig a la partitura</em> i canta o taral·leja; la melodia s’escriu a la partitura.</li>
<li><strong>Transcriu MIDI:</strong> toca en temps real amb un teclat MIDI i ScoreLabs ho escriu, des del començament o des d’un compàs triat.</li>
<li><strong>Harmonitzador amb IA:</strong> selecciona els compassos d’una melodia i deixa que la IA hi escrigui a sota el contralt, el tenor i el baix (a <em>Funcions d’IA</em>).</li>
<li><strong>Importar:</strong> <kbd>⌘</kbd><kbd>O</kbd> obre un fitxer MusicXML.</li>
</ul>`,
        },
      ],
    },
    {
      id: 'rhythm',
      title: 'Ritme, grups irregulars i veus',
      sections: [
        {
          id: 'durations',
          title: 'Canviar durades',
          html: `<p>Selecciona notes i prem una tecla numèrica per donar-los una durada nova, o fes servir <kbd>[</kbd> per dividir-la i <kbd>]</kbd> per doblar-la. <kbd>.</kbd> activa o desactiva el puntet. El panell d’edició té els mateixos botons. Quan una nota s’allarga, agafa el temps del que ve després; si no hi cap al compàs, un missatge t’ho diu.</p>
<p><em>Reagrupa el ritme per mostrar la pulsació</em> (a la pestanya <em>Compassos</em>) reescriu el ritme dels compassos seleccionats perquè es vegin els temps, dividint i lligant notes on cal.</p>`,
        },
        {
          id: 'tuplets',
          title: 'Grups irregulars',
          html: `<p>Selecciona una nota o un silenci i prem <kbd>⌥</kbd><kbd>⌘</kbd> amb un número: <kbd>⌥</kbd><kbd>⌘</kbd><kbd>3</kbd> fa un treset, <kbd>⌥</kbd><kbd>⌘</kbd><kbd>5</kbd> un cinquet, i així fins al 9. El grup ocupa la durada de la nota seleccionada, i l’escriptura continua amb el valor de nota del grup, de manera que pots escriure’n les notes de seguida. La pestanya <em>Nota</em> té botons de treset, cinquet i setet, i una proporció personalitzada per a qualsevol altre grup.</p>
<div class="ug-usecase"><p class="ug-usecase-title">Exemple: un compàs de tresets de negra en 4/4</p>
<ol>
<li>Selecciona el primer silenci i prem <kbd>2</kbd> per a una blanca, perquè el grup ocupi dos temps.</li>
<li>Prem <kbd>⌥</kbd><kbd>⌘</kbd><kbd>3</kbd> i escriu tres notes.</li>
<li>Repeteix-ho per a la segona meitat del compàs.</li>
</ol></div>`,
        },
        {
          id: 'grace-cue',
          title: 'Notes d’adorn i notes guia',
          html: `<p>A la pestanya <em>Nota</em>, les eines <em>Nota d’adorn</em> i <em>Nota guia</em> fan que les notes següents que escriguis siguin notes d’adorn (amb barra o sense) o petites notes guia.</p>`,
        },
        {
          id: 'voices',
          title: 'Dues veus en un pentagrama',
          html: `<p>Cada pentagrama pot tenir dues veus independents, per exemple soprano i contralt en un mateix pentagrama. Tria <em>Veu 1</em> o <em>Veu 2</em> a la pestanya <em>Nota</em> abans d’escriure les notes. <kbd>⌥</kbd><kbd>↑</kbd> i <kbd>⌥</kbd><kbd>↓</kbd> mouen la selecció entre les veus d’un compàs i després entre pentagrames, així arribes a totes les línies sense el ratolí.</p>`,
        },
        {
          id: 'ties-slurs',
          title: 'Lligadures de prolongació i d’expressió',
          html: `<p>Selecciona una nota i prem <kbd>,</kbd> per lligar-la (lligadura de prolongació) a la nota següent de la mateixa altura, o <kbd>S</kbd> per a una lligadura d’expressió. Per a una lligadura d’expressió sobre diverses notes, selecciona-les totes primer. Després pots estirar-la arrossegant-ne els extrems.</p>`,
        },
      ],
    },
    {
      id: 'selecting',
      title: 'Seleccionar i moure’s per la partitura',
      sections: [
        {
          id: 'selecting-mouse',
          title: 'Seleccionar amb el ratolí',
          html: `<table class="ug-keys">
<tr><td>Clic</td><td>Selecciona una nota, un silenci o una marca</td></tr>
<tr><td>Clic en una part buida d’un pentagrama</td><td>Selecciona tot el compàs</td></tr>
<tr><td><kbd>⇧</kbd> + clic</td><td>Selecciona tot des de la selecció actual fins allà</td></tr>
<tr><td><kbd>⌘</kbd> + clic</td><td>Afegeix una nota a la selecció, o la treu</td></tr>
<tr><td>Arrossegar sobre la pàgina</td><td>Selecciona tot el que hi ha dins del requadre</td></tr>
</table>`,
        },
        {
          id: 'selecting-keyboard',
          title: 'Seleccionar amb el teclat',
          html: `<table class="ug-keys">
<tr><td><kbd>←</kbd> <kbd>→</kbd></td><td>Nota anterior o següent</td></tr>
<tr><td><kbd>⇧</kbd><kbd>←</kbd> <kbd>⇧</kbd><kbd>→</kbd></td><td>Amplia o redueix la selecció una nota</td></tr>
<tr><td><kbd>⇧</kbd><kbd>⌘</kbd><kbd>←</kbd> <kbd>⇧</kbd><kbd>⌘</kbd><kbd>→</kbd></td><td>Amplia la selecció fins a la vora del compàs i després compàs a compàs</td></tr>
<tr><td><kbd>⌘</kbd><kbd>A</kbd></td><td>Selecciona-ho tot</td></tr>
<tr><td><kbd>⇧</kbd><kbd>⌘</kbd><kbd>A</kbd></td><td>Selecciona similars (consulta més avall)</td></tr>
<tr><td><kbd>Esc</kbd></td><td>Treu la selecció</td></tr>
</table>`,
        },
        {
          id: 'navigation',
          title: 'Saltar per la partitura',
          html: `<table class="ug-keys">
<tr><td><kbd>⌘</kbd><kbd>←</kbd> <kbd>⌘</kbd><kbd>→</kbd></td><td>Inici del compàs anterior o següent</td></tr>
<tr><td><kbd>⌘</kbd><kbd>Inici</kbd> <kbd>⌘</kbd><kbd>Fi</kbd></td><td>Inici o final de la partitura</td></tr>
<tr><td><kbd>⌥</kbd><kbd>⌘</kbd><kbd>G</kbd></td><td>Ves al compàs: escriu un número de compàs i prem Retorn</td></tr>
<tr><td><kbd>⌥</kbd><kbd>↑</kbd> <kbd>⌥</kbd><kbd>↓</kbd></td><td>La veu o el pentagrama de dalt o de baix</td></tr>
</table>
<p>Funcionen fins i tot sense res seleccionat, i la partitura es desplaça per seguir-te. <em>Ves al compàs</em> fa servir els números de compàs impresos a la partitura, així que un compàs d’anacrusi compta tal com el veus.</p>`,
        },
        {
          id: 'select-similar',
          title: 'Seleccionar similars i filtres de selecció',
          html: `<p><kbd>⇧</kbd><kbd>⌘</kbd><kbd>A</kbd> selecciona totes les notes del pentagrama si hi ha una nota seleccionada, o tots els silencis si hi ha un silenci seleccionat. Torna-la a prémer per ampliar-ho a tota la partitura.</p>
<p>Els filtres d'<em>Edició → Filtra la selecció</em> redueixen el que està seleccionat: <em>Conserva la veu 1</em> (<kbd>⇧</kbd><kbd>⌥</kbd><kbd>⌘</kbd><kbd>1</kbd>), <em>Conserva la veu 2</em> (<kbd>⇧</kbd><kbd>⌥</kbd><kbd>⌘</kbd><kbd>2</kbd>) i <em>Només notes</em>.</p>
<div class="ug-usecase"><p class="ug-usecase-title">Exemple: posar staccato a totes les notes d’una melodia, però no als silencis</p>
<ol>
<li>Fes clic al primer compàs de la melodia i <kbd>⇧</kbd> + clic a l’últim.</li>
<li>Tria <em>Edició → Filtra la selecció → Només notes</em>.</li>
<li>Prem <kbd>⌥</kbd><kbd>S</kbd>.</li>
</ol></div>`,
        },
      ],
    },
    {
      id: 'editing',
      title: 'Editar la música',
      sections: [
        {
          id: 'copy-paste',
          title: 'Copiar, retallar, enganxar i repetir',
          html: `<p>Selecciona notes o compassos sencers i fes servir <kbd>⌘</kbd><kbd>C</kbd>, <kbd>⌘</kbd><kbd>X</kbd> i <kbd>⌘</kbd><kbd>V</kbd>. Enganxar escriu per sobre de la música a partir de la nota seleccionada. Els compassos copiats com a compassos conserven els canvis de clau, d’armadura i d’indicació de compàs allà on cal.</p>
<p><kbd>R</kbd> repeteix la selecció just després d’ella mateixa: la manera més ràpida d’escriure un patró repetit.</p>`,
        },
        {
          id: 'deleting',
          title: 'Esborrar',
          html: `<ul>
<li><kbd>Supr</kbd> o <kbd>⌫</kbd> converteix les notes seleccionades en silencis i manté el ritme del compàs.</li>
<li>Amb compassos sencers seleccionats, <kbd>Supr</kbd> els elimina de la partitura.</li>
<li><kbd>⌘</kbd><kbd>⌫</kbd> <em>esborra i tanca el buit</em>: les notes seleccionades desapareixen, la resta del compàs recula i uns silencis omplen el final del compàs.</li>
</ul>`,
        },
        {
          id: 'paste-variants',
          title: 'Enganxar a la meitat o al doble de durada, i intercanviar amb el porta-retalls',
          html: `<p>Les altres maneres d’enganxar són a <em>Edició → Altres maneres d’enganxar</em>:</p>
<ul>
<li><strong>Enganxa a la meitat de durada</strong> (<kbd>⌥</kbd><kbd>⌘</kbd><kbd>V</kbd>) enganxa el porta-retalls amb cada nota i silenci a la meitat de la seva durada: les corxeres es tornen semicorxeres.</li>
<li><strong>Enganxa al doble de durada</strong> (<kbd>⇧</kbd><kbd>⌥</kbd><kbd>⌘</kbd><kbd>V</kbd>) l’enganxa al doble: les corxeres es tornen negres. Les notes que travessen una barra de compàs es lliguen.</li>
<li><strong>Intercanvia amb el porta-retalls</strong> (<kbd>⇧</kbd><kbd>⌘</kbd><kbd>X</kbd>) enganxa sobre la selecció i posa al porta-retalls el que ha substituït.</li>
</ul>
<div class="ug-usecase"><p class="ug-usecase-title">Exemple: recuperar un tema per augmentació</p>
<ol>
<li>Selecciona els compassos del tema i prem <kbd>⌘</kbd><kbd>C</kbd>.</li>
<li>Selecciona la primera nota del compàs on ha de tornar.</li>
<li>Prem <kbd>⇧</kbd><kbd>⌥</kbd><kbd>⌘</kbd><kbd>V</kbd>: el tema torna el doble de lent.</li>
</ol></div>
<div class="ug-usecase"><p class="ug-usecase-title">Exemple: intercanviar dues frases de la mateixa durada</p>
<ol>
<li>Selecciona la frase A i retalla-la amb <kbd>⌘</kbd><kbd>X</kbd>.</li>
<li>Selecciona l’inici de la frase B i prem <kbd>⇧</kbd><kbd>⌘</kbd><kbd>X</kbd>. Ara A és on era B, i B és al porta-retalls.</li>
<li>Selecciona on començava A i enganxa amb <kbd>⌘</kbd><kbd>V</kbd>.</li>
</ol></div>`,
        },
        {
          id: 'transposing',
          title: 'Transportar',
          html: `<ul>
<li>Amb notes seleccionades, <kbd>↑</kbd> i <kbd>↓</kbd> les mouen un grau de l’escala, <kbd>⇧</kbd><kbd>↑</kbd> <kbd>⇧</kbd><kbd>↓</kbd> un semitò i <kbd>⌘</kbd><kbd>↑</kbd> <kbd>⌘</kbd><kbd>↓</kbd> una octava.</li>
<li><em>Transporta</em> (a la pestanya <em>Partitura</em> o al panell d’edició) mou la música el nombre de semitons que vulguis. Amb música seleccionada ofereix <em>Selecció</em> o <em>Tota la partitura</em>; transportar una selecció manté l’armadura i mou els xifrats d’acord amb les notes. Transportar tota la partitura també en canvia la tonalitat.</li>
<li><em>En do</em>, a la pestanya <em>Partitura</em>, alterna els instruments transpositors entre l’altura escrita i el so real.</li>
</ul>`,
        },
        {
          id: 'undo',
          title: 'Desfer i refer',
          html: `<p><kbd>⌘</kbd><kbd>Z</kbd> desfà i <kbd>⇧</kbd><kbd>⌘</kbd><kbd>Z</kbd> (o <kbd>⌘</kbd><kbd>Y</kbd>) refà. Després de desfer, el cursor torna al punt que ha canviat, i pots continuar escrivint des d’allà.</p>`,
        },
        {
          id: 'cross-staff',
          title: 'Notes entre pentagrames',
          html: `<p>En un pentagrama de piano, <kbd>⇧</kbd><kbd>⌘</kbd><kbd>↑</kbd> i <kbd>⇧</kbd><kbd>⌘</kbd><kbd>↓</kbd> mouen les notes seleccionades al pentagrama de dalt o de baix sense canviar-les de veu, útil per a passatges repartits entre les mans. <kbd>⇧</kbd><kbd>⌘</kbd><kbd>⌫</kbd> les torna al seu lloc.</p>`,
        },
      ],
    },
    {
      id: 'structure',
      title: 'Compassos, armadures i forma',
      sections: [
        {
          id: 'bars',
          title: 'Afegir i eliminar compassos',
          html: `<p>La pestanya <em>Compassos</em> afegeix un compàs abans o després de la selecció, o elimina els compassos seleccionats. Mentre escrius gairebé no cal: escriure més enllà de l’últim compàs n’afegeix de nous automàticament.</p>`,
        },
        {
          id: 'signatures',
          title: 'Indicacions de compàs, armadures, claus i tempo',
          html: `<ul>
<li><kbd>⌘</kbd><kbd>M</kbd> canvia la indicació de compàs i <kbd>⌘</kbd><kbd>K</kbd> l’armadura a partir del compàs seleccionat.</li>
<li>Les claus, les indicacions de tempo, el compàs d’anacrusi i els compassos sense indicació de compàs són a la pestanya <em>Compassos</em>.</li>
<li>Fes clic a la indicació de tempo de dalt de la partitura, o al títol, per editar-los.</li>
</ul>`,
        },
        {
          id: 'repeats',
          title: 'Repeticions, finals i barres de compàs',
          html: `<p>La pestanya <em>Compassos</em> té repeticions d’inici i de final (amb nombre de vegades), primera, segona i tercera casella, <em>D.C.</em>, <em>D.S.</em>, segno, coda i <em>Fine</em>, i també barres dobles, finals, discontínues i d’altres. La reproducció segueix les repeticions.</p>`,
        },
        {
          id: 'breaks',
          title: 'Salts de sistema i de pàgina',
          html: `<p>Selecciona un compàs i prem <kbd>Retorn</kbd> per començar un sistema nou després d’ell, o <kbd>⌘</kbd><kbd>Retorn</kbd> per començar una pàgina nova. Torna a prémer les mateixes tecles per treure el salt.</p>`,
        },
        {
          id: 'movements',
          title: 'Moviments',
          html: `<p>Un <em>Salt de moviment</em> (a <em>Compassos → Salts</em>) comença un moviment nou al compàs seleccionat, amb el seu número, títol, tempo, armadura i indicació de compàs, i opcionalment una pàgina nova. En una partitura amb diversos moviments, el <em>Panell de moviments</em> de la dreta els llista: fes clic en un per anar-hi, arrossega’ls per reordenar-los o amaga un moviment en què no treballes.</p>
<div class="ug-usecase"><p class="ug-usecase-title">Exemple: una sonatina en tres moviments</p>
<ol>
<li>Escriu el primer moviment.</li>
<li>Selecciona el compàs posterior al seu últim compàs i tria <em>Salt de moviment</em>. Dona-li el número II i el títol «Andante».</li>
<li>Fixa la nova armadura i la nova indicació de compàs amb <kbd>⌘</kbd><kbd>K</kbd> i <kbd>⌘</kbd><kbd>M</kbd>; només afecten aquest moviment.</li>
<li>Repeteix-ho per al tercer moviment i fes servir el Panell de moviments per passar d’un a l’altre.</li>
</ol></div>`,
        },
      ],
    },
    {
      id: 'markings',
      title: 'Articulacions, matisos i línies',
      sections: [
        {
          id: 'articulations',
          title: 'Articulacions',
          html: `<p>Selecciona notes i prem:</p>
<table class="ug-keys">
<tr><td><kbd>⌥</kbd><kbd>S</kbd></td><td>Staccato</td></tr>
<tr><td><kbd>⌥</kbd><kbd>A</kbd></td><td>Accent</td></tr>
<tr><td><kbd>⌥</kbd><kbd>T</kbd></td><td>Tenuto</td></tr>
<tr><td><kbd>⌥</kbd><kbd>F</kbd></td><td>Calderó</td></tr>
<tr><td><kbd>⌥</kbd><kbd>M</kbd></td><td>Marcato <em>(notació completa)</em></td></tr>
<tr><td><kbd>⌥</kbd><kbd>I</kbd></td><td>Staccatissimo <em>(notació completa)</em></td></tr>
</table>
<p>Torna a prémer la mateixa drecera per treure-la. Les pestanyes <em>Nota</em> i <em>Expressió</em> tenen el joc complet, amb cesures, respiracions i articulacions de jazz.</p>`,
        },
        {
          id: 'dynamics-hairpins',
          title: 'Matisos i reguladors',
          html: `<p>La pestanya <em>Expressió</em> té matisos de <em>ppp</em> a <em>fff</em>, <em>sfz</em> i <em>fp</em>, i reguladors de crescendo i diminuendo (o les seves formes escrites, <em>cresc.</em> i <em>dim.</em>). Selecciona les notes que ha d’abastar un regulador abans de triar-lo. La reproducció respecta els matisos.</p>`,
        },
        {
          id: 'ornaments-techniques',
          title: 'Ornaments, arcades i tècniques',
          html: `<p>Amb la notació completa visible, la pestanya <em>Ornaments</em> afegeix trinats (<kbd>⌥</kbd><kbd>R</kbd>), mordents (<kbd>⌥</kbd><kbd>O</kbd>), grupets (<kbd>⌥</kbd><kbd>U</kbd>) i trèmolos, i arcades avall i amunt (<kbd>⌥</kbd><kbd>V</kbd>, <kbd>⇧</kbd><kbd>⌥</kbd><kbd>V</kbd>). Les tècniques d’interpretació com <em>pizz.</em>, <em>arco</em> i <em>con sord.</em> són a la pestanya <em>Text</em>.</p>`,
        },
        {
          id: 'lines',
          title: 'Línies: pedal, octava, glissando i més',
          html: `<p>La pestanya <em>Línies</em> afegeix pedal de ressonància i altres pedals de piano, línies de 8va i 8vb, línies de trinat, glissandos, arpegis i trèmolos entre notes. Selecciona primer les notes que ha de cobrir la línia. Arrossega els extrems d’una línia seleccionada per estirar-la.</p>`,
        },
        {
          id: 'engraving',
          title: 'Caps de nota, pliques, barres i colors',
          html: `<p>La pestanya <em>Gravat</em> canvia l’aspecte de les notes sense canviar com sonen: formes de cap de nota, direcció de les pliques, barrat (unir les barres o trencar-les), opcions del pentagrama i colors de nota, útils per ensenyar. Les alteracions de cortesia i entre parèntesis són a la pestanya <em>Nota</em>.</p>`,
        },
      ],
    },
    {
      id: 'text',
      title: 'Text, lletra i xifrats d’acord',
      sections: [
        {
          id: 'lyrics',
          title: 'Lletra',
          html: `<p>Selecciona la primera nota i prem <kbd>⌘</kbd><kbd>L</kbd> (o tria <em>Lletra</em> a la pestanya <em>Text</em>). Escriu una síl·laba i després:</p>
<table class="ug-keys">
<tr><td><kbd>Espai</kbd></td><td>Nota següent</td></tr>
<tr><td><kbd>-</kbd></td><td>Guionet cap a la síl·laba següent, i nota següent</td></tr>
<tr><td><kbd>Retorn</kbd></td><td>Comença una altra estrofa sota la mateixa nota</td></tr>
<tr><td><kbd>Esc</kbd></td><td>Deixa d’escriure lletra</td></tr>
</table>`,
        },
        {
          id: 'chord-symbols',
          title: 'Xifrats d’acord',
          html: `<p>Selecciona la nota on va el primer acord i prem <kbd>⇧</kbd><kbd>⌘</kbd><kbd>K</kbd> (o tria <em>Xifrat d’acord</em> a la pestanya <em>Text</em>). S’obre un requadre damunt del pentagrama. Escriu l’acord —<em>C</em>, <em>Am7</em>, <em>F/A</em>, <em>Bb7sus4</em>, o amb els noms de nota que facis servir— i després:</p>
<table class="ug-keys">
<tr><td><kbd>Espai</kbd></td><td>Nota o temps següent (<kbd>⇧</kbd><kbd>Espai</kbd> torna enrere)</td></tr>
<tr><td><kbd>Tab</kbd></td><td>Inici del compàs següent (<kbd>⇧</kbd><kbd>Tab</kbd> torna enrere)</td></tr>
<tr><td><kbd>Retorn</kbd></td><td>Acaba</td></tr>
<tr><td><kbd>Esc</kbd></td><td>Surt sense desar l’acord que estàs escrivint</td></tr>
</table>
<p>Quan transposes una selecció, els seus xifrats d’acord es mouen amb ella. Fes clic en un xifrat existent per editar-lo.</p>
<div class="ug-usecase"><p class="ug-usecase-title">Exemple: una partitura de melodia i acords</p>
<ol>
<li>Escriu la melodia.</li>
<li>Selecciona’n la primera nota i prem <kbd>⇧</kbd><kbd>⌘</kbd><kbd>K</kbd>.</li>
<li>Escriu <em>C</em>, <kbd>Tab</kbd>, <em>Am</em>, <kbd>Tab</kbd>, <em>F</em>, <kbd>Espai</kbd>, <em>G7</em>, <kbd>Retorn</kbd>: un acord per compàs, i dos al tercer.</li>
</ol></div>`,
        },
        {
          id: 'other-text',
          title: 'Text de pentagrama, lletres d’assaig i anàlisi',
          html: `<p>La pestanya <em>Text</em> també té text de pentagrama (per a un pentagrama), text de sistema (per a tots), lletres d’assaig, digitacions i marques d’anàlisi: xifrat romà, baix xifrat i baquetejat.</p>`,
        },
        {
          id: 'chord-charts',
          title: 'Quadres d’acords',
          html: `<p>En una partitura de tipus quadre d’acords, selecciona un compàs i escriu directament l’acord; <kbd>Retorn</kbd> passa al compàs següent, així que pots escriure tot el quadre d’una tirada.</p>`,
        },
      ],
    },
    {
      id: 'guitar',
      title: 'Guitarra i tabulatura',
      sections: [
        {
          id: 'tablature',
          title: 'Escriure tabulatura',
          html: `<p>En un pentagrama de tabulatura, les tecles numèriques escriuen números de trast:</p>
<table class="ug-keys">
<tr><td><kbd>0</kbd>–<kbd>9</kbd></td><td>Número de trast a la corda actual (escriu dues xifres de pressa per als trasts per sobre del 9)</td></tr>
<tr><td><kbd>⌘</kbd><kbd>↑</kbd> <kbd>⌘</kbd><kbd>↓</kbd></td><td>Passa la nota a la corda del costat mantenint l’altura</td></tr>
<tr><td><kbd>⇧</kbd> + número</td><td>Durada (com fan els números sols en un pentagrama normal)</td></tr>
<tr><td><kbd>;</kbd></td><td>Silenci</td></tr>
</table>
<p>La pestanya <em>Guitarra</em> té lligats ascendents i descendents, bends, slides, palm mute i harmònics.</p>`,
        },
      ],
    },
    {
      id: 'percussion',
      title: 'Percussió',
      sections: [
        {
          id: 'drum-entry',
          title: 'Escriure bateria',
          html: `<p>En un pentagrama de bateria, les tecles de lletra anomenen tambors en lloc d’alçades, i cada tambor s’escriu a la seva línia, amb el seu cap de nota:</p>
<table class="ug-keys">
<tr><td><kbd>A</kbd></td><td>Charles</td></tr>
<tr><td><kbd>B</kbd></td><td>Bombo</td></tr>
<tr><td><kbd>C</kbd></td><td>Crash</td></tr>
<tr><td><kbd>D</kbd></td><td>Caixa</td></tr>
<tr><td><kbd>E</kbd></td><td>Ride</td></tr>
<tr><td><kbd>F</kbd></td><td>Timbal base</td></tr>
<tr><td><kbd>G</kbd></td><td>Timbal agut</td></tr>
<tr><td><kbd>⇧</kbd> + lletra</td><td>Afegeix aquest tambor al temps que acabes d’escriure (charles i bombo alhora)</td></tr>
<tr><td><kbd>↑</kbd> <kbd>↓</kbd></td><td>Canvia el tambor pel següent de la bateria, amunt o avall: caixa a cross-stick, ride a campana del ride, charles a charles obert</td></tr>
</table>
<p>Les mans i els peus s’escriuen en dues veus, com es llegeixen les partitures de bateria: plats, caixa i timbals amb les pliques amunt, el bombo i el charles de peu amb les pliques avall. Escrius el ritme temps a temps i cada tambor va a la seva veu.</p>
<p>Mentre el cursor és en un pentagrama de bateria, apareix una pestanya <em>Bateria</em> sota <em>Nota</em>, amb tots els tambors pel nom. Fes-hi clic per escriure’n un, o <kbd>⇧</kbd>-clic per afegir-lo al temps. Si fas clic al pentagrama, s’escriu el tambor d’aquella línia.</p>
<p>En un instrument d’una sola línia (caixa, triangle, plats…) qualsevol lletra escriu l’instrument.</p>
<p>El bloc de fusta té dos blocs en dues línies: <kbd>C</kbd> escriu el bloc agut a la línia de dalt, <kbd>A</kbd> el greu a la de baix, i <kbd>↑</kbd> <kbd>↓</kbd> canvien d’un a l’altre.</p>
<p>Sota els tambors, la pestanya reuneix el que més fan servir els bateries, amb els mateixos botons que a les altres pestanyes: <em>Cops</em> (accent, marcato, staccato, cop apagat o choke <kbd>+</kbd>, obert <kbd>o</kbd>, nota fantasma entre parèntesis), <em>Redobles</em> (d’un a tres traços de trèmolo i el redoble de pressió, una Z a la plica), <em>Flams i drags</em> (notes d’adorn), <em>Mans i veus</em> i <em>Repeticions i temps</em> (repeticions de compàs i barres). La caixa també té rimshot (cap ratllat), el triangle un cop apagat (amb <kbd>+</kbd>) i el plat suspès la campana.</p>
<p>Els timbales s’escriuen sense armadura, com és habitual: cada alteració s’escriu a la seva nota.</p>
<p>En passar el ratolí pel pentagrama es veu el tambor que escriuria un clic, amb el seu nom. Escriure sobre una nota la substitueix pel tambor, mantenint-ne el ritme; en mode inserció el tambor desplaça el que ve després, a les dues veus.</p>
<p>Una bateria electrònica o un controlador de pads funciona com un teclat MIDI: cada pad escriu el seu tambor, i els pads tocats alhora van al mateix temps.</p>
<p>Activa <em>Imprimeix la llegenda de bateria</em> a la pestanya <em>Bateria</em> per imprimir una llegenda sota el títol: cada tambor que fa servir la partitura, a la seva línia, amb el seu nom.</p>`,
        },
      ],
    },
    {
      id: 'view',
      title: 'Disposició, vista i panells',
      sections: [
        {
          id: 'views',
          title: 'Vistes i zoom',
          html: `<p>La pestanya <em>Partitura</em> alterna entre <em>Vista de pàgina</em> (partitura clàssica), <em>Vista contínua</em> (desplaçament continu) i <em>Concert</em> (dues pàgines una al costat de l’altra, ajustades a la pantalla). Fes zoom amb <kbd>⌘</kbd><kbd>+</kbd> i <kbd>⌘</kbd><kbd>-</kbd>; <kbd>⌘</kbd><kbd>0</kbd> el restableix.</p>`,
        },
        {
          id: 'layout',
          title: 'Instruments, disposició i dades de la partitura',
          html: `<ul>
<li><em>Instruments</em> afegeix, elimina i reordena instruments i agrupa pentagrames amb claudàtors.</li>
<li><em>Disposició de la partitura</em> fixa l’espaiat dels pentagrames i els estils; <em>Configuració de la pàgina</em> fixa la mida del paper i els marges.</li>
<li><em>Portada</em> afegeix una pàgina de títol.</li>
<li><em>Dades de la partitura</em> edita el títol, el compositor, el lletrista i altres dades (o fes clic al títol de la partitura).</li>
</ul>`,
        },
        {
          id: 'panels',
          title: 'Panells',
          html: `<p><em>Edició → Panells</em> té dos interruptors:</p>
<ul>
<li><strong>Panell d’edició</strong> mostra o amaga la barra flotant del costat de la selecció. Totes les seves accions també són al teclat i a la barra lateral.</li>
<li><strong>Panell de moviments</strong> mostra o amaga la llista de moviments de la dreta d’una partitura amb diversos moviments.</li>
</ul>
<p>El navegador recorda la teva elecció.</p>`,
        },
      ],
    },
    {
      id: 'playback-export',
      title: 'Reproducció, desar i exportar',
      sections: [
        {
          id: 'playback',
          title: 'Reproducció',
          html: `<p><kbd>Espai</kbd> reprodueix i atura. La reproducció comença a la selecció, segueix les repeticions i els matisos, i la partitura es desplaça mentre sona. El menú <em>Opcions de reproducció</em>, al costat del botó de reproduir, té el metrònom, la velocitat, el swing, la reverberació i la <em>Taula de mescles</em> (volum, posició estèreo i reverberació per instrument). Els pedals passapàgines poden passar pàgines mentre toques.</p>`,
        },
        {
          id: 'saving-exporting',
          title: 'Desar i exportar',
          html: `<p><kbd>⌘</kbd><kbd>S</kbd> desa la partitura a la teva biblioteca. <em>Exporta la partitura</em>, a la pestanya <em>Partitura</em>, descarrega MusicXML (per obrir-la en altres programes de notació), MIDI, MP3 o PDF. L’exportació a PDF (<kbd>⌘</kbd><kbd>P</kbd>) és una funció Premium.</p>`,
        },
      ],
    },
    {
      id: 'shortcuts',
      title: 'Referència de dreceres de teclat',
      sections: [
        {
          id: 'shortcut-table',
          title: 'Totes les dreceres',
          html: `<table class="ug-keys">
<tr><th colspan="2">Escriure notes</th></tr>
<tr><td><kbd>A</kbd>–<kbd>G</kbd></td><td>Escriure una nota</td></tr>
<tr><td><kbd>⇧</kbd> + <kbd>A</kbd>–<kbd>G</kbd></td><td>Afegir una nota a l’acord</td></tr>
<tr><td><kbd>1</kbd>–<kbd>6</kbd></td><td>De rodona a fusa</td></tr>
<tr><td><kbd>.</kbd></td><td>Puntet</td></tr>
<tr><td><kbd>0</kbd></td><td>Silenci</td></tr>
<tr><td><kbd>+</kbd> <kbd>-</kbd> <kbd>=</kbd></td><td>Sostingut, bemoll, becaire</td></tr>
<tr><td><kbd>J</kbd></td><td>Canvi enharmònic</td></tr>
<tr><td><kbd>⌥</kbd><kbd>2</kbd>–<kbd>9</kbd></td><td>Afegir un interval per sobre</td></tr>
<tr><td><kbd>⌥</kbd><kbd>⌘</kbd><kbd>2</kbd>–<kbd>9</kbd></td><td>Grup irregular</td></tr>
<tr><td><kbd>[</kbd> <kbd>]</kbd></td><td>Dividir o doblar la durada</td></tr>
<tr><td><kbd>,</kbd> / <kbd>S</kbd></td><td>Lligadura de prolongació / d’expressió</td></tr>
<tr><th colspan="2">Altura</th></tr>
<tr><td><kbd>↑</kbd> <kbd>↓</kbd></td><td>Pujar o baixar un grau</td></tr>
<tr><td><kbd>⇧</kbd><kbd>↑</kbd> <kbd>⇧</kbd><kbd>↓</kbd></td><td>Pujar o baixar un semitò</td></tr>
<tr><td><kbd>⌘</kbd><kbd>↑</kbd> <kbd>⌘</kbd><kbd>↓</kbd></td><td>Pujar o baixar una octava</td></tr>
<tr><td><kbd>⇧</kbd><kbd>⌘</kbd><kbd>↑</kbd> <kbd>⇧</kbd><kbd>⌘</kbd><kbd>↓</kbd></td><td>Al pentagrama de dalt o de baix</td></tr>
<tr><th colspan="2">Seleccionar i moure’s</th></tr>
<tr><td><kbd>←</kbd> <kbd>→</kbd></td><td>Nota anterior o següent</td></tr>
<tr><td><kbd>⇧</kbd><kbd>←</kbd> <kbd>⇧</kbd><kbd>→</kbd></td><td>Ampliar la selecció una nota</td></tr>
<tr><td><kbd>⇧</kbd><kbd>⌘</kbd><kbd>←</kbd> <kbd>⇧</kbd><kbd>⌘</kbd><kbd>→</kbd></td><td>Ampliar la selecció un compàs</td></tr>
<tr><td><kbd>⌘</kbd><kbd>←</kbd> <kbd>⌘</kbd><kbd>→</kbd></td><td>Compàs anterior o següent</td></tr>
<tr><td><kbd>⌘</kbd><kbd>Inici</kbd> <kbd>⌘</kbd><kbd>Fi</kbd></td><td>Inici o final de la partitura</td></tr>
<tr><td><kbd>⌥</kbd><kbd>⌘</kbd><kbd>G</kbd></td><td>Anar a un compàs</td></tr>
<tr><td><kbd>⌥</kbd><kbd>↑</kbd> <kbd>⌥</kbd><kbd>↓</kbd></td><td>Veu o pentagrama de dalt o de baix</td></tr>
<tr><td><kbd>⌘</kbd><kbd>A</kbd> / <kbd>⇧</kbd><kbd>⌘</kbd><kbd>A</kbd></td><td>Seleccionar-ho tot / seleccionar similars</td></tr>
<tr><td><kbd>⇧</kbd><kbd>⌥</kbd><kbd>⌘</kbd><kbd>1</kbd> / <kbd>2</kbd></td><td>Conservar només la veu 1 / la veu 2</td></tr>
<tr><td><kbd>Esc</kbd></td><td>Treure la selecció</td></tr>
<tr><th colspan="2">Editar</th></tr>
<tr><td><kbd>⌘</kbd><kbd>C</kbd> <kbd>⌘</kbd><kbd>X</kbd> <kbd>⌘</kbd><kbd>V</kbd></td><td>Copiar, retallar, enganxar</td></tr>
<tr><td><kbd>⌥</kbd><kbd>⌘</kbd><kbd>V</kbd> / <kbd>⇧</kbd><kbd>⌥</kbd><kbd>⌘</kbd><kbd>V</kbd></td><td>Enganxar a meitat / al doble de durada</td></tr>
<tr><td><kbd>⇧</kbd><kbd>⌘</kbd><kbd>X</kbd></td><td>Intercanviar amb el porta-retalls</td></tr>
<tr><td><kbd>R</kbd></td><td>Repetir la selecció</td></tr>
<tr><td><kbd>Supr</kbd></td><td>Esborrar (les notes es tornen silencis; els compassos sencers s’eliminen)</td></tr>
<tr><td><kbd>⌘</kbd><kbd>⌫</kbd></td><td>Esborrar i tancar el buit</td></tr>
<tr><td><kbd>⌘</kbd><kbd>Z</kbd> / <kbd>⇧</kbd><kbd>⌘</kbd><kbd>Z</kbd></td><td>Desfer / refer</td></tr>
<tr><th colspan="2">Partitura</th></tr>
<tr><td><kbd>⌘</kbd><kbd>K</kbd> / <kbd>⌘</kbd><kbd>M</kbd></td><td>Armadura / indicació de compàs</td></tr>
<tr><td><kbd>⌘</kbd><kbd>L</kbd></td><td>Lletra</td></tr>
<tr><td><kbd>⇧</kbd><kbd>⌘</kbd><kbd>K</kbd></td><td>Xifrats d’acord</td></tr>
<tr><td><kbd>Retorn</kbd> / <kbd>⌘</kbd><kbd>Retorn</kbd></td><td>Salt de sistema / salt de pàgina</td></tr>
<tr><td><kbd>Espai</kbd></td><td>Reproduir o aturar</td></tr>
<tr><td><kbd>⌘</kbd><kbd>+</kbd> <kbd>⌘</kbd><kbd>-</kbd> <kbd>⌘</kbd><kbd>0</kbd></td><td>Apropar, allunyar, restablir el zoom</td></tr>
<tr><td><kbd>⌘</kbd><kbd>F</kbd></td><td>Cercar ordres</td></tr>
<tr><td><kbd>?</kbd></td><td>Mostrar totes les dreceres</td></tr>
</table>`,
        },
        {
          id: 'custom-shortcuts',
          title: 'Personalitzar les dreceres',
          html: `<p>Prem <kbd>?</kbd> per obrir la llista de dreceres. Tria un perfil —<em>ScoreLabs</em>, <em>MuseScore</em> o <em>Noteflight</em>— per fer servir les tecles numèriques com en aquests programes, o fes clic a qualsevol drecera i prem tecles noves per canviar-la. Les lletres A–G sempre queden reservades per escriure notes.</p>`,
        },
      ],
    },
  ],
};

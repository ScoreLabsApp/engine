import type { UserGuide } from '../types';

// French: follow documents/i18n/FRENCH_STYLE_GUIDE.md (register, music terms, typography, sources).
// This guide quotes the editor's French labels: keep it in sync with packages/viewer/src/i18n/translations.ts.

export const fr: UserGuide = {
  language: 'fr',
  slug: 'guide-utilisateur',
  title: "Guide d'utilisation de l'éditeur de partitions ScoreLabs",
  description:
    "Tout ce que permet l'éditeur de partitions ScoreLabs — saisir des notes au clavier, à la souris ou en MIDI, sélectionner, modifier, accords, paroles, mise en page et lecture — avec des exemples pas à pas et la liste complète des raccourcis.",
  intro: `<p>Ce guide présente tout ce que vous pouvez faire dans l'éditeur de partitions ScoreLabs : écrire de la musique au clavier de l'ordinateur, à la souris ou avec un clavier MIDI, sélectionner et modifier ce que vous avez écrit, ajouter des paroles et des chiffrages d'accords, soigner la mise en page et écouter le résultat. Chaque chapitre commence par l'essentiel et se termine par des exemples de tâches concrètes.</p>
<p class="ug-tip">Le moyen le plus rapide de trouver une commande est le champ de recherche en haut de la barre latérale (<kbd>⌘</kbd><kbd>F</kbd>). Appuyez sur <kbd>?</kbd> dans l'éditeur pour voir tous les raccourcis clavier.</p>`,
  labels: {
    contents: 'Sommaire',
    search: 'Rechercher dans le guide',
    noResults: 'Rien dans le guide ne correspond.',
    close: 'Fermer',
    openFullPage: 'Ouvrir en pleine page',
    backToTop: 'Haut de page',
  },
  chapters: [
    {
      id: 'getting-started',
      title: 'Premiers pas',
      sections: [
        {
          id: 'the-editor',
          title: "L'éditeur en un coup d'œil",
          html: `<p>Quand une partition est ouverte en modification, l'écran comporte trois parties :</p>
<ul>
<li><strong>La barre latérale</strong>, à gauche, avec un onglet par type d'outil : <em>Partition</em>, <em>Modifier</em>, <em>Mesures</em>, <em>Note</em>, <em>Expression</em>, <em>Ornements</em>, <em>Lignes</em>, <em>Gravure</em> et <em>Texte</em> (plus <em>Guitare</em> quand la partition comporte une portée de tablature). Tout en bas, les boutons de <em>Saisie</em> activent l'entrée MIDI, le clavier à l'écran, les pédales tourne-pages, Fredonner vers la partition et les fonctions d'IA.</li>
<li><strong>La partition</strong> elle-même. Ce que vous sélectionnez est surligné en vert, et une ligne verte clignotante — le curseur — indique où ira la prochaine note.</li>
<li><strong>Le panneau d'édition</strong>, une petite barre flottante qui apparaît à côté de la sélection avec les actions utiles : diviser ou doubler la durée, ajouter un point, transformer une note en silence, lier, lier en legato, supprimer, etc. Vous pouvez la déplacer ou la masquer (voir <a href="#panels">Panneaux</a>).</li>
</ul>
<p>Une nouvelle partition s'ouvre avec le premier silence déjà sélectionné : vous pouvez saisir des notes tout de suite.</p>`,
        },
        {
          id: 'basic-and-all-notation',
          title: 'Notation de base et complète',
          html: `<p>La barre latérale démarre en mode <em>Base</em>, qui affiche la notation dont la plupart des partitions ont besoin. Activez <em>Afficher toute la notation</em> en bas de la barre latérale pour voir le reste : valeurs très brèves (quadruples croches et plus courtes), doubles dièses et doubles bémols, ornements, coups d'archet et articulations plus rares. Certains raccourcis de ce guide ne fonctionnent qu'avec la notation complète ; ils sont signalés par <em>(notation complète)</em>.</p>`,
        },
        {
          id: 'finding-commands',
          title: 'Trouver n’importe quelle commande',
          html: `<ul>
<li><strong>Recherche :</strong> appuyez sur <kbd>⌘</kbd><kbd>F</kbd> (ou cliquez sur le champ de recherche en haut de la barre latérale) et tapez ce que vous cherchez — « staccato », « aller à la mesure », « transposer ». Cliquez sur un résultat pour l'utiliser.</li>
<li><strong>Liste des raccourcis :</strong> appuyez sur <kbd>?</kbd> pour voir tous les raccourcis clavier, regroupés par type. Vous pouvez les y modifier (voir <a href="#custom-shortcuts">Personnaliser les raccourcis</a>).</li>
<li><strong>Infobulles :</strong> survolez un bouton pour voir son nom et son raccourci.</li>
</ul>`,
        },
        {
          id: 'keys-in-this-guide',
          title: 'Comment les touches sont notées dans ce guide',
          html: `<p>Les raccourcis sont notés avec les symboles du Mac : <kbd>⌘</kbd> Commande, <kbd>⌥</kbd> Option, <kbd>⇧</kbd> Maj. Sous Windows et Linux, utilisez <kbd>Ctrl</kbd> à la place de <kbd>⌘</kbd> et <kbd>Alt</kbd> à la place de <kbd>⌥</kbd>. Les touches pressées ensemble sont côte à côte : <kbd>⇧</kbd><kbd>⌘</kbd><kbd>A</kbd> signifie maintenir Maj et Commande et appuyer sur A.</p>`,
        },
      ],
    },
    {
      id: 'entering-notes',
      title: 'Saisir des notes',
      sections: [
        {
          id: 'keyboard-entry',
          title: 'Saisir des notes au clavier',
          html: `<p>Taper est le moyen le plus rapide d'écrire de la musique. La note va dans le silence sélectionné :</p>
<ol>
<li>Sélectionnez un silence — cliquez dessus ou utilisez les flèches.</li>
<li>Choisissez une durée avec les touches numériques : <kbd>1</kbd> ronde, <kbd>2</kbd> blanche, <kbd>3</kbd> noire, <kbd>4</kbd> croche, <kbd>5</kbd> double croche, <kbd>6</kbd> triple croche. Appuyez sur <kbd>.</kbd> pour ajouter un point.</li>
<li>Tapez les noms de notes de <kbd>A</kbd> à <kbd>G</kbd> (A = la, B = si, C = do, D = ré, E = mi, F = fa, G = sol). Chaque note est saisie avec la durée choisie et le curseur passe au temps suivant : vous pouvez continuer à taper.</li>
</ol>
<p>La durée reste choisie jusqu'à ce que vous la changiez, comme un stylo avec lequel on continue d'écrire. Chaque lettre tombe à l'octave la plus proche de la note précédente : une gamme tapée vers le haut continue de monter. Les lettres suivent l'armure : en sol majeur, <kbd>F</kbd> donne fa dièse.</p>
<p>Appuyez sur <kbd>0</kbd> pour saisir un silence au lieu d'une note. Si vous tapez au-delà de la dernière mesure, une nouvelle mesure est ajoutée automatiquement.</p>
<div class="ug-usecase"><p class="ug-usecase-title">Exemple : saisir le début d'« Ah ! vous dirai-je, maman »</p>
<ol>
<li>Cliquez sur le premier silence de la partition et appuyez sur <kbd>3</kbd> pour des noires.</li>
<li>Tapez <kbd>C</kbd> <kbd>C</kbd> <kbd>G</kbd> <kbd>G</kbd> <kbd>A</kbd> <kbd>A</kbd>.</li>
<li>Appuyez sur <kbd>2</kbd> pour une blanche et tapez <kbd>G</kbd>.</li>
<li>Appuyez à nouveau sur <kbd>3</kbd> et continuez avec <kbd>F</kbd> <kbd>F</kbd> <kbd>E</kbd> <kbd>E</kbd> <kbd>D</kbd> <kbd>D</kbd>, puis <kbd>2</kbd> <kbd>C</kbd>.</li>
</ol></div>`,
        },
        {
          id: 'fixing-notes',
          title: 'Corriger la note que vous venez de taper',
          html: `<p>Après la saisie d'une note, le curseur avance — mais les touches ci-dessous modifient encore la note que vous venez de taper, sans avoir à revenir en arrière :</p>
<table class="ug-keys">
<tr><td><kbd>↑</kbd> <kbd>↓</kbd></td><td>La monter ou la descendre d'un degré de la gamme</td></tr>
<tr><td><kbd>⇧</kbd><kbd>↑</kbd> <kbd>⇧</kbd><kbd>↓</kbd></td><td>La monter ou la descendre d'un demi-ton</td></tr>
<tr><td><kbd>⌘</kbd><kbd>↑</kbd> <kbd>⌘</kbd><kbd>↓</kbd></td><td>La monter ou la descendre d'une octave</td></tr>
<tr><td><kbd>+</kbd> <kbd>-</kbd> <kbd>=</kbd></td><td>Dièse, bémol, bécarre</td></tr>
<tr><td><kbd>J</kbd></td><td>Changer son écriture enharmonique (do♯ ↔ ré♭)</td></tr>
<tr><td><kbd>⌥</kbd> + lettre</td><td>Ajouter une articulation (voir <a href="#articulations">Articulations</a>)</td></tr>
</table>
<p>Dès que vous cliquez ailleurs ou déplacez le curseur, ces touches agissent à nouveau sur la sélection.</p>`,
        },
        {
          id: 'chords',
          title: 'Accords et intervalles',
          html: `<ul>
<li><strong>Ajouter une note à un accord :</strong> maintenez <kbd>⇧</kbd> et tapez une lettre. La note s'empile au-dessus de la note la plus aiguë de l'accord que vous venez de saisir.</li>
<li><strong>Ajouter un intervalle :</strong> appuyez sur <kbd>⌥</kbd> et un chiffre de <kbd>2</kbd> à <kbd>9</kbd> pour ajouter cet intervalle au-dessus de la note la plus aiguë — <kbd>⌥</kbd><kbd>3</kbd> une tierce, <kbd>⌥</kbd><kbd>5</kbd> une quinte —, écrit selon la tonalité.</li>
<li><strong>À la souris :</strong> cliquez juste au-dessus ou au-dessous de la note que vous venez de saisir pour lui ajouter cette hauteur.</li>
</ul>
<div class="ug-usecase"><p class="ug-usecase-title">Exemple : l'enchaînement do majeur – fa majeur – sol majeur en blanches</p>
<ol>
<li>Sélectionnez le premier silence et appuyez sur <kbd>2</kbd>.</li>
<li>Tapez <kbd>C</kbd>, puis <kbd>⌥</kbd><kbd>3</kbd> et encore <kbd>⌥</kbd><kbd>3</kbd> : do, mi et sol.</li>
<li>Tapez <kbd>F</kbd>, puis <kbd>⇧</kbd><kbd>A</kbd> <kbd>⇧</kbd><kbd>C</kbd> : fa, la et do.</li>
<li>Tapez <kbd>G</kbd>, puis <kbd>⌥</kbd><kbd>3</kbd> <kbd>⌥</kbd><kbd>3</kbd>.</li>
</ol></div>`,
        },
        {
          id: 'mouse-entry',
          title: 'Saisir des notes à la souris',
          html: `<ol>
<li>Cliquez sur un silence pour y placer le curseur.</li>
<li>Survolez la portée : une note verte d'aperçu indique la hauteur et la durée obtenues.</li>
<li>Cliquez pour placer la note. Le curseur avance, et le clic suivant place la note suivante.</li>
</ol>
<p>Le premier clic sur un silence non sélectionné se contente de le sélectionner : vous pouvez ainsi sélectionner des silences sans les modifier. Quand vous saisissez des notes à la suite, c'est un clic par note.</p>
<p>Pour changer ensuite la hauteur d'une note, faites-la glisser vers le haut ou le bas.</p>`,
        },
        {
          id: 'long-notes',
          title: 'Notes qui franchissent la barre de mesure et liaisons',
          html: `<p>Si une note est plus longue que ce qui reste de la mesure, elle est coupée à la barre et liée automatiquement — une blanche tapée sur le dernier temps d'une mesure à 4/4 devient une noire liée à une autre noire. Pour lier vous-même deux notes de même hauteur, sélectionnez la première et appuyez sur <kbd>,</kbd> (virgule).</p>`,
        },
        {
          id: 'insert-mode',
          title: 'Remplacer et insérer',
          html: `<p>Normalement, une nouvelle note remplace ce qui se trouve sous le curseur. En mode <em>insertion</em>, elle repousse plutôt la musique qui suit. Quand le mode insertion est actif, une étiquette orange <strong>INS</strong> apparaît au-dessus du curseur.</p>`,
        },
        {
          id: 'midi-entry',
          title: 'Utiliser un clavier MIDI',
          html: `<p>Branchez un clavier MIDI et cliquez sur le bouton <em>Entrée MIDI</em> en bas de la barre latérale (fonction Premium). Jouez ensuite une note ou un accord à la fois : chacun est saisi avec la durée choisie et le curseur avance, comme au clavier. Les touches enfoncées ensemble forment un seul accord. Changez la durée avec les touches numériques entre les notes, et corrigez une note juste après l'avoir jouée avec les flèches.</p>`,
        },
        {
          id: 'other-input',
          title: 'Autres façons de saisir de la musique',
          html: `<ul>
<li><strong>Clavier à l'écran :</strong> <em>Afficher le clavier</em>, en bas de la barre latérale, ouvre un piano. Cliquer sur une touche fixe la hauteur des notes sélectionnées.</li>
<li><strong>Fredonner vers la partition :</strong> sélectionnez la note de départ, cliquez sur <em>Fredonner vers la partition</em> et chantez ou fredonnez ; la mélodie est écrite dans la partition.</li>
<li><strong>Transcrire le MIDI :</strong> jouez en temps réel sur un clavier MIDI et ScoreLabs l'écrit, depuis le début ou depuis une mesure choisie.</li>
<li><strong>Harmonisateur IA :</strong> sélectionnez les mesures d'une mélodie et laissez l'IA écrire alto, ténor et basse en dessous (dans <em>Fonctions IA</em>).</li>
<li><strong>Importer :</strong> <kbd>⌘</kbd><kbd>O</kbd> ouvre un fichier MusicXML.</li>
</ul>`,
        },
      ],
    },
    {
      id: 'rhythm',
      title: 'Rythme, nolets et voix',
      sections: [
        {
          id: 'durations',
          title: 'Changer les durées',
          html: `<p>Sélectionnez des notes et appuyez sur une touche numérique pour leur donner une nouvelle durée, ou utilisez <kbd>[</kbd> pour diviser et <kbd>]</kbd> pour doubler. <kbd>.</kbd> ajoute ou retire le point. Le panneau d'édition propose les mêmes boutons. Quand une note s'allonge, elle prend le temps sur ce qui suit ; s'il n'y a pas la place dans la mesure, un message vous le signale.</p>
<p><em>Regrouper le rythme pour montrer la pulsation</em> (onglet <em>Mesures</em>) réécrit le rythme des mesures sélectionnées pour que les temps soient visibles, en coupant et en liant les notes si nécessaire.</p>`,
        },
        {
          id: 'tuplets',
          title: 'Nolets',
          html: `<p>Sélectionnez une note ou un silence et appuyez sur <kbd>⌥</kbd><kbd>⌘</kbd> avec un chiffre : <kbd>⌥</kbd><kbd>⌘</kbd><kbd>3</kbd> crée un triolet, <kbd>⌥</kbd><kbd>⌘</kbd><kbd>5</kbd> un quintolet, et ainsi de suite jusqu'à 9. Le nolet occupe la durée de la note sélectionnée, et la saisie continue avec la valeur de note du nolet : vous pouvez taper ses notes aussitôt. L'onglet <em>Note</em> propose des boutons triolet, quintolet et septolet, ainsi qu'un rapport personnalisé pour tout autre nolet.</p>
<div class="ug-usecase"><p class="ug-usecase-title">Exemple : une mesure de triolets de noires à 4/4</p>
<ol>
<li>Sélectionnez le premier silence et appuyez sur <kbd>2</kbd> pour une blanche, afin que le triolet couvre deux temps.</li>
<li>Appuyez sur <kbd>⌥</kbd><kbd>⌘</kbd><kbd>3</kbd>, puis tapez trois notes.</li>
<li>Recommencez pour la seconde moitié de la mesure.</li>
</ol></div>`,
        },
        {
          id: 'grace-cue',
          title: 'Appogiatures et notes de rappel',
          html: `<p>Dans l'onglet <em>Note</em>, les outils <em>Appogiature</em> et <em>Note de rappel</em> transforment les prochaines notes saisies en appogiatures (barrées ou non) ou en petites notes de rappel.</p>`,
        },
        {
          id: 'voices',
          title: 'Deux voix sur une portée',
          html: `<p>Chaque portée peut contenir deux voix indépendantes — par exemple soprano et alto sur une même portée. Choisissez <em>Voix 1</em> ou <em>Voix 2</em> dans l'onglet <em>Note</em> avant de saisir des notes. <kbd>⌥</kbd><kbd>↑</kbd> et <kbd>⌥</kbd><kbd>↓</kbd> déplacent la sélection entre les voix d'une mesure puis entre les portées : vous atteignez chaque ligne sans la souris.</p>`,
        },
        {
          id: 'ties-slurs',
          title: 'Liaisons de prolongation et d’expression',
          html: `<p>Sélectionnez une note et appuyez sur <kbd>,</kbd> pour la lier à la note suivante de même hauteur, ou sur <kbd>S</kbd> pour une liaison d'expression. Pour une liaison d'expression sur plusieurs notes, sélectionnez-les toutes d'abord. Vous pouvez ensuite l'étirer en faisant glisser ses extrémités.</p>`,
        },
      ],
    },
    {
      id: 'selecting',
      title: 'Sélectionner et se déplacer',
      sections: [
        {
          id: 'selecting-mouse',
          title: 'Sélectionner à la souris',
          html: `<table class="ug-keys">
<tr><td>Clic</td><td>Sélectionne une note, un silence ou un signe</td></tr>
<tr><td>Clic sur une partie vide d'une portée</td><td>Sélectionne toute la mesure</td></tr>
<tr><td><kbd>⇧</kbd> + clic</td><td>Sélectionne tout depuis la sélection actuelle jusque-là</td></tr>
<tr><td><kbd>⌘</kbd> + clic</td><td>Ajoute une note à la sélection, ou l'en retire</td></tr>
<tr><td>Glisser sur la page</td><td>Sélectionne tout ce qui se trouve dans le cadre</td></tr>
</table>`,
        },
        {
          id: 'selecting-keyboard',
          title: 'Sélectionner au clavier',
          html: `<table class="ug-keys">
<tr><td><kbd>←</kbd> <kbd>→</kbd></td><td>Note précédente ou suivante</td></tr>
<tr><td><kbd>⇧</kbd><kbd>←</kbd> <kbd>⇧</kbd><kbd>→</kbd></td><td>Agrandit ou réduit la sélection d'une note</td></tr>
<tr><td><kbd>⇧</kbd><kbd>⌘</kbd><kbd>←</kbd> <kbd>⇧</kbd><kbd>⌘</kbd><kbd>→</kbd></td><td>Étend la sélection jusqu'au bord de la mesure, puis mesure par mesure</td></tr>
<tr><td><kbd>⌘</kbd><kbd>A</kbd></td><td>Tout sélectionner</td></tr>
<tr><td><kbd>⇧</kbd><kbd>⌘</kbd><kbd>A</kbd></td><td>Sélectionner les éléments similaires (voir plus bas)</td></tr>
<tr><td><kbd>Échap</kbd></td><td>Désélectionner</td></tr>
</table>`,
        },
        {
          id: 'navigation',
          title: 'Se déplacer dans la partition',
          html: `<table class="ug-keys">
<tr><td><kbd>⌘</kbd><kbd>←</kbd> <kbd>⌘</kbd><kbd>→</kbd></td><td>Début de la mesure précédente ou suivante</td></tr>
<tr><td><kbd>⌘</kbd><kbd>Début</kbd> <kbd>⌘</kbd><kbd>Fin</kbd></td><td>Début ou fin de la partition</td></tr>
<tr><td><kbd>⌥</kbd><kbd>⌘</kbd><kbd>G</kbd></td><td>Aller à la mesure : tapez un numéro de mesure et appuyez sur Entrée</td></tr>
<tr><td><kbd>⌥</kbd><kbd>↑</kbd> <kbd>⌥</kbd><kbd>↓</kbd></td><td>La voix ou la portée au-dessus ou au-dessous</td></tr>
</table>
<p>Ces raccourcis fonctionnent même sans sélection, et la partition défile pour vous suivre. <em>Aller à la mesure</em> utilise les numéros de mesure imprimés sur la partition : une anacrouse est comptée comme vous la voyez.</p>`,
        },
        {
          id: 'select-similar',
          title: 'Sélectionner les similaires et filtres de sélection',
          html: `<p><kbd>⇧</kbd><kbd>⌘</kbd><kbd>A</kbd> sélectionne toutes les notes de la portée si une note est sélectionnée, ou tous les silences si un silence est sélectionné. Appuyez à nouveau pour étendre à toute la partition.</p>
<p>Les filtres de <em>Modifier → Filtrer la sélection</em> réduisent la sélection : <em>Garder la voix 1</em> (<kbd>⇧</kbd><kbd>⌥</kbd><kbd>⌘</kbd><kbd>1</kbd>), <em>Garder la voix 2</em> (<kbd>⇧</kbd><kbd>⌥</kbd><kbd>⌘</kbd><kbd>2</kbd>) et <em>Notes seulement</em>.</p>
<div class="ug-usecase"><p class="ug-usecase-title">Exemple : mettre un staccato sur chaque note d'une mélodie, mais pas sur les silences</p>
<ol>
<li>Cliquez sur la première mesure de la mélodie, puis <kbd>⇧</kbd> + clic sur la dernière.</li>
<li>Choisissez <em>Modifier → Filtrer la sélection → Notes seulement</em>.</li>
<li>Appuyez sur <kbd>⌥</kbd><kbd>S</kbd>.</li>
</ol></div>`,
        },
      ],
    },
    {
      id: 'editing',
      title: 'Modifier la musique',
      sections: [
        {
          id: 'copy-paste',
          title: 'Copier, couper, coller et répéter',
          html: `<p>Sélectionnez des notes ou des mesures entières et utilisez <kbd>⌘</kbd><kbd>C</kbd>, <kbd>⌘</kbd><kbd>X</kbd> et <kbd>⌘</kbd><kbd>V</kbd>. Coller écrit par-dessus la musique à partir de la note sélectionnée. Les mesures copiées en tant que mesures conservent leurs changements de clé, d'armure et de mesure là où ils comptent.</p>
<p><kbd>R</kbd> répète la sélection juste après elle-même — le moyen le plus rapide d'écrire un motif répété.</p>`,
        },
        {
          id: 'deleting',
          title: 'Supprimer',
          html: `<ul>
<li><kbd>Suppr</kbd> ou <kbd>⌫</kbd> transforme les notes sélectionnées en silences en conservant le rythme de la mesure.</li>
<li>Avec des mesures entières sélectionnées, <kbd>Suppr</kbd> les retire de la partition.</li>
<li><kbd>⌘</kbd><kbd>⌫</kbd> <em>supprime et comble le vide</em> : les notes sélectionnées disparaissent, le reste de la mesure recule et des silences remplissent la fin de la mesure.</li>
</ul>`,
        },
        {
          id: 'paste-variants',
          title: 'Coller à durée moitié ou double, et échanger avec le presse-papiers',
          html: `<p>Les variantes de collage se trouvent dans <em>Modifier → Variantes de collage</em> :</p>
<ul>
<li><strong>Coller à durée moitié</strong> (<kbd>⌥</kbd><kbd>⌘</kbd><kbd>V</kbd>) colle le presse-papiers avec chaque note et silence à la moitié de sa durée : les croches deviennent des doubles croches.</li>
<li><strong>Coller à durée double</strong> (<kbd>⇧</kbd><kbd>⌥</kbd><kbd>⌘</kbd><kbd>V</kbd>) le colle au double : les croches deviennent des noires. Les notes qui franchissent une barre de mesure sont liées.</li>
<li><strong>Échanger avec le presse-papiers</strong> (<kbd>⇧</kbd><kbd>⌘</kbd><kbd>X</kbd>) colle par-dessus la sélection et place dans le presse-papiers ce qui a été remplacé.</li>
</ul>
<div class="ug-usecase"><p class="ug-usecase-title">Exemple : faire revenir un thème en augmentation</p>
<ol>
<li>Sélectionnez les mesures du thème et appuyez sur <kbd>⌘</kbd><kbd>C</kbd>.</li>
<li>Sélectionnez la première note de la mesure où il doit revenir.</li>
<li>Appuyez sur <kbd>⇧</kbd><kbd>⌥</kbd><kbd>⌘</kbd><kbd>V</kbd> : le thème revient deux fois plus lent.</li>
</ol></div>
<div class="ug-usecase"><p class="ug-usecase-title">Exemple : échanger deux phrases de même longueur</p>
<ol>
<li>Sélectionnez la phrase A et coupez-la avec <kbd>⌘</kbd><kbd>X</kbd>.</li>
<li>Sélectionnez le début de la phrase B et appuyez sur <kbd>⇧</kbd><kbd>⌘</kbd><kbd>X</kbd>. A se trouve maintenant à la place de B, et B est dans le presse-papiers.</li>
<li>Sélectionnez l'endroit où commençait A et collez avec <kbd>⌘</kbd><kbd>V</kbd>.</li>
</ol></div>`,
        },
        {
          id: 'transposing',
          title: 'Transposer',
          html: `<ul>
<li>Avec des notes sélectionnées, <kbd>↑</kbd> et <kbd>↓</kbd> les déplacent d'un degré de la gamme, <kbd>⇧</kbd><kbd>↑</kbd> <kbd>⇧</kbd><kbd>↓</kbd> d'un demi-ton et <kbd>⌘</kbd><kbd>↑</kbd> <kbd>⌘</kbd><kbd>↓</kbd> d'une octave.</li>
<li><em>Transposer</em> (onglet <em>Partition</em> ou panneau d'édition) déplace la musique d'autant de demi-tons que vous voulez. Avec de la musique sélectionnée, il propose <em>Sélection</em> ou <em>Toute la partition</em> ; transposer une sélection conserve l'armure et déplace les chiffrages d'accords avec les notes. Transposer toute la partition change aussi sa tonalité.</li>
<li><em>Ut</em>, dans l'onglet <em>Partition</em>, bascule les instruments transpositeurs entre hauteur écrite et hauteur réelle.</li>
</ul>`,
        },
        {
          id: 'undo',
          title: 'Annuler et rétablir',
          html: `<p><kbd>⌘</kbd><kbd>Z</kbd> annule et <kbd>⇧</kbd><kbd>⌘</kbd><kbd>Z</kbd> (ou <kbd>⌘</kbd><kbd>Y</kbd>) rétablit. Après une annulation, le curseur revient à l'endroit modifié : vous pouvez reprendre la saisie à partir de là.</p>`,
        },
        {
          id: 'cross-staff',
          title: 'Notes entre les portées',
          html: `<p>Sur une portée de piano, <kbd>⇧</kbd><kbd>⌘</kbd><kbd>↑</kbd> et <kbd>⇧</kbd><kbd>⌘</kbd><kbd>↓</kbd> déplacent les notes sélectionnées sur la portée du dessus ou du dessous sans changer de voix — pratique pour les passages partagés entre les mains. <kbd>⇧</kbd><kbd>⌘</kbd><kbd>⌫</kbd> les remet en place.</p>`,
        },
      ],
    },
    {
      id: 'structure',
      title: 'Mesures, armures et forme',
      sections: [
        {
          id: 'bars',
          title: 'Ajouter et supprimer des mesures',
          html: `<p>L'onglet <em>Mesures</em> ajoute une mesure avant ou après la sélection, ou supprime les mesures sélectionnées. En cours d'écriture, c'est rarement nécessaire : taper au-delà de la dernière mesure en ajoute automatiquement.</p>`,
        },
        {
          id: 'signatures',
          title: 'Chiffres de mesure, armures, clés et tempo',
          html: `<ul>
<li><kbd>⌘</kbd><kbd>M</kbd> change le chiffre de mesure et <kbd>⌘</kbd><kbd>K</kbd> l'armure à partir de la mesure sélectionnée.</li>
<li>Les clés, indications de tempo, anacrouses et mesures sans mètre se trouvent dans l'onglet <em>Mesures</em>.</li>
<li>Cliquez sur l'indication de tempo en haut de la partition, ou sur le titre, pour les modifier.</li>
</ul>`,
        },
        {
          id: 'repeats',
          title: 'Reprises, fins alternatives et barres de mesure',
          html: `<p>L'onglet <em>Mesures</em> propose des barres de reprise de début et de fin (avec nombre de passages), première, deuxième et troisième fins, <em>D.C.</em>, <em>D.S.</em>, segno, coda et <em>Fine</em>, ainsi que des barres doubles, finales, en pointillés et d'autres. La lecture suit les reprises.</p>`,
        },
        {
          id: 'breaks',
          title: 'Sauts de système et de page',
          html: `<p>Sélectionnez une mesure et appuyez sur <kbd>Entrée</kbd> pour commencer un nouveau système après elle, ou sur <kbd>⌘</kbd><kbd>Entrée</kbd> pour commencer une nouvelle page. Les mêmes touches retirent le saut.</p>`,
        },
        {
          id: 'movements',
          title: 'Mouvements',
          html: `<p>Un <em>Saut de mouvement</em> (dans <em>Mesures → Sauts</em>) commence un nouveau mouvement à la mesure sélectionnée, avec son numéro, son titre, son tempo, son armure et son chiffre de mesure, et éventuellement une nouvelle page. Dans une partition à plusieurs mouvements, le <em>Panneau des mouvements</em>, à droite, les liste : cliquez sur l'un d'eux pour y aller, faites-les glisser pour les réordonner, ou masquez un mouvement sur lequel vous ne travaillez pas.</p>
<div class="ug-usecase"><p class="ug-usecase-title">Exemple : une sonatine en trois mouvements</p>
<ol>
<li>Écrivez le premier mouvement.</li>
<li>Sélectionnez la mesure qui suit sa dernière mesure et choisissez <em>Saut de mouvement</em>. Donnez-lui le numéro II et le titre « Andante ».</li>
<li>Réglez la nouvelle armure et le nouveau chiffre de mesure avec <kbd>⌘</kbd><kbd>K</kbd> et <kbd>⌘</kbd><kbd>M</kbd> ; ils ne concernent que ce mouvement.</li>
<li>Recommencez pour le troisième mouvement, puis passez de l'un à l'autre avec le Panneau des mouvements.</li>
</ol></div>`,
        },
      ],
    },
    {
      id: 'markings',
      title: 'Articulations, nuances et lignes',
      sections: [
        {
          id: 'articulations',
          title: 'Articulations',
          html: `<p>Sélectionnez des notes et appuyez sur :</p>
<table class="ug-keys">
<tr><td><kbd>⌥</kbd><kbd>S</kbd></td><td>Staccato</td></tr>
<tr><td><kbd>⌥</kbd><kbd>A</kbd></td><td>Accent</td></tr>
<tr><td><kbd>⌥</kbd><kbd>T</kbd></td><td>Tenuto</td></tr>
<tr><td><kbd>⌥</kbd><kbd>F</kbd></td><td>Point d'orgue</td></tr>
<tr><td><kbd>⌥</kbd><kbd>M</kbd></td><td>Marcato <em>(notation complète)</em></td></tr>
<tr><td><kbd>⌥</kbd><kbd>I</kbd></td><td>Staccatissimo <em>(notation complète)</em></td></tr>
</table>
<p>Le même raccourci la retire. Les onglets <em>Note</em> et <em>Expression</em> proposent l'ensemble complet, avec césures, respirations et articulations jazz.</p>`,
        },
        {
          id: 'dynamics-hairpins',
          title: 'Nuances et soufflets',
          html: `<p>L'onglet <em>Expression</em> propose des nuances de <em>ppp</em> à <em>fff</em>, <em>sfz</em> et <em>fp</em>, ainsi que des soufflets de crescendo et de diminuendo (ou leurs formes écrites, <em>cresc.</em> et <em>dim.</em>). Sélectionnez les notes que le soufflet doit couvrir avant de le choisir. La lecture suit les nuances.</p>`,
        },
        {
          id: 'ornaments-techniques',
          title: 'Ornements, coups d’archet et techniques',
          html: `<p>Avec la notation complète affichée, l'onglet <em>Ornements</em> ajoute des trilles (<kbd>⌥</kbd><kbd>R</kbd>), mordants (<kbd>⌥</kbd><kbd>O</kbd>), gruppettos (<kbd>⌥</kbd><kbd>U</kbd>) et trémolos, ainsi que les tirés et poussés (<kbd>⌥</kbd><kbd>V</kbd>, <kbd>⇧</kbd><kbd>⌥</kbd><kbd>V</kbd>). Les techniques de jeu comme <em>pizz.</em>, <em>arco</em> et <em>con sord.</em> se trouvent dans l'onglet <em>Texte</em>.</p>`,
        },
        {
          id: 'lines',
          title: 'Lignes : pédale, octave, glissando et plus',
          html: `<p>L'onglet <em>Lignes</em> ajoute la pédale forte et les autres pédales de piano, les lignes 8va et 8vb, les lignes de trille, les glissandos, les arpèges et les trémolos entre notes. Sélectionnez d'abord les notes que la ligne doit couvrir. Faites glisser les extrémités d'une ligne sélectionnée pour l'étirer.</p>`,
        },
        {
          id: 'engraving',
          title: 'Têtes de notes, hampes, ligatures et couleurs',
          html: `<p>L'onglet <em>Gravure</em> change l'apparence des notes sans changer leur son : formes de têtes de notes, direction des hampes, ligatures (les joindre ou les couper), réglages de portée et couleurs de notes — pratique pour l'enseignement. Les altérations de précaution et entre crochets se trouvent dans l'onglet <em>Note</em>.</p>`,
        },
      ],
    },
    {
      id: 'text',
      title: 'Texte, paroles et chiffrages d’accords',
      sections: [
        {
          id: 'lyrics',
          title: 'Paroles',
          html: `<p>Sélectionnez la première note et appuyez sur <kbd>⌘</kbd><kbd>L</kbd> (ou choisissez <em>Paroles</em> dans l'onglet <em>Texte</em>). Tapez une syllabe, puis :</p>
<table class="ug-keys">
<tr><td><kbd>Espace</kbd></td><td>Note suivante</td></tr>
<tr><td><kbd>-</kbd></td><td>Trait d'union vers la syllabe suivante, et note suivante</td></tr>
<tr><td><kbd>Entrée</kbd></td><td>Commencer un autre couplet sous la même note</td></tr>
<tr><td><kbd>Échap</kbd></td><td>Arrêter la saisie des paroles</td></tr>
</table>`,
        },
        {
          id: 'chord-symbols',
          title: 'Chiffrages d’accords',
          html: `<p>Sélectionnez la note du premier accord et appuyez sur <kbd>⇧</kbd><kbd>⌘</kbd><kbd>K</kbd> (ou choisissez <em>Chiffrage d'accord</em> dans l'onglet <em>Texte</em>). Un champ s'ouvre au-dessus de la portée. Tapez l'accord — <em>C</em>, <em>Am7</em>, <em>F/A</em>, <em>Bb7sus4</em>, ou avec les noms de notes que vous utilisez —, puis :</p>
<table class="ug-keys">
<tr><td><kbd>Espace</kbd></td><td>Note ou temps suivant (<kbd>⇧</kbd><kbd>Espace</kbd> revient en arrière)</td></tr>
<tr><td><kbd>Tab</kbd></td><td>Début de la mesure suivante (<kbd>⇧</kbd><kbd>Tab</kbd> revient en arrière)</td></tr>
<tr><td><kbd>Entrée</kbd></td><td>Terminer</td></tr>
<tr><td><kbd>Échap</kbd></td><td>Quitter sans enregistrer l'accord en cours</td></tr>
</table>
<p>Quand vous transposez une sélection, ses chiffrages d'accords suivent. Cliquez sur un chiffrage existant pour le modifier.</p>
<div class="ug-usecase"><p class="ug-usecase-title">Exemple : une grille mélodie et accords</p>
<ol>
<li>Saisissez la mélodie.</li>
<li>Sélectionnez sa première note et appuyez sur <kbd>⇧</kbd><kbd>⌘</kbd><kbd>K</kbd>.</li>
<li>Tapez <em>C</em>, <kbd>Tab</kbd>, <em>Am</em>, <kbd>Tab</kbd>, <em>F</em>, <kbd>Espace</kbd>, <em>G7</em>, <kbd>Entrée</kbd> — un accord par mesure, deux dans la troisième.</li>
</ol></div>`,
        },
        {
          id: 'other-text',
          title: 'Texte de portée, marques de répétition et analyse',
          html: `<p>L'onglet <em>Texte</em> propose aussi le texte de portée (pour une portée), le texte de système (pour toutes), les marques de répétition, le doigté et des signes d'analyse : chiffrage romain, basse chiffrée et doigté de baguettes.</p>`,
        },
        {
          id: 'chord-charts',
          title: 'Grilles d’accords',
          html: `<p>Dans une partition de type grille d'accords, sélectionnez une mesure et tapez simplement l'accord ; <kbd>Entrée</kbd> passe à la mesure suivante, ce qui permet d'écrire toute la grille d'un seul trait.</p>`,
        },
      ],
    },
    {
      id: 'guitar',
      title: 'Guitare et tablature',
      sections: [
        {
          id: 'tablature',
          title: 'Saisir une tablature',
          html: `<p>Sur une portée de tablature, les touches numériques saisissent des numéros de case :</p>
<table class="ug-keys">
<tr><td><kbd>0</kbd>–<kbd>9</kbd></td><td>Numéro de case sur la corde en cours (tapez deux chiffres rapidement pour les cases au-delà de 9)</td></tr>
<tr><td><kbd>⌘</kbd><kbd>↑</kbd> <kbd>⌘</kbd><kbd>↓</kbd></td><td>Déplacer la note sur la corde voisine en gardant sa hauteur</td></tr>
<tr><td><kbd>⇧</kbd> + chiffre</td><td>Durée (comme les chiffres seuls sur une portée normale)</td></tr>
<tr><td><kbd>;</kbd></td><td>Silence</td></tr>
</table>
<p>L'onglet <em>Guitare</em> propose hammer-ons, pull-offs, bends, slides, étouffés (palm mute) et harmoniques.</p>`,
        },
      ],
    },
    {
      id: 'percussion',
      title: 'Percussions',
      sections: [
        {
          id: 'drum-entry',
          title: 'Saisir la batterie',
          html: `<p>Sur une portée de batterie, les touches lettres désignent des fûts au lieu de hauteurs, et chaque fût s'écrit sur sa ligne, avec sa tête de note :</p>
<table class="ug-keys">
<tr><td><kbd>A</kbd></td><td>Charleston</td></tr>
<tr><td><kbd>B</kbd></td><td>Grosse caisse</td></tr>
<tr><td><kbd>C</kbd></td><td>Crash</td></tr>
<tr><td><kbd>D</kbd></td><td>Caisse claire</td></tr>
<tr><td><kbd>E</kbd></td><td>Ride</td></tr>
<tr><td><kbd>F</kbd></td><td>Tom basse</td></tr>
<tr><td><kbd>G</kbd></td><td>Tom aigu</td></tr>
<tr><td><kbd>⇧</kbd> + lettre</td><td>Ajoute ce fût au temps que vous venez de saisir (charleston et grosse caisse ensemble)</td></tr>
<tr><td><kbd>↑</kbd> <kbd>↓</kbd></td><td>Passe au fût suivant de la batterie, vers le haut ou le bas : caisse claire en cross-stick, ride en cloche de ride, charleston en charleston ouvert</td></tr>
</table>
<p>Les mains et les pieds s'écrivent sur deux voix, comme se lisent les partitions de batterie : cymbales, caisse claire et toms hampes en haut, grosse caisse et charleston au pied hampes en bas. Vous saisissez un groove temps par temps et chaque fût va dans sa voix.</p>
<p>Quand le curseur est sur une portée de batterie, un onglet <em>Batterie</em> apparaît sous <em>Note</em>, avec tous les fûts par leur nom. Cliquez pour en saisir un, ou <kbd>⇧</kbd>-clic pour l'ajouter au temps. Un clic sur la portée saisit le fût écrit sur cette ligne.</p>
<p>Sur un instrument à une ligne (caisse claire, triangle, cymbales…), n'importe quelle lettre saisit l'instrument.</p>
<p>Le wood-block a deux blocs sur deux lignes : <kbd>C</kbd> saisit le bloc aigu sur la ligne du haut, <kbd>A</kbd> le grave sur celle du bas, et <kbd>↑</kbd> <kbd>↓</kbd> passent de l'un à l'autre.</p>
<p>Sous les fûts, l'onglet rassemble ce que les batteurs utilisent le plus, avec les mêmes boutons que dans les autres onglets : <em>Frappes</em> (accent, marcato, staccato, frappe étouffée ou choke <kbd>+</kbd>, ouvert <kbd>o</kbd>, note fantôme entre parenthèses), <em>Roulements</em> (un à trois traits de trémolo et le roulement écrasé, un Z sur la hampe), <em>Flas &amp; ras</em> (notes d'agrément), <em>Doigtés &amp; voix</em> et <em>Répétitions &amp; time</em> (répétitions de mesure et barres obliques). La caisse claire a aussi le rimshot (tête barrée), le triangle une frappe étouffée (avec <kbd>+</kbd>) et la cymbale suspendue sa cloche.</p>
<p>Les timbales s'écrivent sans armure, comme il est d'usage : chaque altération est écrite sur sa note.</p>
<p>En survolant la portée, vous voyez le fût qu'un clic saisirait, avec son nom. Saisir sur une note la remplace par le fût en gardant son rythme ; en mode insertion, le fût décale la suite, dans les deux voix.</p>
<p>Une batterie électronique ou un contrôleur de pads fonctionne comme un clavier MIDI : chaque pad saisit son fût, et les pads frappés ensemble vont sur le même temps.</p>
<p>Activez <em>Imprimer la légende de batterie</em> dans l'onglet <em>Batterie</em> pour imprimer une légende sous le titre : chaque fût utilisé par la partition, sur sa ligne, avec son nom.</p>`,
        },
      ],
    },
    {
      id: 'view',
      title: 'Mise en page, affichage et panneaux',
      sections: [
        {
          id: 'views',
          title: 'Vues et zoom',
          html: `<p>L'onglet <em>Partition</em> bascule entre <em>Vue page</em> (partition classique), <em>Vue continue</em> (défilement continu) et <em>Performance</em> (deux pages côte à côte, ajustées à l'écran). Zoomez avec <kbd>⌘</kbd><kbd>+</kbd> et <kbd>⌘</kbd><kbd>-</kbd> ; <kbd>⌘</kbd><kbd>0</kbd> le réinitialise.</p>`,
        },
        {
          id: 'layout',
          title: 'Instruments, mise en page et données de la partition',
          html: `<ul>
<li><em>Instruments</em> ajoute, retire et réordonne les instruments, et regroupe les portées avec des accolades.</li>
<li><em>Mise en page de la partition</em> règle l'espacement des portées et les styles ; <em>Mise en page</em> règle le format du papier et les marges.</li>
<li><em>Page de garde</em> ajoute une page de titre.</li>
<li><em>Données de partition</em> modifie le titre, le compositeur, le parolier et d'autres informations (ou cliquez sur le titre de la partition).</li>
</ul>`,
        },
        {
          id: 'panels',
          title: 'Panneaux',
          html: `<p><em>Modifier → Panneaux</em> comporte deux interrupteurs :</p>
<ul>
<li><strong>Panneau d'édition</strong> affiche ou masque la barre flottante à côté de la sélection. Toutes ses actions existent aussi au clavier et dans la barre latérale.</li>
<li><strong>Panneau des mouvements</strong> affiche ou masque la liste des mouvements à droite d'une partition à plusieurs mouvements.</li>
</ul>
<p>Votre choix est mémorisé dans ce navigateur.</p>`,
        },
      ],
    },
    {
      id: 'playback-export',
      title: 'Lecture, enregistrement et export',
      sections: [
        {
          id: 'playback',
          title: 'Lecture',
          html: `<p><kbd>Espace</kbd> lance et met en pause la lecture. Elle commence à la sélection, suit les reprises et les nuances, et la partition défile pendant l'écoute. Le menu <em>Options de lecture</em>, à côté du bouton de lecture, propose le métronome, la vitesse, le swing, la réverbération et la <em>Table de mixage</em> (volume, position stéréo et réverbération par instrument). Les pédales tourne-pages peuvent tourner les pages pendant que vous jouez.</p>`,
        },
        {
          id: 'saving-exporting',
          title: 'Enregistrer et exporter',
          html: `<p><kbd>⌘</kbd><kbd>S</kbd> enregistre la partition dans votre bibliothèque. <em>Exporter la partition</em>, dans l'onglet <em>Partition</em>, télécharge du MusicXML (à ouvrir dans d'autres logiciels de notation), du MIDI, du MP3 ou du PDF. L'export PDF (<kbd>⌘</kbd><kbd>P</kbd>) est une fonction Premium.</p>`,
        },
      ],
    },
    {
      id: 'shortcuts',
      title: 'Aide-mémoire des raccourcis clavier',
      sections: [
        {
          id: 'shortcut-table',
          title: 'Tous les raccourcis',
          html: `<table class="ug-keys">
<tr><th colspan="2">Saisir des notes</th></tr>
<tr><td><kbd>A</kbd>–<kbd>G</kbd></td><td>Saisir une note</td></tr>
<tr><td><kbd>⇧</kbd> + <kbd>A</kbd>–<kbd>G</kbd></td><td>Ajouter une note à l'accord</td></tr>
<tr><td><kbd>1</kbd>–<kbd>6</kbd></td><td>De la ronde à la triple croche</td></tr>
<tr><td><kbd>.</kbd></td><td>Point</td></tr>
<tr><td><kbd>0</kbd></td><td>Silence</td></tr>
<tr><td><kbd>+</kbd> <kbd>-</kbd> <kbd>=</kbd></td><td>Dièse, bémol, bécarre</td></tr>
<tr><td><kbd>J</kbd></td><td>Changement enharmonique</td></tr>
<tr><td><kbd>⌥</kbd><kbd>2</kbd>–<kbd>9</kbd></td><td>Ajouter un intervalle au-dessus</td></tr>
<tr><td><kbd>⌥</kbd><kbd>⌘</kbd><kbd>2</kbd>–<kbd>9</kbd></td><td>Nolet</td></tr>
<tr><td><kbd>[</kbd> <kbd>]</kbd></td><td>Diviser ou doubler la durée</td></tr>
<tr><td><kbd>,</kbd> / <kbd>S</kbd></td><td>Liaison de prolongation / d'expression</td></tr>
<tr><th colspan="2">Hauteur</th></tr>
<tr><td><kbd>↑</kbd> <kbd>↓</kbd></td><td>Monter ou descendre d'un degré</td></tr>
<tr><td><kbd>⇧</kbd><kbd>↑</kbd> <kbd>⇧</kbd><kbd>↓</kbd></td><td>Monter ou descendre d'un demi-ton</td></tr>
<tr><td><kbd>⌘</kbd><kbd>↑</kbd> <kbd>⌘</kbd><kbd>↓</kbd></td><td>Monter ou descendre d'une octave</td></tr>
<tr><td><kbd>⇧</kbd><kbd>⌘</kbd><kbd>↑</kbd> <kbd>⇧</kbd><kbd>⌘</kbd><kbd>↓</kbd></td><td>Vers la portée du dessus ou du dessous</td></tr>
<tr><th colspan="2">Sélectionner et se déplacer</th></tr>
<tr><td><kbd>←</kbd> <kbd>→</kbd></td><td>Note précédente ou suivante</td></tr>
<tr><td><kbd>⇧</kbd><kbd>←</kbd> <kbd>⇧</kbd><kbd>→</kbd></td><td>Étendre la sélection d'une note</td></tr>
<tr><td><kbd>⇧</kbd><kbd>⌘</kbd><kbd>←</kbd> <kbd>⇧</kbd><kbd>⌘</kbd><kbd>→</kbd></td><td>Étendre la sélection d'une mesure</td></tr>
<tr><td><kbd>⌘</kbd><kbd>←</kbd> <kbd>⌘</kbd><kbd>→</kbd></td><td>Mesure précédente ou suivante</td></tr>
<tr><td><kbd>⌘</kbd><kbd>Début</kbd> <kbd>⌘</kbd><kbd>Fin</kbd></td><td>Début ou fin de la partition</td></tr>
<tr><td><kbd>⌥</kbd><kbd>⌘</kbd><kbd>G</kbd></td><td>Aller à la mesure</td></tr>
<tr><td><kbd>⌥</kbd><kbd>↑</kbd> <kbd>⌥</kbd><kbd>↓</kbd></td><td>Voix ou portée au-dessus ou au-dessous</td></tr>
<tr><td><kbd>⌘</kbd><kbd>A</kbd> / <kbd>⇧</kbd><kbd>⌘</kbd><kbd>A</kbd></td><td>Tout sélectionner / sélectionner les similaires</td></tr>
<tr><td><kbd>⇧</kbd><kbd>⌥</kbd><kbd>⌘</kbd><kbd>1</kbd> / <kbd>2</kbd></td><td>Garder seulement la voix 1 / la voix 2</td></tr>
<tr><td><kbd>Échap</kbd></td><td>Désélectionner</td></tr>
<tr><th colspan="2">Modifier</th></tr>
<tr><td><kbd>⌘</kbd><kbd>C</kbd> <kbd>⌘</kbd><kbd>X</kbd> <kbd>⌘</kbd><kbd>V</kbd></td><td>Copier, couper, coller</td></tr>
<tr><td><kbd>⌥</kbd><kbd>⌘</kbd><kbd>V</kbd> / <kbd>⇧</kbd><kbd>⌥</kbd><kbd>⌘</kbd><kbd>V</kbd></td><td>Coller à durée moitié / double</td></tr>
<tr><td><kbd>⇧</kbd><kbd>⌘</kbd><kbd>X</kbd></td><td>Échanger avec le presse-papiers</td></tr>
<tr><td><kbd>R</kbd></td><td>Répéter la sélection</td></tr>
<tr><td><kbd>Suppr</kbd></td><td>Supprimer (les notes deviennent des silences ; les mesures entières sont retirées)</td></tr>
<tr><td><kbd>⌘</kbd><kbd>⌫</kbd></td><td>Supprimer et combler le vide</td></tr>
<tr><td><kbd>⌘</kbd><kbd>Z</kbd> / <kbd>⇧</kbd><kbd>⌘</kbd><kbd>Z</kbd></td><td>Annuler / rétablir</td></tr>
<tr><th colspan="2">Partition</th></tr>
<tr><td><kbd>⌘</kbd><kbd>K</kbd> / <kbd>⌘</kbd><kbd>M</kbd></td><td>Armure / chiffre de mesure</td></tr>
<tr><td><kbd>⌘</kbd><kbd>L</kbd></td><td>Paroles</td></tr>
<tr><td><kbd>⇧</kbd><kbd>⌘</kbd><kbd>K</kbd></td><td>Chiffrages d'accords</td></tr>
<tr><td><kbd>Entrée</kbd> / <kbd>⌘</kbd><kbd>Entrée</kbd></td><td>Saut de système / saut de page</td></tr>
<tr><td><kbd>Espace</kbd></td><td>Lecture ou pause</td></tr>
<tr><td><kbd>⌘</kbd><kbd>+</kbd> <kbd>⌘</kbd><kbd>-</kbd> <kbd>⌘</kbd><kbd>0</kbd></td><td>Zoom avant, arrière, réinitialiser</td></tr>
<tr><td><kbd>⌘</kbd><kbd>F</kbd></td><td>Rechercher des commandes</td></tr>
<tr><td><kbd>?</kbd></td><td>Afficher tous les raccourcis</td></tr>
</table>`,
        },
        {
          id: 'custom-shortcuts',
          title: 'Personnaliser les raccourcis',
          html: `<p>Appuyez sur <kbd>?</kbd> pour ouvrir la liste des raccourcis. Choisissez un préréglage — <em>ScoreLabs</em>, <em>MuseScore</em> ou <em>Noteflight</em> — pour utiliser les touches numériques comme dans ces logiciels, ou cliquez sur un raccourci et appuyez sur de nouvelles touches pour le modifier. Les lettres A–G restent toujours réservées à la saisie des notes.</p>`,
        },
      ],
    },
  ],
};

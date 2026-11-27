import type { UserGuide } from '../types';

// Spanish: follow documents/i18n/SPANISH_STYLE_GUIDE.md (register, music terms, typography, sources).
// This guide quotes the editor's Spanish labels: keep it in sync with packages/viewer/src/i18n/translations.ts.

export const es: UserGuide = {
  language: 'es',
  slug: 'guia-de-usuario',
  title: 'Guía de usuario del editor de partituras ScoreLabs',
  description:
    'Todo lo que puede hacer el editor de partituras de ScoreLabs — escribir notas con el teclado, el ratón o MIDI, seleccionar, editar, acordes, letra, disposición y reproducción — con ejemplos paso a paso y la lista completa de atajos.',
  intro: `<p>Esta guía recoge todo lo que puedes hacer en el editor de partituras de ScoreLabs: escribir música con el teclado del ordenador, el ratón o un teclado MIDI, seleccionar y cambiar lo que has escrito, añadir letra y cifrados de acorde, ajustar la disposición y escucharlo. Cada capítulo empieza por lo básico y termina con ejemplos de tareas reales.</p>
<p class="ug-tip">La forma más rápida de encontrar un comando es el buscador de la parte superior de la barra lateral (<kbd>⌘</kbd><kbd>F</kbd>). Pulsa <kbd>?</kbd> en el editor para ver todos los atajos de teclado.</p>`,
  labels: {
    contents: 'Índice',
    search: 'Buscar en la guía',
    noResults: 'No hay nada en la guía que coincida.',
    close: 'Cerrar',
    openFullPage: 'Abrir como página',
    backToTop: 'Volver arriba',
  },
  chapters: [
    {
      id: 'getting-started',
      title: 'Primeros pasos',
      sections: [
        {
          id: 'the-editor',
          title: 'El editor de un vistazo',
          html: `<p>Con una partitura abierta para editar, la pantalla tiene tres partes:</p>
<ul>
<li><strong>La barra lateral</strong>, a la izquierda, con una pestaña por tipo de herramienta: <em>Partitura</em>, <em>Edición</em>, <em>Compases</em>, <em>Nota</em>, <em>Expresión</em>, <em>Ornamentos</em>, <em>Líneas</em>, <em>Grabado</em> y <em>Texto</em> (y <em>Guitarra</em> cuando la partitura tiene un pentagrama de tablatura). Abajo del todo, los botones de <em>Entrada</em> activan la entrada MIDI, el teclado en pantalla, los pedales pasapáginas, <em>Del tarareo a la partitura</em> y las funciones de IA.</li>
<li><strong>La partitura</strong>. Lo que selecciones se resalta en verde, y una línea verde intermitente —el cursor— indica dónde irá la siguiente nota.</li>
<li><strong>El panel de edición</strong>, una pequeña barra flotante que aparece junto a la selección con las acciones que tienen sentido para ella: dividir o duplicar la duración, añadir un puntillo, convertir una nota en silencio, ligar, añadir una ligadura de expresión, borrar y más. Puedes arrastrarla donde no moleste u ocultarla (consulta <a href="#panels">Paneles</a>).</li>
</ul>
<p>Una partitura nueva se abre con el primer silencio ya seleccionado, así que puedes empezar a escribir notas enseguida.</p>`,
        },
        {
          id: 'basic-and-all-notation',
          title: 'Notación básica y completa',
          html: `<p>La barra lateral empieza en modo <em>Básica</em>, que muestra la notación que usan la mayoría de las partituras. Activa <em>Mostrar toda la notación</em> abajo de la barra lateral para ver el resto: valores muy cortos (semifusas y más cortos), dobles sostenidos y dobles bemoles, ornamentos, arcadas y las articulaciones menos habituales. Algunos atajos de esta guía solo funcionan con la notación completa; están marcados con <em>(notación completa)</em>.</p>`,
        },
        {
          id: 'finding-commands',
          title: 'Encontrar cualquier comando',
          html: `<ul>
<li><strong>Búsqueda:</strong> pulsa <kbd>⌘</kbd><kbd>F</kbd> (o haz clic en el buscador de arriba de la barra lateral) y escribe lo que quieres: «staccato», «ir al compás», «transportar». Haz clic en un resultado para usarlo.</li>
<li><strong>Lista de atajos:</strong> pulsa <kbd>?</kbd> para ver todos los atajos de teclado, agrupados. Desde ahí puedes cambiarlos (consulta <a href="#custom-shortcuts">Personalizar los atajos</a>).</li>
<li><strong>Información emergente:</strong> pasa el ratón por encima de cualquier botón para ver su nombre y su atajo.</li>
</ul>`,
        },
        {
          id: 'keys-in-this-guide',
          title: 'Cómo se escriben las teclas en esta guía',
          html: `<p>Los atajos se escriben con los símbolos del Mac: <kbd>⌘</kbd> Comando, <kbd>⌥</kbd> Opción, <kbd>⇧</kbd> Mayúsculas. En Windows y Linux usa <kbd>Ctrl</kbd> en lugar de <kbd>⌘</kbd> y <kbd>Alt</kbd> en lugar de <kbd>⌥</kbd>. Las teclas que se pulsan a la vez aparecen juntas: <kbd>⇧</kbd><kbd>⌘</kbd><kbd>A</kbd> significa mantener Mayúsculas y Comando y pulsar A.</p>`,
        },
      ],
    },
    {
      id: 'entering-notes',
      title: 'Escribir notas',
      sections: [
        {
          id: 'keyboard-entry',
          title: 'Escribir notas con el teclado',
          html: `<p>Escribir es la forma más rápida de introducir música. La nota va al silencio seleccionado:</p>
<ol>
<li>Selecciona un silencio: haz clic en él o usa las flechas.</li>
<li>Elige una duración con las teclas numéricas: <kbd>1</kbd> redonda, <kbd>2</kbd> blanca, <kbd>3</kbd> negra, <kbd>4</kbd> corchea, <kbd>5</kbd> semicorchea, <kbd>6</kbd> fusa. Pulsa <kbd>.</kbd> para añadir un puntillo.</li>
<li>Escribe los nombres de las notas, de <kbd>A</kbd> a <kbd>G</kbd> (A = la, B = si, C = do, D = re, E = mi, F = fa, G = sol). Cada nota se escribe con la duración elegida y el cursor avanza al tiempo siguiente, así que puedes seguir escribiendo.</li>
</ol>
<p>La duración se mantiene hasta que la cambias, como un lápiz con el que sigues escribiendo. Cada letra cae en la octava más cercana a la nota anterior, de modo que si escribes una escala hacia arriba, sigue subiendo. Las letras siguen la armadura: en sol mayor, <kbd>F</kbd> da fa sostenido.</p>
<p>Pulsa <kbd>0</kbd> para introducir un silencio en lugar de una nota. Cuando escribes más allá del último compás, se añade uno nuevo automáticamente.</p>
<div class="ug-usecase"><p class="ug-usecase-title">Ejemplo: escribir el comienzo de «Estrellita, ¿dónde estás?»</p>
<ol>
<li>Haz clic en el primer silencio de la partitura y pulsa <kbd>3</kbd> para negras.</li>
<li>Escribe <kbd>C</kbd> <kbd>C</kbd> <kbd>G</kbd> <kbd>G</kbd> <kbd>A</kbd> <kbd>A</kbd>.</li>
<li>Pulsa <kbd>2</kbd> para una blanca y escribe <kbd>G</kbd>.</li>
<li>Vuelve a pulsar <kbd>3</kbd> y sigue con <kbd>F</kbd> <kbd>F</kbd> <kbd>E</kbd> <kbd>E</kbd> <kbd>D</kbd> <kbd>D</kbd>, y luego <kbd>2</kbd> <kbd>C</kbd>.</li>
</ol></div>`,
        },
        {
          id: 'fixing-notes',
          title: 'Corregir la nota que acabas de escribir',
          html: `<p>Después de escribir una nota el cursor avanza, pero estas teclas siguen cambiando la nota que acabas de escribir, así que no hace falta volver atrás:</p>
<table class="ug-keys">
<tr><td><kbd>↑</kbd> <kbd>↓</kbd></td><td>Subirla o bajarla un grado de la escala</td></tr>
<tr><td><kbd>⇧</kbd><kbd>↑</kbd> <kbd>⇧</kbd><kbd>↓</kbd></td><td>Subirla o bajarla un semitono</td></tr>
<tr><td><kbd>⌘</kbd><kbd>↑</kbd> <kbd>⌘</kbd><kbd>↓</kbd></td><td>Subirla o bajarla una octava</td></tr>
<tr><td><kbd>+</kbd> <kbd>-</kbd> <kbd>=</kbd></td><td>Sostenido, bemol, becuadro</td></tr>
<tr><td><kbd>J</kbd></td><td>Cambiar su escritura enarmónica (do♯ ↔ re♭)</td></tr>
<tr><td><kbd>⌥</kbd> + letra</td><td>Añadir una articulación (ver <a href="#articulations">Articulaciones</a>)</td></tr>
</table>
<p>En cuanto haces clic en otro sitio o mueves el cursor, estas teclas vuelven a actuar sobre lo que esté seleccionado.</p>`,
        },
        {
          id: 'chords',
          title: 'Acordes e intervalos',
          html: `<ul>
<li><strong>Añadir una nota a un acorde:</strong> mantén <kbd>⇧</kbd> y escribe una letra. La nota se apila por encima de la nota más aguda del acorde que acabas de introducir.</li>
<li><strong>Añadir un intervalo:</strong> pulsa <kbd>⌥</kbd> y un número del <kbd>2</kbd> al <kbd>9</kbd> para añadir ese intervalo por encima de la nota más aguda —<kbd>⌥</kbd><kbd>3</kbd> una tercera, <kbd>⌥</kbd><kbd>5</kbd> una quinta—, escrito según la tonalidad.</li>
<li><strong>Con el ratón:</strong> haz clic justo por encima o por debajo de la nota que acabas de introducir para añadirle esa altura.</li>
</ul>
<div class="ug-usecase"><p class="ug-usecase-title">Ejemplo: la progresión do mayor – fa mayor – sol mayor en blancas</p>
<ol>
<li>Selecciona el primer silencio y pulsa <kbd>2</kbd>.</li>
<li>Escribe <kbd>C</kbd> y luego <kbd>⌥</kbd><kbd>3</kbd> y otra vez <kbd>⌥</kbd><kbd>3</kbd>: do, mi y sol.</li>
<li>Escribe <kbd>F</kbd> y luego <kbd>⇧</kbd><kbd>A</kbd> <kbd>⇧</kbd><kbd>C</kbd>: fa, la y do.</li>
<li>Escribe <kbd>G</kbd> y luego <kbd>⌥</kbd><kbd>3</kbd> <kbd>⌥</kbd><kbd>3</kbd>.</li>
</ol></div>`,
        },
        {
          id: 'mouse-entry',
          title: 'Escribir notas con el ratón',
          html: `<ol>
<li>Haz clic en un silencio para poner ahí el cursor.</li>
<li>Mueve el ratón sobre el pentagrama: una nota verde de vista previa muestra la altura y la duración que obtendrás.</li>
<li>Haz clic para colocar la nota. El cursor avanza, y el siguiente clic coloca la siguiente nota.</li>
</ol>
<p>El primer clic en un silencio que no tienes seleccionado solo lo selecciona; así puedes seleccionar silencios sin cambiarlos. Cuando escribes notas seguidas, es un clic por nota.</p>
<p>Para cambiar después la altura de una nota, arrástrala arriba o abajo.</p>`,
        },
        {
          id: 'long-notes',
          title: 'Notas que cruzan la barra de compás y ligaduras',
          html: `<p>Si una nota es más larga que lo que queda del compás, se divide en la barra y se liga automáticamente: una blanca escrita en el último tiempo de un compás de 4/4 se convierte en una negra ligada a otra negra. Para ligar tú mismo dos notas de la misma altura, selecciona la primera y pulsa <kbd>,</kbd> (coma).</p>`,
        },
        {
          id: 'insert-mode',
          title: 'Sobrescribir e insertar',
          html: `<p>Normalmente una nota nueva sustituye lo que hay bajo el cursor. En modo <em>inserción</em>, en cambio, empuja la música que viene después. Cuando el modo inserción está activo, aparece una etiqueta naranja <strong>INS</strong> encima del cursor.</p>`,
        },
        {
          id: 'midi-entry',
          title: 'Usar un teclado MIDI',
          html: `<p>Conecta un teclado MIDI y haz clic en el botón <em>Entrada MIDI</em> de abajo de la barra lateral (función Premium). Luego toca las notas o los acordes de uno en uno: cada uno se escribe con la duración elegida y el cursor avanza, igual que al escribir. Las teclas que pulsas a la vez forman un solo acorde. Cambia la duración con las teclas numéricas entre notas y usa las flechas para corregir una nota justo después de tocarla.</p>`,
        },
        {
          id: 'other-input',
          title: 'Otras formas de introducir música',
          html: `<ul>
<li><strong>Teclado en pantalla:</strong> <em>Mostrar el teclado</em>, abajo de la barra lateral, abre un piano. Hacer clic en una tecla fija la altura de las notas seleccionadas.</li>
<li><strong>Del tarareo a la partitura:</strong> selecciona la nota donde quieres empezar, haz clic en <em>Del tarareo a la partitura</em> y canta o tararea; la melodía se escribe en la partitura.</li>
<li><strong>Transcribir MIDI:</strong> toca en tiempo real con un teclado MIDI y ScoreLabs lo escribe, desde el principio o desde un compás elegido.</li>
<li><strong>Armonizador con IA:</strong> selecciona los compases de una melodía y deja que la IA escriba debajo el contralto, el tenor y el bajo (en <em>Funciones de IA</em>).</li>
<li><strong>Importar:</strong> <kbd>⌘</kbd><kbd>O</kbd> abre un archivo MusicXML.</li>
</ul>`,
        },
      ],
    },
    {
      id: 'rhythm',
      title: 'Ritmo, grupos de valoración especial y voces',
      sections: [
        {
          id: 'durations',
          title: 'Cambiar duraciones',
          html: `<p>Selecciona notas y pulsa una tecla numérica para darles una duración nueva, o usa <kbd>[</kbd> para dividirla y <kbd>]</kbd> para duplicarla. <kbd>.</kbd> pone o quita el puntillo. El panel de edición tiene los mismos botones. Cuando una nota se alarga, toma el tiempo de lo que viene después; si no cabe en el compás, un mensaje te lo indica.</p>
<p><em>Reagrupar el ritmo para mostrar el pulso</em> (en la pestaña <em>Compases</em>) reescribe el ritmo de los compases seleccionados para que se vean los tiempos, dividiendo y ligando notas donde hace falta.</p>`,
        },
        {
          id: 'tuplets',
          title: 'Grupos de valoración especial',
          html: `<p>Selecciona una nota o un silencio y pulsa <kbd>⌥</kbd><kbd>⌘</kbd> con un número: <kbd>⌥</kbd><kbd>⌘</kbd><kbd>3</kbd> hace un tresillo, <kbd>⌥</kbd><kbd>⌘</kbd><kbd>5</kbd> un cinquillo, y así hasta el 9. El grupo ocupa la duración de la nota seleccionada, y la escritura continúa con el valor de nota del grupo, de modo que puedes escribir sus notas enseguida. La pestaña <em>Nota</em> tiene botones de tresillo, cinquillo y septillo, y una proporción personalizada para cualquier otro grupo.</p>
<div class="ug-usecase"><p class="ug-usecase-title">Ejemplo: un compás de tresillos de negra en 4/4</p>
<ol>
<li>Selecciona el primer silencio y pulsa <kbd>2</kbd> para una blanca, para que el grupo ocupe dos tiempos.</li>
<li>Pulsa <kbd>⌥</kbd><kbd>⌘</kbd><kbd>3</kbd> y escribe tres notas.</li>
<li>Repítelo para la segunda mitad del compás.</li>
</ol></div>`,
        },
        {
          id: 'grace-cue',
          title: 'Notas de adorno y notas guía',
          html: `<p>En la pestaña <em>Nota</em>, las herramientas <em>Nota de adorno</em> y <em>Nota guía</em> hacen que las siguientes notas que escribas sean notas de adorno (con o sin barra) o pequeñas notas guía.</p>`,
        },
        {
          id: 'voices',
          title: 'Dos voces en un pentagrama',
          html: `<p>Cada pentagrama puede tener dos voces independientes, por ejemplo soprano y contralto en un mismo pentagrama. Elige <em>Voz 1</em> o <em>Voz 2</em> en la pestaña <em>Nota</em> antes de introducir notas. <kbd>⌥</kbd><kbd>↑</kbd> y <kbd>⌥</kbd><kbd>↓</kbd> mueven la selección entre las voces de un compás y luego entre pentagramas, así llegas a todas las líneas sin el ratón.</p>`,
        },
        {
          id: 'ties-slurs',
          title: 'Ligaduras de prolongación y de expresión',
          html: `<p>Selecciona una nota y pulsa <kbd>,</kbd> para ligarla a la siguiente nota de la misma altura, o <kbd>S</kbd> para una ligadura de expresión. Para una ligadura de expresión sobre varias notas, selecciónalas todas primero. Después puedes estirarla arrastrando sus extremos.</p>`,
        },
      ],
    },
    {
      id: 'selecting',
      title: 'Seleccionar y moverse por la partitura',
      sections: [
        {
          id: 'selecting-mouse',
          title: 'Seleccionar con el ratón',
          html: `<table class="ug-keys">
<tr><td>Clic</td><td>Selecciona una nota, un silencio o una marca</td></tr>
<tr><td>Clic en una parte vacía de un pentagrama</td><td>Selecciona todo el compás</td></tr>
<tr><td><kbd>⇧</kbd> + clic</td><td>Selecciona todo desde la selección actual hasta ahí</td></tr>
<tr><td><kbd>⌘</kbd> + clic</td><td>Añade una nota a la selección, o la quita</td></tr>
<tr><td>Arrastrar sobre la página</td><td>Selecciona todo lo que hay dentro del recuadro</td></tr>
</table>`,
        },
        {
          id: 'selecting-keyboard',
          title: 'Seleccionar con el teclado',
          html: `<table class="ug-keys">
<tr><td><kbd>←</kbd> <kbd>→</kbd></td><td>Nota anterior o siguiente</td></tr>
<tr><td><kbd>⇧</kbd><kbd>←</kbd> <kbd>⇧</kbd><kbd>→</kbd></td><td>Amplía o reduce la selección una nota</td></tr>
<tr><td><kbd>⇧</kbd><kbd>⌘</kbd><kbd>←</kbd> <kbd>⇧</kbd><kbd>⌘</kbd><kbd>→</kbd></td><td>Amplía la selección hasta el borde del compás y luego compás a compás</td></tr>
<tr><td><kbd>⌘</kbd><kbd>A</kbd></td><td>Seleccionar todo</td></tr>
<tr><td><kbd>⇧</kbd><kbd>⌘</kbd><kbd>A</kbd></td><td>Seleccionar similares (consulta más abajo)</td></tr>
<tr><td><kbd>Esc</kbd></td><td>Quitar la selección</td></tr>
</table>`,
        },
        {
          id: 'navigation',
          title: 'Saltar por la partitura',
          html: `<table class="ug-keys">
<tr><td><kbd>⌘</kbd><kbd>←</kbd> <kbd>⌘</kbd><kbd>→</kbd></td><td>Inicio del compás anterior o siguiente</td></tr>
<tr><td><kbd>⌘</kbd><kbd>Inicio</kbd> <kbd>⌘</kbd><kbd>Fin</kbd></td><td>Inicio o final de la partitura</td></tr>
<tr><td><kbd>⌥</kbd><kbd>⌘</kbd><kbd>G</kbd></td><td>Ir al compás: escribe un número de compás y pulsa Intro</td></tr>
<tr><td><kbd>⌥</kbd><kbd>↑</kbd> <kbd>⌥</kbd><kbd>↓</kbd></td><td>La voz o el pentagrama de arriba o de abajo</td></tr>
</table>
<p>Funcionan incluso sin nada seleccionado, y la partitura se desplaza para seguirte. <em>Ir al compás</em> usa los números de compás impresos en la partitura, así que un compás de anacrusa cuenta tal como lo ves.</p>`,
        },
        {
          id: 'select-similar',
          title: 'Seleccionar similares y filtros de selección',
          html: `<p><kbd>⇧</kbd><kbd>⌘</kbd><kbd>A</kbd> selecciona todas las notas del pentagrama si hay una nota seleccionada, o todos los silencios si hay un silencio seleccionado. Vuelve a pulsarlo para extenderlo a toda la partitura.</p>
<p>Los filtros de <em>Edición → Filtrar la selección</em> reducen lo que está seleccionado: <em>Conservar la voz 1</em> (<kbd>⇧</kbd><kbd>⌥</kbd><kbd>⌘</kbd><kbd>1</kbd>), <em>Conservar la voz 2</em> (<kbd>⇧</kbd><kbd>⌥</kbd><kbd>⌘</kbd><kbd>2</kbd>) y <em>Solo notas</em>.</p>
<div class="ug-usecase"><p class="ug-usecase-title">Ejemplo: poner staccato a todas las notas de una melodía, pero no a los silencios</p>
<ol>
<li>Haz clic en el primer compás de la melodía y <kbd>⇧</kbd> + clic en el último.</li>
<li>Elige <em>Edición → Filtrar la selección → Solo notas</em>.</li>
<li>Pulsa <kbd>⌥</kbd><kbd>S</kbd>.</li>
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
          title: 'Copiar, cortar, pegar y repetir',
          html: `<p>Selecciona notas o compases enteros y usa <kbd>⌘</kbd><kbd>C</kbd>, <kbd>⌘</kbd><kbd>X</kbd> y <kbd>⌘</kbd><kbd>V</kbd>. Pegar escribe encima de la música a partir de la nota seleccionada. Los compases copiados como compases conservan los cambios de clave, de armadura y de indicación de compás donde importan.</p>
<p><kbd>R</kbd> repite la selección justo después de sí misma: la forma más rápida de escribir un patrón repetido.</p>`,
        },
        {
          id: 'deleting',
          title: 'Borrar',
          html: `<ul>
<li><kbd>Supr</kbd> o <kbd>⌫</kbd> convierte las notas seleccionadas en silencios y mantiene el ritmo del compás.</li>
<li>Con compases enteros seleccionados, <kbd>Supr</kbd> los elimina de la partitura.</li>
<li><kbd>⌘</kbd><kbd>⌫</kbd> <em>borra y cierra el hueco</em>: las notas seleccionadas desaparecen, el resto del compás retrocede y unos silencios llenan el final del compás.</li>
</ul>`,
        },
        {
          id: 'paste-variants',
          title: 'Pegar a la mitad o al doble de duración, e intercambiar con el portapapeles',
          html: `<p>Las otras formas de pegar están en <em>Edición → Otras formas de pegar</em>:</p>
<ul>
<li><strong>Pegar a la mitad de duración</strong> (<kbd>⌥</kbd><kbd>⌘</kbd><kbd>V</kbd>) pega el portapapeles con cada nota y silencio a la mitad de su duración: las corcheas pasan a semicorcheas.</li>
<li><strong>Pegar al doble de duración</strong> (<kbd>⇧</kbd><kbd>⌥</kbd><kbd>⌘</kbd><kbd>V</kbd>) lo pega al doble: las corcheas pasan a negras. Las notas que cruzan una barra de compás se ligan.</li>
<li><strong>Intercambiar con el portapapeles</strong> (<kbd>⇧</kbd><kbd>⌘</kbd><kbd>X</kbd>) pega sobre la selección y pone en el portapapeles lo que ha sustituido.</li>
</ul>
<div class="ug-usecase"><p class="ug-usecase-title">Ejemplo: recuperar un tema por aumentación</p>
<ol>
<li>Selecciona los compases del tema y pulsa <kbd>⌘</kbd><kbd>C</kbd>.</li>
<li>Selecciona la primera nota del compás donde debe volver.</li>
<li>Pulsa <kbd>⇧</kbd><kbd>⌥</kbd><kbd>⌘</kbd><kbd>V</kbd>: el tema vuelve el doble de lento.</li>
</ol></div>
<div class="ug-usecase"><p class="ug-usecase-title">Ejemplo: intercambiar dos frases de la misma duración</p>
<ol>
<li>Selecciona la frase A y córtala con <kbd>⌘</kbd><kbd>X</kbd>.</li>
<li>Selecciona el inicio de la frase B y pulsa <kbd>⇧</kbd><kbd>⌘</kbd><kbd>X</kbd>. Ahora A está donde estaba B, y B está en el portapapeles.</li>
<li>Selecciona donde empezaba A y pega con <kbd>⌘</kbd><kbd>V</kbd>.</li>
</ol></div>`,
        },
        {
          id: 'transposing',
          title: 'Transportar',
          html: `<ul>
<li>Con notas seleccionadas, <kbd>↑</kbd> y <kbd>↓</kbd> las mueven un grado de la escala, <kbd>⇧</kbd><kbd>↑</kbd> <kbd>⇧</kbd><kbd>↓</kbd> un semitono y <kbd>⌘</kbd><kbd>↑</kbd> <kbd>⌘</kbd><kbd>↓</kbd> una octava.</li>
<li><em>Transportar</em> (en la pestaña <em>Partitura</em> o en el panel de edición) mueve la música el número de semitonos que quieras. Con música seleccionada ofrece <em>Selección</em> o <em>Toda la partitura</em>; transportar una selección mantiene la armadura y mueve los cifrados de acorde con las notas. Transportar toda la partitura también cambia su tonalidad.</li>
<li><em>Sonido real</em>, en la pestaña <em>Partitura</em>, alterna los instrumentos transpositores entre la altura escrita y el sonido real.</li>
</ul>`,
        },
        {
          id: 'undo',
          title: 'Deshacer y rehacer',
          html: `<p><kbd>⌘</kbd><kbd>Z</kbd> deshace y <kbd>⇧</kbd><kbd>⌘</kbd><kbd>Z</kbd> (o <kbd>⌘</kbd><kbd>Y</kbd>) rehace. Después de deshacer, el cursor vuelve al punto que ha cambiado, y puedes seguir escribiendo desde ahí.</p>`,
        },
        {
          id: 'cross-staff',
          title: 'Notas entre pentagramas',
          html: `<p>En un pentagrama de piano, <kbd>⇧</kbd><kbd>⌘</kbd><kbd>↑</kbd> y <kbd>⇧</kbd><kbd>⌘</kbd><kbd>↓</kbd> mueven las notas seleccionadas al pentagrama de arriba o de abajo sin cambiarlas de voz, útil para pasajes repartidos entre las manos. <kbd>⇧</kbd><kbd>⌘</kbd><kbd>⌫</kbd> las devuelve a su sitio.</p>`,
        },
      ],
    },
    {
      id: 'structure',
      title: 'Compases, armaduras y forma',
      sections: [
        {
          id: 'bars',
          title: 'Añadir y eliminar compases',
          html: `<p>La pestaña <em>Compases</em> añade un compás antes o después de la selección, o elimina los compases seleccionados. Mientras escribes casi no hace falta: escribir más allá del último compás añade compases nuevos automáticamente.</p>`,
        },
        {
          id: 'signatures',
          title: 'Indicaciones de compás, armaduras, claves y tempo',
          html: `<ul>
<li><kbd>⌘</kbd><kbd>M</kbd> cambia la indicación de compás y <kbd>⌘</kbd><kbd>K</kbd> la armadura a partir del compás seleccionado.</li>
<li>Las claves, las indicaciones de tempo, el compás de anacrusa y los compases sin indicación de compás están en la pestaña <em>Compases</em>.</li>
<li>Haz clic en la indicación de tempo de arriba de la partitura, o en el título, para editarlos.</li>
</ul>`,
        },
        {
          id: 'repeats',
          title: 'Repeticiones, finales y barras de compás',
          html: `<p>La pestaña <em>Compases</em> tiene barras de repetición de inicio y final (con número de veces), primera, segunda y tercera casilla, <em>D.C.</em>, <em>D.S.</em>, segno, coda y <em>Fine</em>, y también barras dobles, finales, discontinuas y otras. La reproducción sigue las repeticiones.</p>`,
        },
        {
          id: 'breaks',
          title: 'Saltos de sistema y de página',
          html: `<p>Selecciona un compás y pulsa <kbd>Intro</kbd> para empezar un sistema nuevo después de él, o <kbd>⌘</kbd><kbd>Intro</kbd> para empezar una página nueva. Vuelve a pulsar las mismas teclas para quitar el salto.</p>`,
        },
        {
          id: 'movements',
          title: 'Movimientos',
          html: `<p>Un <em>Salto de movimiento</em> (en <em>Compases → Saltos</em>) empieza un movimiento nuevo en el compás seleccionado, con su número, título, tempo, armadura e indicación de compás, y opcionalmente una página nueva. En una partitura con varios movimientos, el <em>Panel de movimientos</em> de la derecha los lista: haz clic en uno para ir a él, arrástralos para reordenarlos u oculta un movimiento en el que no trabajas.</p>
<div class="ug-usecase"><p class="ug-usecase-title">Ejemplo: una sonatina en tres movimientos</p>
<ol>
<li>Escribe el primer movimiento.</li>
<li>Selecciona el compás posterior a su último compás y elige <em>Salto de movimiento</em>. Dale el número II y el título «Andante».</li>
<li>Fija la nueva armadura y la nueva indicación de compás con <kbd>⌘</kbd><kbd>K</kbd> y <kbd>⌘</kbd><kbd>M</kbd>; solo afectan a este movimiento.</li>
<li>Repítelo para el tercer movimiento y usa el Panel de movimientos para pasar de uno a otro.</li>
</ol></div>`,
        },
      ],
    },
    {
      id: 'markings',
      title: 'Articulaciones, matices y líneas',
      sections: [
        {
          id: 'articulations',
          title: 'Articulaciones',
          html: `<p>Selecciona notas y pulsa:</p>
<table class="ug-keys">
<tr><td><kbd>⌥</kbd><kbd>S</kbd></td><td>Staccato</td></tr>
<tr><td><kbd>⌥</kbd><kbd>A</kbd></td><td>Acento</td></tr>
<tr><td><kbd>⌥</kbd><kbd>T</kbd></td><td>Tenuto</td></tr>
<tr><td><kbd>⌥</kbd><kbd>F</kbd></td><td>Calderón</td></tr>
<tr><td><kbd>⌥</kbd><kbd>M</kbd></td><td>Marcato <em>(notación completa)</em></td></tr>
<tr><td><kbd>⌥</kbd><kbd>I</kbd></td><td>Staccatissimo <em>(notación completa)</em></td></tr>
</table>
<p>Vuelve a pulsar el mismo atajo para quitarla. Las pestañas <em>Nota</em> y <em>Expresión</em> tienen el juego completo, con cesuras, respiraciones y articulaciones de jazz.</p>`,
        },
        {
          id: 'dynamics-hairpins',
          title: 'Matices y reguladores',
          html: `<p>La pestaña <em>Expresión</em> tiene matices de <em>ppp</em> a <em>fff</em>, <em>sfz</em> y <em>fp</em>, y reguladores de crescendo y diminuendo (o sus formas escritas, <em>cresc.</em> y <em>dim.</em>). Selecciona las notas que debe abarcar un regulador antes de elegirlo. La reproducción respeta los matices.</p>`,
        },
        {
          id: 'ornaments-techniques',
          title: 'Ornamentos, arcadas y técnicas',
          html: `<p>Con la notación completa visible, la pestaña <em>Ornamentos</em> añade trinos (<kbd>⌥</kbd><kbd>R</kbd>), mordentes (<kbd>⌥</kbd><kbd>O</kbd>), grupetos (<kbd>⌥</kbd><kbd>U</kbd>) y trémolos, y arcadas: arco abajo y arco arriba (<kbd>⌥</kbd><kbd>V</kbd>, <kbd>⇧</kbd><kbd>⌥</kbd><kbd>V</kbd>). Las técnicas de interpretación como <em>pizz.</em>, <em>arco</em> y <em>con sord.</em> están en la pestaña <em>Texto</em>.</p>`,
        },
        {
          id: 'lines',
          title: 'Líneas: pedal, octava, glissando y más',
          html: `<p>La pestaña <em>Líneas</em> añade pedal de resonancia y otros pedales de piano, líneas de 8va y 8vb, líneas de trino, glissandos, arpegios y trémolos entre notas. Selecciona primero las notas que debe cubrir la línea. Arrastra los extremos de una línea seleccionada para estirarla.</p>`,
        },
        {
          id: 'engraving',
          title: 'Cabezas de nota, plicas, barras y colores',
          html: `<p>La pestaña <em>Grabado</em> cambia el aspecto de las notas sin cambiar cómo suenan: formas de cabeza de nota, dirección de las plicas, barrado (unir o romper las barras), opciones del pentagrama y colores de nota, útiles para enseñar. Las alteraciones de cortesía y entre paréntesis están en la pestaña <em>Nota</em>.</p>`,
        },
      ],
    },
    {
      id: 'text',
      title: 'Texto, letra y cifrados de acorde',
      sections: [
        {
          id: 'lyrics',
          title: 'Letra',
          html: `<p>Selecciona la primera nota y pulsa <kbd>⌘</kbd><kbd>L</kbd> (o elige <em>Letra</em> en la pestaña <em>Texto</em>). Escribe una sílaba y luego:</p>
<table class="ug-keys">
<tr><td><kbd>Espacio</kbd></td><td>Nota siguiente</td></tr>
<tr><td><kbd>-</kbd></td><td>Guion hacia la sílaba siguiente, y nota siguiente</td></tr>
<tr><td><kbd>Intro</kbd></td><td>Empieza otra estrofa bajo la misma nota</td></tr>
<tr><td><kbd>Esc</kbd></td><td>Deja de escribir letra</td></tr>
</table>`,
        },
        {
          id: 'chord-symbols',
          title: 'Cifrados de acorde',
          html: `<p>Selecciona la nota donde va el primer acorde y pulsa <kbd>⇧</kbd><kbd>⌘</kbd><kbd>K</kbd> (o elige <em>Añadir un cifrado</em> en la pestaña <em>Texto</em>). Se abre un recuadro encima del pentagrama. Escribe el acorde —<em>C</em>, <em>Am7</em>, <em>F/A</em>, <em>Bb7sus4</em>, o con los nombres de nota que uses— y luego:</p>
<table class="ug-keys">
<tr><td><kbd>Espacio</kbd></td><td>Nota o tiempo siguiente (<kbd>⇧</kbd><kbd>Espacio</kbd> vuelve atrás)</td></tr>
<tr><td><kbd>Tab</kbd></td><td>Inicio del compás siguiente (<kbd>⇧</kbd><kbd>Tab</kbd> vuelve atrás)</td></tr>
<tr><td><kbd>Intro</kbd></td><td>Terminar</td></tr>
<tr><td><kbd>Esc</kbd></td><td>Salir sin guardar el acorde que estás escribiendo</td></tr>
</table>
<p>Cuando transportas una selección, sus cifrados de acorde se mueven con ella. Haz clic en un cifrado existente para editarlo.</p>
<div class="ug-usecase"><p class="ug-usecase-title">Ejemplo: una partitura de melodía y acordes</p>
<ol>
<li>Escribe la melodía.</li>
<li>Selecciona su primera nota y pulsa <kbd>⇧</kbd><kbd>⌘</kbd><kbd>K</kbd>.</li>
<li>Escribe <em>C</em>, <kbd>Tab</kbd>, <em>Am</em>, <kbd>Tab</kbd>, <em>F</em>, <kbd>Espacio</kbd>, <em>G7</em>, <kbd>Intro</kbd>: un acorde por compás, y dos en el tercero.</li>
</ol></div>`,
        },
        {
          id: 'other-text',
          title: 'Texto de pentagrama, letras de ensayo y análisis',
          html: `<p>La pestaña <em>Texto</em> también tiene texto de pentagrama (para un pentagrama), texto de sistema (para todos), letras de ensayo, digitaciones y marcas de análisis: cifrado romano, bajo cifrado y baqueteo.</p>`,
        },
        {
          id: 'chord-charts',
          title: 'Cuadros de acordes',
          html: `<p>En una partitura de tipo cuadro de acordes, selecciona un compás y escribe directamente el acorde; <kbd>Intro</kbd> pasa al compás siguiente, así que puedes escribir todo el cuadro de una vez.</p>`,
        },
      ],
    },
    {
      id: 'guitar',
      title: 'Guitarra y tablatura',
      sections: [
        {
          id: 'tablature',
          title: 'Escribir tablatura',
          html: `<p>En un pentagrama de tablatura, las teclas numéricas escriben números de traste:</p>
<table class="ug-keys">
<tr><td><kbd>0</kbd>–<kbd>9</kbd></td><td>Número de traste en la cuerda actual (escribe dos cifras rápido para los trastes por encima del 9)</td></tr>
<tr><td><kbd>⌘</kbd><kbd>↑</kbd> <kbd>⌘</kbd><kbd>↓</kbd></td><td>Pasa la nota a la cuerda de al lado manteniendo la altura</td></tr>
<tr><td><kbd>⇧</kbd> + número</td><td>Duración (como hacen los números solos en un pentagrama normal)</td></tr>
<tr><td><kbd>;</kbd></td><td>Silencio</td></tr>
</table>
<p>La pestaña <em>Guitarra</em> tiene ligados ascendentes y descendentes, bends, slides, palm mute y armónicos.</p>`,
        },
      ],
    },
    {
      id: 'percussion',
      title: 'Percusión',
      sections: [
        {
          id: 'drum-entry',
          title: 'Escribir batería',
          html: `<p>En un pentagrama de batería, las teclas de letra nombran tambores en lugar de alturas, y cada tambor se escribe en su línea, con su cabeza de nota:</p>
<table class="ug-keys">
<tr><td><kbd>A</kbd></td><td>Charles</td></tr>
<tr><td><kbd>B</kbd></td><td>Bombo</td></tr>
<tr><td><kbd>C</kbd></td><td>Crash</td></tr>
<tr><td><kbd>D</kbd></td><td>Caja</td></tr>
<tr><td><kbd>E</kbd></td><td>Ride</td></tr>
<tr><td><kbd>F</kbd></td><td>Tom de pie</td></tr>
<tr><td><kbd>G</kbd></td><td>Tom agudo</td></tr>
<tr><td><kbd>⇧</kbd> + letra</td><td>Añade ese tambor al tiempo que acabas de escribir (charles y bombo a la vez)</td></tr>
<tr><td><kbd>↑</kbd> <kbd>↓</kbd></td><td>Cambia el tambor por el siguiente de la batería, arriba o abajo: caja a cross-stick, ride a campana del ride, charles a charles abierto</td></tr>
</table>
<p>Las manos y los pies se escriben en dos voces, como se leen las partituras de batería: platos, caja y toms con las plicas hacia arriba, el bombo y el charles de pie con las plicas hacia abajo. Escribes el ritmo tiempo a tiempo y cada tambor va a su voz.</p>
<p>Mientras el cursor está en un pentagrama de batería, aparece una pestaña <em>Batería</em> bajo <em>Nota</em>, con todos los tambores por su nombre. Haz clic en uno para escribirlo, o <kbd>⇧</kbd>-clic para añadirlo al tiempo. Al hacer clic en el pentagrama se escribe el tambor de esa línea.</p>
<p>En un instrumento de una sola línea (caja, triángulo, platillos…) cualquier letra escribe el instrumento.</p>
<p>La caja china tiene dos bloques en dos líneas: <kbd>C</kbd> escribe el agudo en la línea de arriba, <kbd>A</kbd> el grave en la de abajo, y <kbd>↑</kbd> <kbd>↓</kbd> cambian de uno a otro.</p>
<p>Bajo los tambores, la pestaña reúne lo que más usan los bateristas, con los mismos botones que en las otras pestañas: <em>Golpes</em> (acento, marcato, staccato, golpe apagado o choke <kbd>+</kbd>, abierto <kbd>o</kbd>, nota fantasma entre paréntesis), <em>Redobles</em> (de uno a tres trazos de trémolo y el redoble de presión, una Z en la plica), <em>Flams y drags</em> (notas de adorno), <em>Manos y voces</em> y <em>Repeticiones y tiempo</em> (repeticiones de compás y barras). La caja también tiene rimshot (cabeza tachada), el triángulo un golpe apagado (con <kbd>+</kbd>) y el platillo suspendido la campana.</p>
<p>Los timbales se escriben sin armadura, como es habitual: cada alteración se escribe en su nota.</p>
<p>Al pasar el ratón por el pentagrama se ve el tambor que escribiría un clic, con su nombre. Escribir sobre una nota la sustituye por el tambor, manteniendo su ritmo; en modo inserción el tambor desplaza lo que viene después, en las dos voces.</p>
<p>Una batería electrónica o un controlador de pads funciona como un teclado MIDI: cada pad escribe su tambor, y los pads tocados a la vez van al mismo tiempo.</p>
<p>Activa <em>Imprimir la leyenda de batería</em> en la pestaña <em>Batería</em> para imprimir una leyenda bajo el título: cada tambor que usa la partitura, en su línea, con su nombre.</p>`,
        },
      ],
    },
    {
      id: 'view',
      title: 'Disposición, vista y paneles',
      sections: [
        {
          id: 'views',
          title: 'Vistas y zoom',
          html: `<p>La pestaña <em>Partitura</em> alterna entre <em>Vista de página</em> (partitura clásica), <em>Vista continua</em> (desplazamiento continuo) y <em>Concierto</em> (dos páginas una junto a otra, ajustadas a la pantalla). Haz zoom con <kbd>⌘</kbd><kbd>+</kbd> y <kbd>⌘</kbd><kbd>-</kbd>; <kbd>⌘</kbd><kbd>0</kbd> lo restablece.</p>`,
        },
        {
          id: 'layout',
          title: 'Instrumentos, disposición y datos de la partitura',
          html: `<ul>
<li><em>Instrumentos</em> añade, elimina y reordena instrumentos y agrupa pentagramas con corchetes.</li>
<li><em>Disposición de la partitura</em> fija el espaciado de los pentagramas y los estilos; <em>Configuración de la página</em> fija el tamaño del papel y los márgenes.</li>
<li><em>Portada</em> añade una página de título.</li>
<li><em>Datos de la partitura</em> edita el título, el compositor, el letrista y otros datos (o haz clic en el título de la partitura).</li>
</ul>`,
        },
        {
          id: 'panels',
          title: 'Paneles',
          html: `<p><em>Edición → Paneles</em> tiene dos interruptores:</p>
<ul>
<li><strong>Panel de edición</strong> muestra u oculta la barra flotante junto a la selección. Todas sus acciones también están en el teclado y en la barra lateral.</li>
<li><strong>Panel de movimientos</strong> muestra u oculta la lista de movimientos a la derecha de una partitura con varios movimientos.</li>
</ul>
<p>El navegador recuerda tu elección.</p>`,
        },
      ],
    },
    {
      id: 'playback-export',
      title: 'Reproducción, guardar y exportar',
      sections: [
        {
          id: 'playback',
          title: 'Reproducción',
          html: `<p><kbd>Espacio</kbd> reproduce y detiene. La reproducción empieza en la selección, sigue las repeticiones y los matices, y la partitura se desplaza mientras suena. El menú <em>Opciones de reproducción</em>, junto al botón de reproducir, tiene el metrónomo, la velocidad, el swing, la reverberación y la <em>Mesa de mezclas</em> (volumen, posición estéreo y reverberación por instrumento). Los pedales pasapáginas pueden pasar páginas mientras tocas.</p>`,
        },
        {
          id: 'saving-exporting',
          title: 'Guardar y exportar',
          html: `<p><kbd>⌘</kbd><kbd>S</kbd> guarda la partitura en tu biblioteca. <em>Exportar la partitura</em>, en la pestaña <em>Partitura</em>, descarga MusicXML (para abrirla en otros programas de notación), MIDI, MP3 o PDF. La exportación a PDF (<kbd>⌘</kbd><kbd>P</kbd>) es una función Premium.</p>`,
        },
      ],
    },
    {
      id: 'shortcuts',
      title: 'Referencia de atajos de teclado',
      sections: [
        {
          id: 'shortcut-table',
          title: 'Todos los atajos',
          html: `<table class="ug-keys">
<tr><th colspan="2">Escribir notas</th></tr>
<tr><td><kbd>A</kbd>–<kbd>G</kbd></td><td>Introducir una nota</td></tr>
<tr><td><kbd>⇧</kbd> + <kbd>A</kbd>–<kbd>G</kbd></td><td>Añadir una nota al acorde</td></tr>
<tr><td><kbd>1</kbd>–<kbd>6</kbd></td><td>De redonda a fusa</td></tr>
<tr><td><kbd>.</kbd></td><td>Puntillo</td></tr>
<tr><td><kbd>0</kbd></td><td>Silencio</td></tr>
<tr><td><kbd>+</kbd> <kbd>-</kbd> <kbd>=</kbd></td><td>Sostenido, bemol, becuadro</td></tr>
<tr><td><kbd>J</kbd></td><td>Cambio enarmónico</td></tr>
<tr><td><kbd>⌥</kbd><kbd>2</kbd>–<kbd>9</kbd></td><td>Añadir un intervalo por encima</td></tr>
<tr><td><kbd>⌥</kbd><kbd>⌘</kbd><kbd>2</kbd>–<kbd>9</kbd></td><td>Grupo irregular</td></tr>
<tr><td><kbd>[</kbd> <kbd>]</kbd></td><td>Dividir o duplicar la duración</td></tr>
<tr><td><kbd>,</kbd> / <kbd>S</kbd></td><td>Ligadura de prolongación / de expresión</td></tr>
<tr><th colspan="2">Altura</th></tr>
<tr><td><kbd>↑</kbd> <kbd>↓</kbd></td><td>Subir o bajar un grado</td></tr>
<tr><td><kbd>⇧</kbd><kbd>↑</kbd> <kbd>⇧</kbd><kbd>↓</kbd></td><td>Subir o bajar un semitono</td></tr>
<tr><td><kbd>⌘</kbd><kbd>↑</kbd> <kbd>⌘</kbd><kbd>↓</kbd></td><td>Subir o bajar una octava</td></tr>
<tr><td><kbd>⇧</kbd><kbd>⌘</kbd><kbd>↑</kbd> <kbd>⇧</kbd><kbd>⌘</kbd><kbd>↓</kbd></td><td>Al pentagrama de arriba o de abajo</td></tr>
<tr><th colspan="2">Seleccionar y moverse</th></tr>
<tr><td><kbd>←</kbd> <kbd>→</kbd></td><td>Nota anterior o siguiente</td></tr>
<tr><td><kbd>⇧</kbd><kbd>←</kbd> <kbd>⇧</kbd><kbd>→</kbd></td><td>Ampliar la selección una nota</td></tr>
<tr><td><kbd>⇧</kbd><kbd>⌘</kbd><kbd>←</kbd> <kbd>⇧</kbd><kbd>⌘</kbd><kbd>→</kbd></td><td>Ampliar la selección un compás</td></tr>
<tr><td><kbd>⌘</kbd><kbd>←</kbd> <kbd>⌘</kbd><kbd>→</kbd></td><td>Compás anterior o siguiente</td></tr>
<tr><td><kbd>⌘</kbd><kbd>Inicio</kbd> <kbd>⌘</kbd><kbd>Fin</kbd></td><td>Inicio o final de la partitura</td></tr>
<tr><td><kbd>⌥</kbd><kbd>⌘</kbd><kbd>G</kbd></td><td>Ir al compás</td></tr>
<tr><td><kbd>⌥</kbd><kbd>↑</kbd> <kbd>⌥</kbd><kbd>↓</kbd></td><td>Voz o pentagrama de arriba o de abajo</td></tr>
<tr><td><kbd>⌘</kbd><kbd>A</kbd> / <kbd>⇧</kbd><kbd>⌘</kbd><kbd>A</kbd></td><td>Seleccionar todo / seleccionar similares</td></tr>
<tr><td><kbd>⇧</kbd><kbd>⌥</kbd><kbd>⌘</kbd><kbd>1</kbd> / <kbd>2</kbd></td><td>Conservar solo la voz 1 / la voz 2</td></tr>
<tr><td><kbd>Esc</kbd></td><td>Quitar la selección</td></tr>
<tr><th colspan="2">Editar</th></tr>
<tr><td><kbd>⌘</kbd><kbd>C</kbd> <kbd>⌘</kbd><kbd>X</kbd> <kbd>⌘</kbd><kbd>V</kbd></td><td>Copiar, cortar, pegar</td></tr>
<tr><td><kbd>⌥</kbd><kbd>⌘</kbd><kbd>V</kbd> / <kbd>⇧</kbd><kbd>⌥</kbd><kbd>⌘</kbd><kbd>V</kbd></td><td>Pegar a mitad / al doble de duración</td></tr>
<tr><td><kbd>⇧</kbd><kbd>⌘</kbd><kbd>X</kbd></td><td>Intercambiar con el portapapeles</td></tr>
<tr><td><kbd>R</kbd></td><td>Repetir la selección</td></tr>
<tr><td><kbd>Supr</kbd></td><td>Borrar (las notas pasan a silencios; los compases enteros se eliminan)</td></tr>
<tr><td><kbd>⌘</kbd><kbd>⌫</kbd></td><td>Borrar y cerrar el hueco</td></tr>
<tr><td><kbd>⌘</kbd><kbd>Z</kbd> / <kbd>⇧</kbd><kbd>⌘</kbd><kbd>Z</kbd></td><td>Deshacer / rehacer</td></tr>
<tr><th colspan="2">Partitura</th></tr>
<tr><td><kbd>⌘</kbd><kbd>K</kbd> / <kbd>⌘</kbd><kbd>M</kbd></td><td>Armadura / indicación de compás</td></tr>
<tr><td><kbd>⌘</kbd><kbd>L</kbd></td><td>Letra</td></tr>
<tr><td><kbd>⇧</kbd><kbd>⌘</kbd><kbd>K</kbd></td><td>Cifrados de acorde</td></tr>
<tr><td><kbd>Intro</kbd> / <kbd>⌘</kbd><kbd>Intro</kbd></td><td>Salto de sistema / salto de página</td></tr>
<tr><td><kbd>Espacio</kbd></td><td>Reproducir o detener</td></tr>
<tr><td><kbd>⌘</kbd><kbd>+</kbd> <kbd>⌘</kbd><kbd>-</kbd> <kbd>⌘</kbd><kbd>0</kbd></td><td>Acercar, alejar, restablecer el zoom</td></tr>
<tr><td><kbd>⌘</kbd><kbd>F</kbd></td><td>Buscar comandos</td></tr>
<tr><td><kbd>?</kbd></td><td>Mostrar todos los atajos</td></tr>
</table>`,
        },
        {
          id: 'custom-shortcuts',
          title: 'Personalizar los atajos',
          html: `<p>Pulsa <kbd>?</kbd> para abrir la lista de atajos. Elige un perfil —<em>ScoreLabs</em>, <em>MuseScore</em> o <em>Noteflight</em>— para usar las teclas numéricas como en esos programas, o haz clic en cualquier atajo y pulsa teclas nuevas para cambiarlo. Las letras A–G siempre quedan reservadas para escribir notas.</p>`,
        },
      ],
    },
  ],
};

import { HarnessResult, runAllCases } from './harmonizeFixtures';

/** Renders the real-model harness results into the page, and parks them on window for Playwright. */

declare global {
  interface Window {
    __harmonizeResults?: HarnessResult[];
    __harmonizeDone?: boolean;
  }
}

const output = document.getElementById('output')!;
const status = document.getElementById('status')!;

const midiToName = (midi: number) => {
  const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  return `${names[midi % 12]}${Math.floor(midi / 12) - 1}`;
};

const render = (result: HarnessResult) => {
  const section = document.createElement('section');
  section.className = result.pass ? 'case pass' : 'case fail';

  const voices = (result.voices ?? [])
    .map(
      (voice) =>
        `<tr><th>${voice.part}</th><td>${voice.pitches
          .map((p) => (p === null ? '·' : midiToName(p)))
          .join(' ')}</td></tr>`,
    )
    .join('');

  section.innerHTML = `
    <h2>${result.pass ? '✓' : '✗'} ${result.name}</h2>
    <p class="what">${result.what}</p>
    <p class="meta">expected <code>${result.expected}</code> · got
      <code>${result.outcome === 'harmonized' ? 'harmonized' : (result.code ?? 'unknown error')}</code>
      · ${result.elapsedMs}ms</p>
    ${result.error ? `<p class="err">${result.error}</p>` : ''}
    ${voices ? `<table>${voices}</table>` : ''}
  `;

  if (result.musicXML) {
    const blob = new Blob([result.musicXML], { type: 'application/vnd.recordare.musicxml+xml' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `${result.name}.musicxml`;
    link.textContent = 'Download MusicXML';
    link.className = 'download';
    section.appendChild(link);
  }

  output.appendChild(section);
};

status.textContent = 'Loading the Coconet checkpoint (a few MB, first run is slowest)…';

runAllCases(render)
  .then((results) => {
    window.__harmonizeResults = results;
    window.__harmonizeDone = true;

    const passed = results.filter((r) => r.pass).length;
    status.textContent = `${passed}/${results.length} cases behaved as expected.`;
    status.className = passed === results.length ? 'ok' : 'bad';
  })
  .catch((err) => {
    window.__harmonizeDone = true;
    status.textContent = `Harness crashed: ${err instanceof Error ? err.message : String(err)}`;
    status.className = 'bad';
  });

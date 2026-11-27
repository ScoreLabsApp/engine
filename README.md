# ScoreLabs Engine

<img src="https://scorelabs.app/logo_green.svg" alt="ScoreLabs" width="260" />

**An open-source music notation engine for the web.** Render MusicXML as engraved sheet music on an HTML canvas, play it back, edit it, and export it, all in the browser. It is the engine behind [ScoreLabs](https://scorelabs.app), published under the GNU AGPL v3. Overview, licensing and FAQ: **[scorelabs.app/open-source](https://scorelabs.app/open-source)**.

![The ScoreLabs editor showing the first page of Beethoven's Moonlight Sonata](packages/viewer/docs/screenshots/score-editor.png)

| Package | What it is | npm |
|---|---|---|
| [`@scorelabs/core`](packages/core) | The music notation model (`Score`, `Part`, `Staff`, `Measure`, `Note`, `Pitch`, instruments) and a MusicXML importer. No UI, runs in Node and the browser. | [![npm](https://img.shields.io/npm/v/@scorelabs/core)](https://www.npmjs.com/package/@scorelabs/core) |
| [`@scorelabs/viewer`](packages/viewer) | A canvas score renderer and React component: layout and engraving, playback, an interactive editor, a piano-roll / waterfall view, MIDI input, and MusicXML, MIDI, PDF and MP3 export. | [![npm](https://img.shields.io/npm/v/@scorelabs/viewer)](https://www.npmjs.com/package/@scorelabs/viewer) |

## Quick start

```bash
npm install @scorelabs/viewer @scorelabs/core
```

```tsx
import { MusicXMLParser } from '@scorelabs/core';

const score = new MusicXMLParser().parse(musicXmlString);
console.log(score.title, score.parts.length);
```

See [`packages/viewer/README.md`](packages/viewer/README.md) for rendering a score in a React app, and [scorelabs.app/open-source](https://scorelabs.app/open-source) for an overview of the engine and its licensing.

## What's inside

- **Engraving and layout:** line and page breaking, spacing, beaming, stems, collision avoidance, slurs, ties, tuplets, lyrics, chord symbols, tablature and percussion, drawn with the SMuFL font Bravura.
- **MusicXML in and out:** import `.xml`, `.musicxml` and compressed `.mxl`; export MusicXML, MIDI, PDF and MP3.
- **Playback:** a SoundFont synthesizer ([SpessaSynth](https://github.com/spessasus/SpessaSynth) with the MuseScore General SoundFont) with per-part mixing and a following cursor.
- **Editing:** note entry from the keyboard, a MIDI keyboard or a stylus; palettes for dynamics, articulations, ornaments and text; undo and redo.
- **Practice tools:** piano-roll / waterfall view, sight-reading, and audio-to-notes transcription with on-device ONNX models.

## Develop

```bash
git clone https://github.com/ScoreLabsApp/engine.git
cd engine
npm install
npm run build      # core, then the viewer library
npm test           # unit tests for both packages
npm run dev        # the viewer's standalone app at http://localhost:3000
```

## License

The ScoreLabs Engine is **free software under the [GNU Affero General Public License v3.0](LICENSE)**. You can use, study, change and share it, and build on it in your own projects, as long as you release your project's source code under the same license, including when people use it over a network.

**Building a closed-source or commercial product?** A commercial license lets you use the engine without the AGPL's obligations. See [COMMERCIAL.md](COMMERCIAL.md).

Third-party components keep their own licenses: see [NOTICE.md](NOTICE.md).

## Contributing

Issues and pull requests are welcome. This repository is a mirror of the packages as developed inside ScoreLabs: accepted pull requests are applied there and come back here with your authorship. Please read [CONTRIBUTING.md](CONTRIBUTING.md) first.

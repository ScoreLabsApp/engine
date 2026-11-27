# @scorelabs/viewer

<img src="https://scorelabs.app/logo_green.svg" alt="ScoreLabs Logo" width="300" />

`@scorelabs/viewer` is an open-source, canvas-based music notation renderer and interactive score viewer for the web. Give it MusicXML and it draws engraved sheet music you can play back, edit and export. It is the engine behind [ScoreLabs](https://scorelabs.app); read more at [scorelabs.app/open-source](https://scorelabs.app/open-source).

## Screenshots

![The ScoreLabs editor showing the first page of Beethoven's Moonlight Sonata, with the score menu open on the left](https://cdn.jsdelivr.net/npm/@scorelabs/viewer@1.7.0/docs/screenshots/score-editor.png)

_The editor rendering Beethoven's Moonlight Sonata (1st movement), imported from MusicXML._

![Pachelbel's Canon in D as a full score for strings and harpsichord, with tabs to switch to each individual part](https://cdn.jsdelivr.net/npm/@scorelabs/viewer@1.7.0/docs/screenshots/full-score-parts.png)

_A multi-instrument full score (Pachelbel's Canon), with tabs to view each part on its own._

## Features

- **High-Performance Canvas Rendering**: Renders complex musical scores beautifully and smoothly using HTML5 Canvas.
- **Dynamic Layout & Responsive Design**: Seamlessly adapts to different screen sizes, handling line breaks, page layouts, and dynamic spacing.
- **Interactive Editing**: Built-in palette tools for adding notes, texts, dynamics, articulations, and ornaments on the fly.
- **Playback & Audio**: Integrated playback capabilities powered by Tone.js and Soundfont-player, allowing you to listen to the score as it renders.
- **MIDI Integration**: Connect your MIDI devices to input notes directly or interact with the score during sight-reading.
- **Optical Music Recognition (OMR) Ready**: Fully integrated with the ScoreLabs AI OMR pipeline to parse, decode, and render scanned PDFs into interactive sheets.
- **Customizable**: Supports customizable themes, palettes, and rendering options to fit your application's design language.

## License

`@scorelabs/viewer` is open source under the **[GNU Affero General Public License v3.0](https://github.com/ScoreLabsApp/engine/blob/main/LICENSE)**. It is free to use, study, change and share, including in your own projects, as long as those projects are released under the AGPL too, with their source code available to their users (also when they use it over a network).

### Commercial license

Building a closed-source or commercial product? A commercial license lets you use `@scorelabs/viewer` without the AGPL's obligations, and covers the full interactive score editor (note entry, palettes, formatting, playback and export). See [COMMERCIAL.md](https://github.com/ScoreLabsApp/engine/blob/main/COMMERCIAL.md) or write to **[support@scorelabs.app](mailto:support@scorelabs.app)**.

## Source code

`@scorelabs/viewer` is developed in the open at **[github.com/ScoreLabsApp/engine](https://github.com/ScoreLabsApp/engine)**. Issues and pull requests are welcome.

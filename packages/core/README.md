# @scorelabs/core

<img src="https://scorelabs.app/logo_green.svg" alt="ScoreLabs Logo" width="300" />

Open-source core logic and models for music notation, used by [ScoreLabs](https://scorelabs.app) (see [scorelabs.app/open-source](https://scorelabs.app/open-source)). This package provides the foundational data structures and algorithms used across the ScoreLabs ecosystem, including the `Note` and `NoteSet` models, instrument definitions, and MusicXML importing capabilities.

## Screenshots

`@scorelabs/core` has no UI of its own: it is the score model behind [`@scorelabs/viewer`](https://www.npmjs.com/package/@scorelabs/viewer). These are scores parsed by its `MusicXMLParser` and rendered by the viewer.

![Beethoven's Moonlight Sonata, imported from MusicXML and rendered in the ScoreLabs editor](https://cdn.jsdelivr.net/npm/@scorelabs/viewer@1.7.0/docs/screenshots/score-editor.png)

![Pachelbel's Canon in D as a full score: one Score with six Parts, each with its own Staff](https://cdn.jsdelivr.net/npm/@scorelabs/viewer@1.7.0/docs/screenshots/full-score-parts.png)

## Installation

```bash
npm install @scorelabs/core
```

## Features

- **Comprehensive Music Models**: Strongly typed classes for `Score`, `Part`, `Staff`, `Measure`, `NoteSet`, `Note`, `Pitch`, and more.
- **MusicXML Import**: Robust `MusicXMLParser` to convert MusicXML files into ScoreLabs models.
- **Type Safety**: Written in TypeScript with complete type definitions.
- **Modular Architecture**: Designed to be platform-agnostic (Node.js and Browser).

## Usage

### Importing a MusicXML File

```typescript
import { MusicXMLParser } from '@scorelabs/core';

// Assuming you have the XML content as a string
const xmlContent = `<?xml version="1.0" ... >`;
const parser = new MusicXMLParser();
const score = parser.parse(xmlContent);

console.log(`Score Title: ${score.title}`);
console.log(`Number of Parts: ${score.parts.length}`);
```

### Working with Notes and NoteSets

The core model uses `NoteSet` to represent a collection of notes at a specific point data (e.g., a chord or a single note).

```typescript
import { Duration, Note, NoteSet, Pitch } from '@scorelabs/core';

// Create a C4 quarter note
const c4 = new Note(new Pitch('C', 4), Duration.Quarter);
const noteSet = new NoteSet([c4]);

// Transpose up a whole step
const d4Set = noteSet.transpose(2);

console.log(d4Set.pitch.toString()); // "D4"
```

## Architecture

The library is organized into two main modules:

- **`models/`**: Contains the data structures representing musical elements.
  - `Score`: The root object representing a musical piece.
  - `Part`: Represents a single instrument or voice within a score.
  - `Staff`: A collection of measures for a specific part.
  - `Measure`: Contains musical events like notes, rests, and directions.
  - `NoteSet`: A grouping of simultaneous `Note` objects (chords).
  - `Note`: The fundamental musical unit containing pitch, duration, and stylistic attributes.
- **`importers/`**: logic for importing external formats.
  - `MusicXMLParser`: Converts MusicXML data into the internal object model.

## Development

1.  **Clone the repository**: `git clone https://github.com/ScoreLabsApp/engine.git`
2.  **Install dependencies**: `npm install`
3.  **Build**: `npm run build`

## License

`@scorelabs/core` is open source under the **[GNU Affero General Public License v3.0](https://github.com/ScoreLabsApp/engine/blob/main/LICENSE)**. It is free to use, study, change and share, including in your own projects, as long as those projects are released under the AGPL too, with their source code available to their users (also when they use it over a network).

### Commercial license

Building a closed-source or commercial product? A commercial license lets you use `@scorelabs/core` without the AGPL's obligations, and covers the full interactive score editor (note entry, palettes, formatting, playback and export). See [COMMERCIAL.md](https://github.com/ScoreLabsApp/engine/blob/main/COMMERCIAL.md) or write to **[support@scorelabs.app](mailto:support@scorelabs.app)**.

## Source code

`@scorelabs/core` is developed in the open at **[github.com/ScoreLabsApp/engine](https://github.com/ScoreLabsApp/engine)**. Issues and pull requests are welcome.

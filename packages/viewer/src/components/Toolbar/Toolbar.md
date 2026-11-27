# ScoreLabs Toolbar Documentation

The Toolbar is the primary interface for editing musical scores in ScoreLabs. It supports two orientations: **Horizontal** (top-aligned, optimized for desktop) and **Vertical** (left-aligned, optimized for smaller screens or focused editing).

## Core Responsibilities

- **Notation Input**: Selection of durations, accidentals, articulations, and dynamics.
- **Score Structure**: Adding/removing measures, repeats, and signatures.
- **Engraving**: Adjusting layout, staff properties, and concert pitch.
- **Playback**: Transport controls, tempo, metronome, and volume.
- **Project Management**: Saving, exporting (PDF, MusicXML, MIDI, MP3), and history (Undo/Redo).

---

## Menu Structure

### 1. Note Menu

Focused on individual note properties.

- **Duration**: Whole, Half, Quarter, Eighth, Sixteenth, 32nd, 64th, 128th, 256th.
- **Accidentals**: Sharp, Natural, Flat, Double Sharp, Double Flat.
- **Dots**: Toggle for augmentation dots.
- **Rest Mode**: Toggles whether entry creates a note or a rest.
- **Noteheads**: Normal, Cross, Diamond, Triangle, Slash, Square.
- **Color**: Preset color palette for colorizing notes.
- **Entry Modifiers**: Grace notes, Cue notes.

### 2. Articulation & Ornaments

- **Articulations**: Staccato, Staccatissimo, Accent, Tenuto, Marcato, Portato, Legato.
- **Ornaments**: Trill, Mordent, Turn, Tremolo (1-4 strokes, measured/unmeasured).
- **Hairpins**: Crescendo, Decrescendo.
- **Slurs & Ties**: Phrase slurs and note ties.

### 3. Harmony

- **Dynamics**: ppp to fff, sfz, fp.
- **Chord Symbols**: Dialog-based chord entry.
- **Infill**: AI-powered harmonization/completion.
- **Chordify**: Automatic chord analysis.

### 4. Score & Layout

- **Signatures**: Key Signature, Time Signature, Clef, Tempo.
- **Measure Management**: Add before/after, Remove, Repeats.
- **Page Setup**: Page size, margins, orientation.
- **Instruments**: Part management, visibility, and synthesizer presets.
- **Concert Pitch**: Toggle for transposing instruments.

### 5. Playback & Tools

- **Transport**: Play, Stop, Seek.
- **Settings**: Playback Speed, Metronome, Swing.
- **Views**: Toggle Virtual Keyboard, Zoom Level (with Reset).
- **Learning**: Toggle "Piano Hero" / Learning Mode.

---

## Feature Gating

Many items in the toolbar are marked as **Premium**. The visibility and availability of these features are controlled by `premium_features.json` and the `isAdvanced` flag in `palette_buttons.json`.

- **Standard Palette**: Simplified view for basic editing.
- **Advanced Palette**: Expanded view with specialized notation and AI tools.

---

## Implementation Details

- **Main Component**: `NoteInputToolbar.tsx`
- **Configuration**: `packages/viewer/src/config/palette_buttons.json`
- **Icons**: Mix of MUI Icons and custom SVG components in `ToolbarIcons.tsx`.
- **Styles**: Glassmorphism and premium aesthetics defined in `ToolbarStyles.ts`.

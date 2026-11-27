import json
import os

OUTPUT_DIR = "/Users/jordibartolome/Personal/score/frontend/viewer/public/scores/score_tests"

def create_score(title, parts):
    return {
        "title": title,
        "parts": parts,
        "timeSignature": {"beats": 4, "beatType": 4},
        "keySignature": {"fifths": 0}
    }

def create_part(name, staves):
    return {
        "name": name,
        "staves": staves,
        "instrument": {
            "name": "Piano",
            "mainPitch": 0,
            "midiProgram": 0,
            "volume": 0.8
        }
    }

def create_staff(clef, measures):
    return {
        "clef": clef,
        "measures": measures
    }

def create_measure(notes, time_signature=None):
    measure = {
        "voices": [{"notes": notes}]
    }
    if time_signature:
        measure["timeSignature"] = time_signature
    return measure

def create_note(duration, pitch=None, is_rest=False, accidental=None, articulations=None, is_dotted=False):
    note = {
        "duration": duration
    }
    if is_rest:
        note["isRest"] = True
    else:
        # Calculate midiNumber if missing
        if pitch and "midiNumber" not in pitch:
            diatonic_to_chromatic = [0, 2, 4, 5, 7, 9, 11]
            midi = (pitch["octave"] + 1) * 12 + diatonic_to_chromatic[pitch["step"]] + pitch["alter"]
            pitch["midiNumber"] = midi
        note["pitch"] = pitch
    
    if is_dotted:
        note["isDotted"] = True
    
    if accidental:
        note["accidental"] = accidental
        
    if articulations:
        note["articulations"] = articulations
        
    return note

def create_chord(notes_info):
    """notes_info is a list of (duration, pitch_dict, accidental) tuples"""
    notes = []
    for dur, pitch, acc in notes_info:
        notes.append(create_note(dur, pitch, accidental=acc))
    return {"notes": notes}

# 1. Notes Test (Spread across measures with chords)
def generate_notes_test():
    measures = []
    
    # Single notes (Chromatic Scale with sharps)
    pitches = [
        (0, 4, 0, None), (0, 4, 1, "sharp"),
        (1, 4, 0, None), (1, 4, 1, "sharp"),
        (2, 4, 0, None),
        (3, 4, 0, None), (3, 4, 1, "sharp"),
        (4, 4, 0, None), (4, 4, 1, "sharp"),
        (5, 4, 0, None), (5, 4, 1, "sharp"),
        (6, 4, 0, None),
    ]
    
    for step, octave, alter, accidental in pitches:
        note = create_note("whole", {"step": step, "octave": octave, "alter": alter}, accidental=accidental)
        measures.append(create_measure([note]))
        
    # Single notes (Flats)
    flat_pitches = [
         (1, 4, -1, "flat"),
         (2, 4, -1, "flat"),
         (4, 4, -1, "flat"),
         (5, 4, -1, "flat"),
         (6, 4, -1, "flat"),
    ]
    for step, octave, alter, accidental in flat_pitches:
         note = create_note("whole", {"step": step, "octave": octave, "alter": alter}, accidental=accidental)
         measures.append(create_measure([note]))

    # Chords
    chords_data = [
        # C Major triad (C4, E4, G4)
        [("whole", {"step": 0, "octave": 4, "alter": 0}, None), 
         ("whole", {"step": 2, "octave": 4, "alter": 0}, None),
         ("whole", {"step": 4, "octave": 4, "alter": 0}, None)],
        # D Minor triad (D4, F4, A4)
        [("whole", {"step": 1, "octave": 4, "alter": 0}, None), 
         ("whole", {"step": 3, "octave": 4, "alter": 0}, None),
         ("whole", {"step": 5, "octave": 4, "alter": 0}, None)],
        # G7 (Partial: G4, B4, D5)
        [("whole", {"step": 4, "octave": 4, "alter": 0}, None), 
         ("whole", {"step": 6, "octave": 4, "alter": 0}, None),
         ("whole", {"step": 1, "octave": 5, "alter": 0}, None)],
        # Cluster (C4, D4)
        [("whole", {"step": 0, "octave": 4, "alter": 0}, None), 
         ("whole", {"step": 1, "octave": 4, "alter": 0}, None)],
        # Wide interval (C4, C5)
        [("whole", {"step": 0, "octave": 4, "alter": 0}, None), 
         ("whole", {"step": 0, "octave": 5, "alter": 0}, None)],
    ]

    for chord_info in chords_data:
        chord = create_chord(chord_info)
        measures.append(create_measure([chord]))

    staves = [create_staff("treble", measures)]
    parts = [create_part("Piano", staves)]
    return create_score("Notes Test", parts)

# 2. Durations Test
def generate_durations_test():
    durations = [
        "whole", "half", "quarter", "eighth", "sixteenth", "thirty-second", "sixty-fourth"
    ]
    
    measures = []
    for dur in durations:
        notes = []
        count = 1
        if dur == "eighth": count = 2
        elif dur == "sixteenth": count = 4
        elif dur == "thirty-second": count = 8
        elif dur == "sixty-fourth": count = 8
        
        for _ in range(count):
            notes.append(create_note(dur, {"step": 0, "octave": 4, "alter": 0}))
        measures.append(create_measure(notes))
        
        dotted_notes = []
        for _ in range(count):
             dotted_notes.append(create_note(dur, {"step": 2, "octave": 4, "alter": 0}, is_dotted=True))
        measures.append(create_measure(dotted_notes))

    staves = [create_staff("treble", measures)]
    parts = [create_part("Piano", staves)]
    return create_score("Durations Test", parts)

# 3. Rests Test (ONLY Rests)
def generate_rests_test():
    durations = [
        "whole", "half", "quarter", "eighth", "sixteenth", "thirty-second", "sixty-fourth"
    ]
    
    measures = []
    # Test all durations as pure rests
    for dur in durations:
        # Standard rests
        notes = []
        if dur == "whole": num = 1
        elif dur == "half": num = 2
        elif dur == "quarter": num = 4
        elif dur == "eighth": num = 8
        else: num = 4 # Keep it simple for short ones
        
        for _ in range(num):
            notes.append(create_note(dur, is_rest=True))
        measures.append(create_measure(notes))
        
        # Dotted rests
        dotted_notes = []
        if dur == "whole": num = 1
        elif dur == "half": num = 1
        elif dur == "quarter": num = 2
        else: num = 2
        
        for _ in range(num):
            dotted_notes.append(create_note(dur, is_rest=True, is_dotted=True))
        measures.append(create_measure(dotted_notes))

    staves = [create_staff("treble", measures)]
    parts = [create_part("Piano", staves)]
    return create_score("Rests Test", parts)

# 4. Articulations & Marks Test
def generate_articulations_test():
    measures = []
    
    # Standard Articulations
    articulations = [
        "staccato", "accent", "tenuto", "marcato", "fermata", "staccatissimo", "caesura", "breath-mark"
    ]
    
    # 1. Individual Articulations on different pitches/stems
    for art in articulations:
        notes = [
            create_note("quarter", {"step": 0, "octave": 4, "alter": 0}, articulations=[art]), # Up stem
            create_note("quarter", {"step": 6, "octave": 4, "alter": 0}, articulations=[art]), # Down stem
            create_note("quarter", {"step": 2, "octave": 4, "alter": 0}, articulations=[art]),
            create_note("quarter", {"step": 4, "octave": 4, "alter": 0}, articulations=[art])
        ]
        measures.append(create_measure(notes))
        
    # 2. Ornaments
    ornaments = ["trill", "mordent", "turn"]
    for orn in ornaments:
        notes = []
        for i in range(4):
            note = create_note("quarter", {"step": i*2, "octave": 4, "alter": 0})
            note["ornament"] = orn
            notes.append(note)
        measures.append(create_measure(notes))
        
    # 3. Bowing
    bowings = ["down-bow", "up-bow"]
    for bow in bowings:
        notes = []
        for i in range(4):
            note = create_note("quarter", {"step": i, "octave": 4, "alter": 0})
            note["bowing"] = bow
            notes.append(note)
        measures.append(create_measure(notes))
        
    # 4. Combinations
    combos = [
        ["staccato", "accent"],
        ["tenuto", "accent"],
        ["staccato", "fermata"],
        ["marcato", "staccato"]
    ]
    for combo in combos:
        notes = []
        for i in range(4):
            notes.append(create_note("quarter", {"step": i+1, "octave": 4, "alter": 0}, articulations=combo))
        measures.append(create_measure(notes))

    staves = [create_staff("treble", measures)]
    parts = [create_part("Piano", staves)]
    return create_score("Articulations Test", parts)

def generate_lyrics_test():
    measures = []
    
    # 1. Single Syllables
    notes = [
        create_note("quarter", {"step": 0, "octave": 4, "alter": 0}),
        create_note("quarter", {"step": 1, "octave": 4, "alter": 0}),
        create_note("quarter", {"step": 2, "octave": 4, "alter": 0}),
        create_note("quarter", {"step": 3, "octave": 4, "alter": 0})
    ]
    notes[0]["lyrics"] = ["One"]
    notes[1]["lyrics"] = ["word"]
    notes[2]["lyrics"] = ["per"]
    notes[3]["lyrics"] = ["note"]
    measures.append(create_measure(notes))
    
    # 2. Syllabic Hyphens (ma-ny syl-la-bles)
    notes2 = [
        create_note("quarter", {"step": 4, "octave": 4, "alter": 0}),
        create_note("quarter", {"step": 3, "octave": 4, "alter": 0}),
        create_note("quarter", {"step": 2, "octave": 4, "alter": 0}),
        create_note("quarter", {"step": 1, "octave": 4, "alter": 0})
    ]
    notes2[0]["lyrics"] = [{"text": "ma", "syllabic": "begin"}]
    notes2[1]["lyrics"] = [{"text": "ny", "syllabic": "end"}]
    notes2[2]["lyrics"] = [{"text": "syl", "syllabic": "begin"}]
    notes2[3]["lyrics"] = [{"text": "la", "syllabic": "middle"}]
    measures.append(create_measure(notes2))
    
    notes2b = [
        create_note("quarter", {"step": 0, "octave": 4, "alter": 0}),
        create_note("quarter", {"step": 1, "octave": 4, "alter": 0}),
        create_note("quarter", {"step": 2, "octave": 4, "alter": 0}),
        create_note("quarter", {"step": 3, "octave": 4, "alter": 0})
    ]
    notes2b[0]["lyrics"] = [{"text": "bles", "syllabic": "end"}]
    measures.append(create_measure(notes2b))

    # 3. Extensions (Melismas)
    notes3 = [
        create_note("half", {"step": 4, "octave": 4, "alter": 0}),
        create_note("quarter", {"step": 5, "octave": 4, "alter": 0}),
        create_note("quarter", {"step": 3, "octave": 4, "alter": 0})
    ]
    notes3[0]["lyrics"] = [{"text": "Amen", "isExtension": True}]
    # extension should continue until next note with lyrics or end of phrase
    measures.append(create_measure(notes3))
    
    # 4. Multiple Verses
    notes4 = [
        create_note("quarter", {"step": 0, "octave": 4, "alter": 0}),
        create_note("quarter", {"step": 1, "octave": 4, "alter": 0}),
        create_note("quarter", {"step": 2, "octave": 4, "alter": 0}),
        create_note("quarter", {"step": 4, "octave": 4, "alter": 0})
    ]
    notes4[0]["lyrics"] = ["Verse 1", "Verse 2"]
    notes4[1]["lyrics"] = ["is", "is"]
    notes4[2]["lyrics"] = ["here", "there"]
    measures.append(create_measure(notes4))

    staves = [create_staff("treble", measures)]
    parts = [create_part("Singer", staves)]
    return create_score("Lyrics Test", parts)

def main():
    if not os.path.exists(OUTPUT_DIR):
        os.makedirs(OUTPUT_DIR)
        
    tests = {
        "notes.json": generate_notes_test(),
        "durations.json": generate_durations_test(),
        "rests.json": generate_rests_test(),
        "articulations.json": generate_articulations_test(),
        "lyrics.json": generate_lyrics_test()
    }
    
    for filename, data in tests.items():
        path = os.path.join(OUTPUT_DIR, filename)
        with open(path, "w") as f:
            json.dump(data, f, indent=2)
        print(f"Generated {path}")

if __name__ == "__main__":
    main()

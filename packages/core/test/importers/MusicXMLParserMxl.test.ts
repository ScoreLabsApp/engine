import { DOMParser } from '@xmldom/xmldom';
import JSZip from 'jszip';
import { afterEach, describe, expect, it } from 'vitest';

import { MusicXMLParser } from '../../src/importers/MusicXMLParser';

const CONTAINER = `<?xml version="1.0" encoding="UTF-8"?>
<container><rootfiles><rootfile full-path="score.xml"/></rootfiles></container>`;

const SCORE = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <work><work-title>Zipped</work-title></work>
  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1"><measure number="1">
    <attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time>
      <clef><sign>G</sign><line>2</line></clef></attributes>
    <note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration><type>whole</type></note>
  </measure></part>
</score-partwise>`;

async function mxl(score: string): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file('META-INF/container.xml', CONTAINER);
  zip.file('score.xml', score);
  return zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' });
}

describe('MusicXMLParser .mxl unzip limit', () => {
  const defaultLimit = MusicXMLParser.MAX_MXL_ENTRY_BYTES;

  afterEach(() => {
    MusicXMLParser.MAX_MXL_ENTRY_BYTES = defaultLimit;
  });

  it('reads the score file named by container.xml', async () => {
    const xml = await MusicXMLParser.getXMLFromBinary(await mxl(SCORE), new DOMParser());
    expect(xml).toBe(SCORE);
  });

  it('refuses a score file that unzips past the limit (zip bomb)', async () => {
    MusicXMLParser.MAX_MXL_ENTRY_BYTES = 10_000;
    const bomb = SCORE.replace('<work>', `<!--${'0'.repeat(200_000)}--><work>`);
    const data = await mxl(bomb);
    expect(data.byteLength).toBeLessThan(10_000); // tiny on disk, large unzipped

    await expect(MusicXMLParser.getXMLFromBinary(data, new DOMParser())).rejects.toThrow(
      /unzips to more than 10000 bytes/,
    );
  });

  it('decodes multi-chunk UTF-8 scores without allocating a single joined ArrayBuffer', async () => {
    const repeated = '<!-- Clarinetto in Si♭ / Trombe in B♭ — ♫ -->'.repeat(4000);
    const largeUtf8Score = SCORE.replace('<work>', `${repeated}<work>`);
    const xml = await MusicXMLParser.getXMLFromBinary(await mxl(largeUtf8Score), new DOMParser());
    expect(xml).toBe(largeUtf8Score);
  });
});

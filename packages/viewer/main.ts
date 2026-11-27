import { MusicXMLParser } from './importers/MusicXMLParser';
import { DEFAULT_LAYOUT_CONFIG, LayoutConfig, calculateScoreLayout } from './layouts';
import { Score, ScoreJSON } from './models';
import { ScoreRenderer } from './rendering';
import sampleScoreData from './sample-score.json';

/**
 * Main Score Viewer component.
 */
class ScoreViewer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private score: Score;
  private config: LayoutConfig;
  private zoomLevel: number = 1;

  constructor(canvasId: string) {
    const canvas = document.getElementById(canvasId) as HTMLCanvasElement;

    if (!canvas) {
      throw new Error(`Canvas with id "${canvasId}" not found`);
    }

    this.canvas = canvas;
    const ctx = canvas.getContext('2d');

    if (!ctx) {
      throw new Error('Could not get 2D context');
    }
    this.ctx = ctx;

    // Load sample score
    this.score = Score.fromJSON(sampleScoreData as ScoreJSON);
    this.config = { ...DEFAULT_LAYOUT_CONFIG };

    this.render();
    this.setupControls();
    this.setupMenuHandlers();
  }

  /**
   * Render the score
   */
  render(): void {
    // Apply zoom to config
    const scaledConfig: LayoutConfig = {
      ...this.config,
      staffLineSpacing: this.config.staffLineSpacing * this.zoomLevel,
      pageWidth: this.config.pageWidth * this.zoomLevel,
      pageHeight: this.config.pageHeight * this.zoomLevel,
    };

    // Calculate layout
    const layout = calculateScoreLayout(this.score, scaledConfig);
    const page = layout.pages[0];
    if (!page) return;

    // Resize canvas
    this.canvas.width = page.width;
    this.canvas.height = page.height;

    // Enable high DPI rendering
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = page.width * dpr;
    this.canvas.height = page.height * dpr;
    this.canvas.style.width = `${page.width}px`;
    this.canvas.style.height = `${page.height}px`;
    this.ctx.scale(dpr, dpr);

    // Render
    const renderer = new ScoreRenderer(this.ctx, scaledConfig);
    renderer.render(this.score, layout, 0);

    // Update info text
    this.updateInfoText();
  }

  /**
   * Update the info text below the score
   */
  private updateInfoText(): void {
    const infoEl = document.getElementById('score-info');

    if (infoEl) {
      infoEl.textContent = `Rendering "${this.score.title}" by ${this.score.composer}`;
    }
  }

  /**
   * Setup zoom controls (buttons)
   */
  private setupControls(): void {
    const zoomInBtn = document.getElementById('zoom-in');
    const zoomOutBtn = document.getElementById('zoom-out');
    const resetBtn = document.getElementById('reset');

    zoomInBtn?.addEventListener('click', () => this.zoomIn());
    zoomOutBtn?.addEventListener('click', () => this.zoomOut());
    resetBtn?.addEventListener('click', () => this.resetZoom());
  }

  /**
   * Setup menu handlers
   */
  private setupMenuHandlers(): void {
    // File menu
    const menuOpen = document.getElementById('menu-open');
    const fileInput = document.getElementById('file-input') as HTMLInputElement;

    menuOpen?.addEventListener('click', () => {
      fileInput?.click();
    });

    fileInput?.addEventListener('change', (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];

      if (file) {
        this.loadFile(file);
      }
    });

    // View menu
    document.getElementById('menu-zoom-in')?.addEventListener('click', () => this.zoomIn());
    document.getElementById('menu-zoom-out')?.addEventListener('click', () => this.zoomOut());
    document.getElementById('menu-reset')?.addEventListener('click', () => this.resetZoom());

    // Help menu
    const aboutModal = document.getElementById('about-modal');
    const closeAbout = document.getElementById('close-about');

    document.getElementById('menu-about')?.addEventListener('click', () => {
      aboutModal?.classList.add('active');
    });

    closeAbout?.addEventListener('click', () => {
      aboutModal?.classList.remove('active');
    });

    aboutModal?.addEventListener('click', (e) => {
      if (e.target === aboutModal) {
        aboutModal.classList.remove('active');
      }
    });

    // Edit menu - Transpose
    this.setupTransposeHandlers();

    // Keyboard shortcuts
    const fileInput2 = fileInput; // Capture for closure
    document.addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey) {
        switch (e.key) {
          case 'o':
            e.preventDefault();
            fileInput2?.click();
            break;
          case 't':
            e.preventDefault();
            this.openTransposeDialog();
            break;
          case '=':
          case '+':
            e.preventDefault();
            this.zoomIn();
            break;
          case '-':
            e.preventDefault();
            this.zoomOut();
            break;
          case '0':
            e.preventDefault();
            this.resetZoom();
            break;
        }
      }
    });
  }

  /**
   * Setup transpose dialog handlers
   */
  private setupTransposeHandlers(): void {
    const transposeModal = document.getElementById('transpose-modal');
    const transposeValue = document.getElementById('transpose-value');
    const transposeHint = document.getElementById('transpose-hint');
    const transposeUp = document.getElementById('transpose-up');
    const transposeDown = document.getElementById('transpose-down');
    const transposeApply = document.getElementById('transpose-apply');
    const transposeCancel = document.getElementById('transpose-cancel');

    let currentTranspose = 0;

    const updateTransposeDisplay = () => {
      if (transposeValue) {
        transposeValue.textContent =
          currentTranspose >= 0 ? `+${currentTranspose}` : `${currentTranspose}`;
        if (currentTranspose === 0) transposeValue.textContent = '0';
      }
      if (transposeHint) {
        const keyNames = [
          'C',
          'C♯/D♭',
          'D',
          'D♯/E♭',
          'E',
          'F',
          'F♯/G♭',
          'G',
          'G♯/A♭',
          'A',
          'A♯/B♭',
          'B',
        ];
        const currentKey = (((this.score.keySignature.fifths * 7) % 12) + 12) % 12;
        const newKey = (currentKey + (currentTranspose % 12) + 12) % 12;
        transposeHint.textContent = `${keyNames[currentKey]} → ${keyNames[newKey]}`;
      }
    };

    // Open dialog
    document.getElementById('menu-transpose')?.addEventListener('click', () => {
      this.openTransposeDialog();
    });

    transposeUp?.addEventListener('click', () => {
      currentTranspose = Math.min(12, currentTranspose + 1);
      updateTransposeDisplay();
    });

    transposeDown?.addEventListener('click', () => {
      currentTranspose = Math.max(-12, currentTranspose - 1);
      updateTransposeDisplay();
    });

    transposeApply?.addEventListener('click', () => {
      if (currentTranspose !== 0) {
        this.score = this.score.transpose(currentTranspose);
        this.render();
      }
      currentTranspose = 0;
      transposeModal?.classList.remove('active');
    });

    transposeCancel?.addEventListener('click', () => {
      currentTranspose = 0;
      updateTransposeDisplay();
      transposeModal?.classList.remove('active');
    });

    transposeModal?.addEventListener('click', (e) => {
      if (e.target === transposeModal) {
        currentTranspose = 0;
        updateTransposeDisplay();
        transposeModal.classList.remove('active');
      }
    });
  }

  /**
   * Open transpose dialog
   */
  private openTransposeDialog(): void {
    const transposeModal = document.getElementById('transpose-modal');
    const transposeValue = document.getElementById('transpose-value');
    if (transposeValue) transposeValue.textContent = '0';
    transposeModal?.classList.add('active');
  }

  /**
   * Zoom in
   */
  zoomIn(): void {
    this.zoomLevel = Math.min(2, this.zoomLevel + 0.1);
    this.render();
  }

  /**
   * Zoom out
   */
  zoomOut(): void {
    this.zoomLevel = Math.max(0.5, this.zoomLevel - 0.1);
    this.render();
  }

  /**
   * Reset zoom
   */
  resetZoom(): void {
    this.zoomLevel = 1;
    this.render();
  }

  /**
   * Load a file (MusicXML or JSON)
   */
  private async loadFile(file: File): Promise<void> {
    try {
      const text = await file.text();

      if (file.name.endsWith('.json')) {
        // Load as Score JSON
        const data = JSON.parse(text) as ScoreJSON;
        this.loadScore(data);
      } else {
        // Load as MusicXML
        const parser = new MusicXMLParser();
        const data = parser.parse(text);
        let parsedScore = Score.fromJSON(data);
        parsedScore = Score.autoFitNoteSize(parsedScore);
        const finalScore = Score.checkAutoCoverPage(parsedScore);

        this.loadScore(finalScore.toJSON());
      }
    } catch (error) {
      console.error('Failed to load file:', error);
      alert(`Failed to load file: ${error}`);
    }
  }

  /**
   * Load a new score
   */
  loadScore(scoreData: ScoreJSON): void {
    this.score = Score.fromJSON(scoreData);
    this.zoomLevel = 1;
    this.render();
  }
}

// Initialize the viewer when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
  try {
    new ScoreViewer('score-canvas');
  } catch (error) {
    console.error('Failed to initialize Score Viewer:', error);
  }
});

export { ScoreViewer };

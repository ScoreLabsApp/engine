import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

import { StagePosition, clampStagePosition } from '../../../../models';
import type { OrchestraSection } from '../orchestraMapping';
import type { VenueId } from '../venues';
import { DEFAULT_VENUE } from '../venues';
import { BowStroke, bowAt } from './bowing';
import { Figure, createFigure, createFigureGeometry } from './figures';
import { fullScoreTexture } from './fullScore';
import { GeometryCache, PlayedInstrument, buildInstrument, figureSpec } from './instruments';
import { RISERS, SectionPlacement, layoutOrchestra } from './layout';
import { StageMaterials, createStageMaterials } from './materials';
import { VenueBuild, buildVenue } from './venues';
import { R, STAGE_FRONT } from './venues/auditorium';

interface Player {
  fig: Figure;
  instrument: PlayedInstrument;
  /** Where the player is heading; they glide there when the seating changes. */
  target: { x: number; y: number; z: number; yaw: number };
}

interface SectionRuntime {
  id: string;
  partId?: string;
  placement: SectionPlacement;
  /** How high above the section's floor its name tag floats. */
  labelHeight: number;
  players: Player[];
  glow: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  beam: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial>;
  ring: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  hit: THREE.Mesh;
  labelAnchor: THREE.Vector3;
  energy: number;
  hold: number;
  lastActive: number;
  /** Cued by the conductor: instruments up and ready until this time, or until they play. */
  readyUntil: number;
  active: boolean;
}

export interface OrchestraSceneOptions {
  reduceMotion: boolean;
  /** Seats arranged by hand, by part id. */
  stagePositions?: Record<string, StagePosition>;
  /** The hall round the stage. */
  venue?: VenueId;
  /** WebGL went away (GPU reset, too many contexts); the caller should fall back to 2D. */
  onContextLost?: () => void;
}

const PODIUM_HEIGHT = 0.25;
const EYE = new THREE.Vector3(0, PODIUM_HEIGHT + 1.78, 0.35);
const LOOK_AT = new THREE.Vector3(0, 1.0, -7);
const MAX_PARTICLES = 260;
/** Arranging the stage: looking down on it from above the audience's front rows. */
const OVERHEAD_EYE = new THREE.Vector3(0, 10.5, 2.2);
const OVERHEAD_LOOK = new THREE.Vector3(0, 0, -5);
/** How far the conductor can look down at the floor, and up at the ceiling. */
const MIN_TURN_PITCH = -0.3;
const MAX_TURN_PITCH = 0.85;
/** Turned further than this from the orchestra counts as looking away. */
const TURNED_AWAY = 0.6;

/** A seat that was dragged or nudged into place, ready to be saved. */
export interface SeatChange {
  partId: string;
  position: StagePosition;
}

/**
 * The orchestra as the conductor sees it from the podium: a wooden stage with risers, every
 * section seated where it would be in a real hall, and players that raise their instruments
 * and move while their part sounds.
 */
export class OrchestraScene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(55, 1, 0.1, 80);
  private readonly mats: StageMaterials;
  private readonly geo = new GeometryCache();
  private readonly sections: SectionRuntime[] = [];
  private readonly byId = new Map<string, SectionRuntime>();
  private readonly labels = new Map<string, HTMLElement>();
  private readonly raycaster = new THREE.Raycaster();
  private readonly clock = new THREE.Clock();
  private readonly envTarget: THREE.WebGLRenderTarget;
  private frame = 0;
  private width = 1;
  private height = 1;
  private elapsed = 0;
  private cueId: string | null = null;
  private selectedId: string | null = null;
  private hoverId: string | null = null;
  private playing = false;
  /** Each section's planned bow strokes, by section id. */
  private bowing: ReadonlyMap<string, readonly BowStroke[]> = new Map();
  /** Where playback is, in seconds, read every frame so the bow moves smoothly. */
  private clockSource: (() => number) | null = null;
  private reduceMotion: boolean;
  /** The hall round the stage, swapped without touching the orchestra. */
  private venue: { id: VenueId; build: VenueBuild } | null = null;
  private pointer = new THREE.Vector2();
  private look = new THREE.Vector2();
  private baseEye = EYE.clone();
  /** Where a drag has turned the conductor (yaw, pitch), and where the view has got to. */
  private turnTarget = new THREE.Vector2();
  private turn = new THREE.Vector2();
  private turnedAway = false;
  private onTurnChange: ((turnedAway: boolean) => void) | null = null;
  /** Where (yaw) the ensemble sits, and the seats the camera frames. */
  private frameYaw = 0;
  private framePlacements: SectionPlacement[] = [];
  private sectionDefs: OrchestraSection[] = [];
  private pinned: Record<string, StagePosition> = {};
  private arranging = false;
  /** 0 at the podium, 1 looking down from above; eases between the two. */
  private arrangeBlend = 0;
  private drag: {
    section: SectionRuntime;
    partId: string;
    offset: THREE.Vector2;
    elevation: number;
    position: StagePosition | null;
  } | null = null;

  private readonly ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly groundHit = new THREE.Vector3();

  private readonly particles: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private readonly pPos = new Float32Array(MAX_PARTICLES * 3);
  private readonly pCol = new Float32Array(MAX_PARTICLES * 3);
  private readonly pVel = new Float32Array(MAX_PARTICLES * 3);
  private readonly pLife = new Float32Array(MAX_PARTICLES);
  private readonly pBase = new Float32Array(MAX_PARTICLES * 3);
  private pNext = 0;
  private spawnClock = 0;

  constructor(
    canvas: HTMLCanvasElement,
    sections: OrchestraSection[],
    private readonly opts: OrchestraSceneOptions,
  ) {
    this.reduceMotion = opts.reduceMotion;
    this.pinned = { ...(opts.stagePositions ?? {}) };
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.95;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    canvas.addEventListener('webglcontextlost', this.handleContextLost);

    this.mats = createStageMaterials();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    pmrem.dispose();
    this.scene.environment = this.envTarget.texture;
    this.scene.background = new THREE.Color();
    this.scene.fog = new THREE.Fog('#000000', 16, 34);

    this.buildHall();
    this.setVenue(opts.venue ?? DEFAULT_VENUE);
    this.buildLights();
    this.buildOrchestra(sections);

    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(this.pPos, 3));
    pGeo.setAttribute('color', new THREE.BufferAttribute(this.pCol, 3));
    this.particles = new THREE.Points(
      pGeo,
      new THREE.PointsMaterial({
        size: 0.14,
        map: this.mats.glowTexture,
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.particles.frustumCulled = false;
    this.scene.add(this.particles);

    this.camera.position.copy(this.reduceMotion ? EYE : new THREE.Vector3(0, 3.4, 5));
    this.camera.lookAt(LOOK_AT);
    this.clock.start();
    this.frame = requestAnimationFrame(this.tick);
  }

  // -------------------------------------------------------------------------------------------
  // Public API

  setActiveSections(active: ReadonlySet<string>): void {
    for (const s of this.sections) s.active = active.has(s.id);
  }

  setCue(id: string | null): void {
    this.cueId = id;
  }

  /** The conductor gave this section its cue: its players raise their instruments, ready. */
  prepare(id: string): void {
    const s = this.byId.get(id);
    // Long enough to reach an entrance a bar or two away; playing keeps them up after that.
    if (s) s.readyUntil = this.elapsed + 8;
  }

  setHover(id: string | null): void {
    this.hoverId = id;
  }

  /** The section picked to change its volume: a steady ring round it on the floor. */
  setSelected(id: string | null): void {
    this.selectedId = id;
  }

  setPlaying(playing: boolean): void {
    this.playing = playing;
  }

  setBowing(bowing: ReadonlyMap<string, readonly BowStroke[]>): void {
    this.bowing = bowing;
  }

  /** Reads the music's playback time; the bows follow it. */
  setClock(clock: (() => number) | null): void {
    this.clockSource = clock;
  }

  /** Moves the concert to another hall; the orchestra, its seats and the camera stay put. */
  setVenue(id: VenueId): void {
    if (this.venue?.id === id) return;
    if (this.venue) this.disposeVenue(this.venue.build);
    const build = buildVenue(id, { mats: this.mats });
    this.venue = { id, build };
    this.scene.add(build.group);
    (this.scene.background as THREE.Color).set(build.background);
    const fog = this.scene.fog as THREE.Fog;
    fog.color.set(build.fog.color);
    fog.near = build.fog.near;
    fog.far = build.fog.far;
    this.scene.environmentIntensity = build.environmentIntensity;
    this.renderer.toneMappingExposure = build.exposure;
  }

  setReduceMotion(reduce: boolean): void {
    this.reduceMotion = reduce;
  }

  /** Pointer in normalised stage coordinates, -1..1 each way; the conductor glances at it. */
  setPointer(x: number, y: number): void {
    this.pointer.set(x, y);
  }

  setLabelElement(id: string, el: HTMLElement | null): void {
    if (el) this.labels.set(id, el);
    else this.labels.delete(id);
  }

  /** The saved seating changed (a drop was saved, undo, reset): re-seat everyone. */
  setStagePositions(positions: Record<string, StagePosition>): void {
    this.pinned = { ...positions };
    this.relayout();
    // While arranging the view holds still under the pointer; it re-frames on the way out.
    if (!this.arranging) this.reframe();
  }

  /**
   * Turns the conductor's head, from a drag: all the way round to the hall behind, and up to
   * the ceiling. The view eases there.
   */
  lookBy(yaw: number, pitch: number): void {
    if (this.arranging) return;
    this.turnTarget.x += yaw;
    this.turnTarget.y = THREE.MathUtils.clamp(
      this.turnTarget.y + pitch,
      MIN_TURN_PITCH,
      MAX_TURN_PITCH,
    );
  }

  /** Back to facing the orchestra, the short way round. */
  faceOrchestra(): void {
    const full = Math.PI * 2;
    this.turnTarget.set(Math.round(this.turnTarget.x / full) * full, 0);
  }

  /** Told when the conductor turns away from the orchestra, and when they face it again. */
  setOnTurnChange(fn: ((turnedAway: boolean) => void) | null): void {
    this.onTurnChange = fn;
  }

  /** Swing up over the stage to drag musicians around, or back down to the podium. */
  setArranging(arranging: boolean): void {
    this.arranging = arranging;
    if (arranging) this.faceOrchestra();
    if (!arranging) {
      this.cancelDrag();
      this.reframe();
    }
  }

  /**
   * Picks up the section under a canvas point (or the one named, when the drag starts on its
   * name tag). Returns its id, or null when there is nothing there to move.
   */
  beginDrag(x: number, y: number, sectionId?: string): string | null {
    const id = sectionId ?? this.pick(x, y);
    const section = id ? this.byId.get(id) : undefined;
    if (!section?.partId) return null;
    const elevation = section.placement.elevation;
    const point = this.groundPoint(x, y, elevation);
    const offset = point
      ? new THREE.Vector2(section.placement.x - point.x, section.placement.z - point.z)
      : new THREE.Vector2();
    this.drag = { section, partId: section.partId, offset, elevation, position: null };
    return section.id;
  }

  dragTo(x: number, y: number): void {
    if (!this.drag) return;
    const point = this.groundPoint(x, y, this.drag.elevation);
    if (!point) return;
    this.drag.position = clampStagePosition({
      x: point.x + this.drag.offset.x,
      z: point.z + this.drag.offset.y,
    });
    this.relayout();
  }

  /** Drops the section being dragged; returns where it landed, or null if it never moved. */
  endDrag(): SeatChange | null {
    const drag = this.drag;
    this.drag = null;
    if (!drag?.position) return null;
    this.pinned = { ...this.pinned, [drag.partId]: drag.position };
    this.relayout();
    return { partId: drag.partId, position: drag.position };
  }

  cancelDrag(): void {
    if (!this.drag) return;
    this.drag = null;
    this.relayout();
  }

  /** Moves a section by a step, for the keyboard: metres right (`dx`) and back (`dz`). */
  nudge(sectionId: string, dx: number, dz: number): SeatChange | null {
    const section = this.byId.get(sectionId);
    if (!section?.partId) return null;
    const position = clampStagePosition({
      x: section.placement.x + dx,
      z: section.placement.z - dz,
    });
    this.pinned = { ...this.pinned, [section.partId]: position };
    this.relayout();
    return { partId: section.partId, position };
  }

  resize(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.renderer.setSize(this.width, this.height, false);
    const aspect = this.width / this.height;
    this.camera.aspect = aspect;

    const rad = THREE.MathUtils.degToRad;
    const minV = rad(40);
    const maxV = rad(72);
    // The widest the lens may open across at this aspect without distorting.
    const widest = 2 * Math.atan(Math.tan(maxV / 2) * aspect);
    const comfortable = Math.min(widest, rad(64));

    // Where to stand: on the podium if the ensemble fits; further back if it doesn't (a
    // portrait phone, or seats arranged right round the podium); closer in for a small group
    // that would otherwise be a thin row in the distance. Searched, not guessed, because how
    // much a step changes the view depends on how far away the musicians are.
    let offset = 0;
    const atPodium = this.measureFrame(0);

    if (atPodium.need > widest) {
      let lo = 0;
      let hi = 20;

      for (let k = 0; k < 24; k++) {
        const mid = (lo + hi) / 2;
        if (this.measureFrame(mid).need > widest) lo = mid;
        else hi = mid;
      }
      offset = hi;
    } else if (atPodium.need < comfortable) {
      // Never into the front desks, and never far off the podium.
      const most = Math.max(0, Math.min(3, atPodium.nearest - 2.2));
      let lo = 0;
      let hi = most;

      for (let k = 0; k < 24; k++) {
        const mid = (lo + hi) / 2;
        if (this.measureFrame(-mid).need < comfortable) lo = mid;
        else hi = mid;
      }
      offset = -lo;
    }

    const frame = this.measureFrame(offset);
    this.frameYaw = frame.yaw;
    const hFov = THREE.MathUtils.clamp(frame.need, rad(62), widest);
    const vFov = 2 * Math.atan(Math.tan(hFov / 2) / aspect);
    this.camera.fov = THREE.MathUtils.radToDeg(THREE.MathUtils.clamp(vFov, minV, maxV));
    this.camera.updateProjectionMatrix();
    this.baseEye.set(0, EYE.y + Math.max(0, offset) * 0.3, EYE.z + offset);
  }

  /** The section under a point on the canvas, if any. */
  pick(x: number, y: number): string | null {
    const ndc = new THREE.Vector2((x / this.width) * 2 - 1, -(y / this.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const hits = this.raycaster.intersectObjects(
      this.sections.map((s) => s.hit),
      false,
    );
    const hit = hits[0]?.object;
    return hit ? ((hit.userData.sectionId as string | undefined) ?? null) : null;
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
    this.venue?.build.textures.forEach((t) => t.dispose());
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    this.scene.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.geometry) geometries.add(m.geometry);
      if (m.material) {
        for (const mat of Array.isArray(m.material) ? m.material : [m.material]) materials.add(mat);
      }
    });
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
    this.mats.textures.forEach((t) => t.dispose());
    this.geo.dispose();
    this.envTarget.dispose();
    this.renderer.dispose();
    this.labels.clear();
    this.labelSizes.clear();
  }

  // -------------------------------------------------------------------------------------------
  // Building

  /** Takes a hall down, freeing what it made but not the scene's shared materials. */
  private disposeVenue(build: VenueBuild): void {
    this.scene.remove(build.group);
    const shared = new Set<unknown>(Object.values(this.mats).flat());
    build.group.traverse((obj) => {
      const m = obj as THREE.Mesh;
      m.geometry?.dispose();
      const materials = m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : [];
      for (const mat of materials) if (!shared.has(mat)) mat.dispose();
      (obj as THREE.Light).dispose?.();
    });
    build.textures.forEach((t) => t.dispose());
  }

  private buildHall(): void {
    const { mats } = this;
    // The stage ends just behind the podium; the hall puts the stalls beyond.
    const depth = STAGE_FRONT + 28;
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(2 * R, depth).rotateX(-Math.PI / 2),
      mats.floor,
    );
    floor.position.z = STAGE_FRONT - depth / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    for (const [from, h] of RISERS) {
      const shape = new THREE.Shape();
      const span = 1.5;
      const outer = 13.2;
      shape.moveTo(from * Math.sin(-span), from * Math.cos(-span));
      shape.absarc(0, 0, from, Math.PI / 2 + span, Math.PI / 2 - span, true);
      shape.lineTo(outer * Math.sin(span), outer * Math.cos(span));
      shape.absarc(0, 0, outer, Math.PI / 2 - span, Math.PI / 2 + span, false);
      const g = new THREE.ExtrudeGeometry(shape, {
        depth: h,
        bevelEnabled: false,
        curveSegments: 48,
      });
      g.rotateX(-Math.PI / 2);
      const riser = new THREE.Mesh(g, mats.riser);
      riser.receiveShadow = true;
      riser.castShadow = true;
      this.scene.add(riser);
    }

    // The podium and the conductor's own desk with the open full score.
    const podium = new THREE.Mesh(new THREE.BoxGeometry(1.1, PODIUM_HEIGHT, 1.1), mats.chair);
    podium.position.set(0, PODIUM_HEIGHT / 2, 0.3);
    podium.receiveShadow = true;
    this.scene.add(podium);
    const desk = new THREE.Group();
    desk.position.set(0, 1.02, -0.42);
    desk.rotation.x = -0.8;
    // Matte, or the key light makes a hot spot right in the middle of the view.
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 0.5, 0.02),
      new THREE.MeshStandardMaterial({ color: '#1c1712', roughness: 0.85 }),
    );
    desk.add(board);
    // The full score open on it, both pages, so it reads as a score from the podium.
    const scoreMap = fullScoreTexture(this.renderer.capabilities.getMaxAnisotropy());
    mats.textures.push(scoreMap);
    const book = new THREE.Mesh(
      new THREE.PlaneGeometry(0.86, 0.47),
      new THREE.MeshStandardMaterial({ map: scoreMap, roughness: 0.9 }),
    );
    book.position.z = 0.012;
    desk.add(book);
    this.scene.add(desk);
    // The pole meets the desk underneath, out of sight behind the score.
    const deskPole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.02, 0.03, 0.62, 8),
      mats.standMetal,
    );
    deskPole.position.set(0, 0.56, -0.36);
    this.scene.add(deskPole);
  }

  private buildLights(): void {
    this.scene.add(new THREE.HemisphereLight('#fff1dc', '#1e140c', 0.4));

    const key = new THREE.SpotLight('#ffe9cc', 1300, 0, 0.78, 0.65, 2);
    key.position.set(0, 15, 2.5);
    key.target.position.set(0, 0, -6.5);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
    key.shadow.camera.near = 6;
    key.shadow.camera.far = 30;
    this.scene.add(key, key.target);

    for (const side of [-1, 1]) {
      const fill = new THREE.SpotLight('#ffd9a8', 520, 0, 0.7, 0.8, 2);
      fill.position.set(side * 10, 12, -1);
      fill.target.position.set(side * 3, 0, -6);
      this.scene.add(fill, fill.target);
    }
  }

  private buildOrchestra(sections: OrchestraSection[]): void {
    const figGeo = createFigureGeometry();
    this.sectionDefs = sections;
    const placements = layoutOrchestra(sections, this.pinned);
    this.frameEnsemble(placements);
    const glowPlane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const beamGeo = new THREE.CylinderGeometry(0.15, 1, 7.5, 32, 1, true);
    beamGeo.translate(0, 3.75, 0);
    const ringGeo = new THREE.RingGeometry(0.92, 1, 48).rotateX(-Math.PI / 2);
    const hitGeo = new THREE.CylinderGeometry(1, 1, 2.4, 12);
    hitGeo.translate(0, 1.2, 0);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    let variant = 0;

    sections.forEach((sec, i) => {
      const placement = placements[i];
      const color = new THREE.Color(sec.color);
      const spec = figureSpec(placement.kind);
      const players: Player[] = placement.players.map((seat, k) => {
        const fig = createFigure(figGeo, this.mats, { ...spec, variant: variant++ });
        fig.root.position.set(seat.x, seat.elevation, seat.z);
        fig.root.rotation.y = seat.yaw;
        this.scene.add(fig.root);
        const instrument = buildInstrument(placement.kind, {
          mats: this.mats,
          geo: this.geo,
          fig,
          phase: k * 1.7 + i * 0.6,
        });
        return {
          fig,
          instrument,
          target: { x: seat.x, y: seat.elevation, z: seat.z, yaw: seat.yaw },
        };
      });

      const glow = new THREE.Mesh(
        glowPlane,
        new THREE.MeshBasicMaterial({
          map: this.mats.glowTexture,
          color,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      glow.scale.setScalar(placement.radius * 3.4);
      glow.position.set(placement.x, placement.elevation + 0.015, placement.z);
      glow.renderOrder = 1;
      this.scene.add(glow);

      const beam = new THREE.Mesh(
        beamGeo,
        new THREE.MeshBasicMaterial({
          color: '#f59e0b',
          transparent: true,
          opacity: 0,
          depthWrite: false,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
        }),
      );
      beam.scale.set(placement.radius, 1, placement.radius);
      beam.position.set(placement.x, placement.elevation, placement.z);
      beam.visible = false;
      this.scene.add(beam);

      const ring = new THREE.Mesh(
        ringGeo,
        new THREE.MeshBasicMaterial({
          color: '#fbbf24',
          transparent: true,
          opacity: 0,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      ring.position.set(placement.x, placement.elevation + 0.02, placement.z);
      ring.visible = false;
      this.scene.add(ring);

      const hit = new THREE.Mesh(hitGeo, hitMat);
      hit.scale.set(placement.radius, 1, placement.radius);
      hit.position.set(placement.x, placement.elevation, placement.z);
      hit.userData.sectionId = sec.id;
      this.scene.add(hit);

      const standing = !spec.seated;
      const labelHeight = standing ? 2.15 : placement.kind === 'harp' ? 2.1 : 1.75;
      const runtime: SectionRuntime = {
        id: sec.id,
        partId: sec.partId,
        labelHeight,
        placement,
        players,
        glow,
        beam,
        ring,
        hit,
        labelAnchor: new THREE.Vector3(placement.x, placement.elevation + labelHeight, placement.z),
        energy: 0,
        hold: 0,
        lastActive: -Infinity,
        readyUntil: -Infinity,
        active: false,
      };
      this.sections.push(runtime);
      this.byId.set(sec.id, runtime);
    });
  }

  /** Where a canvas point lands on the floor at the given height. */
  private groundPoint(x: number, y: number, elevation: number): THREE.Vector3 | null {
    const ndc = new THREE.Vector2((x / this.width) * 2 - 1, -(y / this.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    this.ground.constant = -elevation;
    return this.raycaster.ray.intersectPlane(this.ground, this.groundHit);
  }

  /** Seats everyone again around the hand-placed sections (and the one being dragged). */
  private relayout(): void {
    const pinned = { ...this.pinned };
    if (this.drag?.position) pinned[this.drag.partId] = this.drag.position;
    const placements = layoutOrchestra(this.sectionDefs, pinned);
    this.sections.forEach((s, i) => this.applyPlacement(s, placements[i], false));
  }

  private applyPlacement(s: SectionRuntime, placement: SectionPlacement, snap: boolean): void {
    s.placement = placement;
    placement.players.forEach((seat, k) => {
      const player = s.players[k];
      if (!player) return;
      player.target = { x: seat.x, y: seat.elevation, z: seat.z, yaw: seat.yaw };
      if (snap || this.reduceMotion) {
        player.fig.root.position.set(seat.x, seat.elevation, seat.z);
        player.fig.root.rotation.y = seat.yaw;
      }
    });
    const { x, z, elevation, radius } = placement;
    s.glow.scale.setScalar(radius * 3.4);
    s.glow.position.set(x, elevation + 0.015, z);
    s.beam.scale.set(radius, 1, radius);
    s.beam.position.set(x, elevation, z);
    s.ring.position.set(x, elevation + 0.02, z);
    s.hit.scale.set(radius, 1, radius);
    s.hit.position.set(x, elevation, z);
    s.labelAnchor.set(x, elevation + s.labelHeight, z);
  }

  /** Fits the podium view to the seating as it now is. */
  private reframe(): void {
    this.frameEnsemble(this.sections.map((s) => s.placement));
    this.resize(this.width, this.height);
  }

  /** Players walk (quickly) to their new seats rather than jumping. */
  private movePlayers(dt: number): void {
    const k = 1 - Math.exp(-dt * 14);

    for (const s of this.sections) {
      for (const p of s.players) {
        const root = p.fig.root;
        root.position.x += (p.target.x - root.position.x) * k;
        root.position.y += (p.target.y - root.position.y) * k;
        root.position.z += (p.target.z - root.position.z) * k;
        let turn = p.target.yaw - root.rotation.y;
        turn = Math.atan2(Math.sin(turn), Math.cos(turn));
        root.rotation.y += turn * k;
      }
    }
  }

  /** Aim and widen the view so every section is in shot, whether a duo or a full orchestra. */
  private frameEnsemble(placements: SectionPlacement[]): void {
    this.framePlacements = placements;
  }

  /**
   * How wide a view the ensemble needs, seen from `offset` metres behind the podium (negative:
   * in front of it), once the camera turns towards a lopsided ensemble (never so far that the
   * podium view feels off-centre). Also how close the nearest section is.
   */
  private measureFrame(offset: number): { need: number; yaw: number; nearest: number } {
    const eyeZ = EYE.z + offset;
    let lo = Infinity;
    let hi = -Infinity;
    let nearest = Infinity;

    for (const p of this.framePlacements) {
      const dz = eyeZ - p.z;
      const angle = Math.atan2(p.x, dz);
      const half = Math.atan2(p.radius + 0.4, Math.hypot(p.x, dz));
      lo = Math.min(lo, angle - half);
      hi = Math.max(hi, angle + half);
      nearest = Math.min(nearest, dz - p.radius);
    }
    if (!Number.isFinite(lo)) return { need: THREE.MathUtils.degToRad(88), yaw: 0, nearest: 10 };
    const yaw = THREE.MathUtils.clamp((lo + hi) / 2, -0.25, 0.25);
    return { need: 2 * Math.max(yaw - lo, hi - yaw) + 0.12, yaw, nearest };
  }

  // -------------------------------------------------------------------------------------------
  // Frame loop

  private readonly handleContextLost = (e: Event) => {
    e.preventDefault();
    cancelAnimationFrame(this.frame);
    this.opts.onContextLost?.();
  };

  private readonly tick = () => {
    this.frame = requestAnimationFrame(this.tick);
    const dt = Math.min(this.clock.getDelta(), 0.1);
    this.elapsed += dt;
    const t = this.elapsed;
    const motion = this.reduceMotion ? 0 : 1;
    const musicTime = this.clockSource?.();

    for (const s of this.sections) {
      if (s.active) s.lastActive = t;
      const target = s.active ? 1 : 0;
      const rate = target > s.energy ? 12 : 3;
      s.energy += (target - s.energy) * (1 - Math.exp(-dt * rate));

      // Players lift their instruments when the conductor cues them or when they play, and keep
      // them up through short rests. A section waiting for its entrance rests until it's cued.
      const cued = this.cueId === s.id;
      const recently = this.playing && t - s.lastActive < 3;
      const ready = t < s.readyUntil;
      const holdTarget = this.reduceMotion || s.active || ready || recently ? 1 : 0;
      const holdRate = holdTarget > s.hold ? 3.5 : 1.2;
      s.hold += (holdTarget - s.hold) * (1 - Math.exp(-dt * holdRate));

      const strokes = this.bowing.get(s.id);
      const bow =
        strokes?.length && musicTime !== undefined && !this.reduceMotion
          ? bowAt(strokes, musicTime)
          : undefined;
      for (const p of s.players) p.instrument.update(t, s.energy * motion, s.hold, bow);

      const selected = this.selectedId === s.id;
      const hover = this.hoverId === s.id ? 0.18 : 0;
      // While arranging, every footprint shows on the floor, the one in hand brightest.
      const held = this.drag?.section === s ? 0.45 : 0;
      const footprint = this.arrangeBlend * 0.2;
      s.glow.material.opacity =
        0.06 + hover + footprint + held + (selected ? 0.22 : 0) + s.energy * 0.6;

      s.beam.visible = cued;
      s.ring.visible = cued || selected;
      if (selected && !cued) {
        s.ring.material.opacity = 0.85;
        s.ring.scale.setScalar(s.placement.radius * 1.12);
      }
      if (cued) {
        const pulse = motion ? 0.5 + 0.5 * Math.sin(t * 6) : 1;
        s.beam.material.opacity = 0.05 + pulse * 0.07;
        s.ring.material.opacity = 0.5 + pulse * 0.4;
        s.ring.scale.setScalar(s.placement.radius * (1.1 + (motion ? (t * 0.8) % 0.4 : 0.2)));
      }
    }

    this.movePlayers(dt);
    this.updateParticles(dt, motion);
    const toward = this.arranging ? 1 : 0;
    this.arrangeBlend = motion
      ? this.arrangeBlend + (toward - this.arrangeBlend) * (1 - Math.exp(-dt * 4))
      : toward;
    this.updateCamera(dt, t, motion);
    this.renderer.render(this.scene, this.camera);
    this.updateLabels();
  };

  private updateCamera(dt: number, t: number, motion: number): void {
    // Walk up to the podium on first load.
    const intro = motion ? Math.min(1, t / 1.8) : 1;
    const e = 1 - Math.pow(1 - intro, 3);
    const start = new THREE.Vector3(0, 3.4, 5);
    this.camera.position.lerpVectors(start, this.baseEye, e);
    this.camera.position.y += Math.sin(t * 0.9) * 0.006 * motion;

    // Glance towards the pointer, and towards a section you're about to cue.
    let yaw = this.pointer.x * 0.18;
    let pitch = -this.pointer.y * 0.05;
    const cue = this.cueId ? this.byId.get(this.cueId) : undefined;

    if (cue) {
      yaw += Math.atan2(cue.placement.x, -cue.placement.z) * 0.3;
      pitch += 0.02;
    }
    // No glancing about while arranging: the view should hold still under the pointer.
    yaw *= motion * (1 - this.arrangeBlend);
    pitch *= motion * (1 - this.arrangeBlend);
    yaw += this.frameYaw;
    const k = 1 - Math.exp(-dt * 3);
    this.look.x += (yaw - this.look.x) * k;
    this.look.y += (pitch - this.look.y) * k;
    // A drag turns the head on top of the glances, quicker so it keeps up with the hand.
    const kt = motion ? 1 - Math.exp(-dt * 10) : 1;
    this.turn.x += (this.turnTarget.x - this.turn.x) * kt;
    this.turn.y += (this.turnTarget.y - this.turn.y) * kt;
    const away = Math.abs(Math.atan2(Math.sin(this.turn.x), Math.cos(this.turn.x)));
    const turnedAway = away > TURNED_AWAY || this.turn.y > TURNED_AWAY;

    if (turnedAway !== this.turnedAway) {
      this.turnedAway = turnedAway;
      this.onTurnChange?.(turnedAway);
    }

    const base = LOOK_AT.clone().sub(this.baseEye);
    const dist = base.length();
    const basePitch = Math.asin(base.y / dist);
    const p = basePitch + this.look.y + this.turn.y;
    const heading = this.look.x + this.turn.x;
    const target = new THREE.Vector3(
      Math.sin(heading) * Math.cos(p),
      Math.sin(p),
      -Math.cos(heading) * Math.cos(p),
    )
      .multiplyScalar(dist)
      .add(this.camera.position);

    const b = this.arrangeBlend * this.arrangeBlend * (3 - 2 * this.arrangeBlend);

    if (b > 0.001) {
      this.camera.position.lerp(OVERHEAD_EYE, b);
      target.lerp(OVERHEAD_LOOK, b);
    }
    this.camera.lookAt(target);
  }

  private updateParticles(dt: number, motion: number): void {
    const col = new THREE.Color();

    if (this.playing && motion) {
      this.spawnClock += dt;
      while (this.spawnClock > 0.05) {
        this.spawnClock -= 0.05;
        for (const s of this.sections) {
          if (s.energy < 0.5 || Math.random() > 0.35) continue;
          const player = s.players[Math.floor(Math.random() * s.players.length)];
          const i = this.pNext;
          this.pNext = (this.pNext + 1) % MAX_PARTICLES;
          const pos = player.fig.root.position;
          this.pPos[i * 3] = pos.x + (Math.random() - 0.5) * 0.4;
          this.pPos[i * 3 + 1] = pos.y + 1.2 + Math.random() * 0.3;
          this.pPos[i * 3 + 2] = pos.z + (Math.random() - 0.5) * 0.4;
          // Drift towards the podium, rising a little, like sound carrying to the conductor.
          const dir = new THREE.Vector3(-pos.x, 1.6, -pos.z + 0.5).normalize();
          const speed = 1.6 + Math.random() * 1.2;
          this.pVel[i * 3] = dir.x * speed + (Math.random() - 0.5) * 0.4;
          this.pVel[i * 3 + 1] = dir.y * 0.25 + Math.random() * 0.2;
          this.pVel[i * 3 + 2] = dir.z * speed + (Math.random() - 0.5) * 0.4;
          col.set(s.glow.material.color);
          this.pBase[i * 3] = col.r;
          this.pBase[i * 3 + 1] = col.g;
          this.pBase[i * 3 + 2] = col.b;
          this.pLife[i] = 1;
        }
      }
    }

    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (this.pLife[i] <= 0) {
        this.pCol[i * 3] = this.pCol[i * 3 + 1] = this.pCol[i * 3 + 2] = 0;
        continue;
      }
      this.pLife[i] -= dt * 0.75;
      this.pPos[i * 3] += this.pVel[i * 3] * dt;
      this.pPos[i * 3 + 1] += this.pVel[i * 3 + 1] * dt;
      this.pPos[i * 3 + 2] += this.pVel[i * 3 + 2] * dt;
      const life = Math.max(0, this.pLife[i]);
      // Additive blending: darker is more transparent.
      const fade = life * Math.min(1, (1 - life) * 6) * 0.9;
      this.pCol[i * 3] = this.pBase[i * 3] * fade;
      this.pCol[i * 3 + 1] = this.pBase[i * 3 + 1] * fade;
      this.pCol[i * 3 + 2] = this.pBase[i * 3 + 2] * fade;
    }
    this.particles.geometry.attributes.position.needsUpdate = true;
    this.particles.geometry.attributes.color.needsUpdate = true;
  }

  private readonly projected = new THREE.Vector3();
  private readonly labelSizes = new Map<HTMLElement, { w: number; h: number; at: number }>();
  private readonly placedLabels: { x: number; y: number; w: number; h: number }[] = [];

  /** Label width and height, re-measured now and then (the text can turn bold). */
  private labelSize(el: HTMLElement): { w: number; h: number } {
    const cached = this.labelSizes.get(el);
    if (cached && this.elapsed - cached.at < 1) return cached;
    const size = { w: el.offsetWidth, h: el.offsetHeight, at: this.elapsed };
    this.labelSizes.set(el, size);
    return size;
  }

  private updateLabels(): void {
    // Nearest sections first: their tags stay put, farther ones step up out of the way.
    const order = this.sections
      .map((s) => ({ s, d: s.labelAnchor.distanceToSquared(this.camera.position) }))
      .sort((a, b) => a.d - b.d);
    this.placedLabels.length = 0;

    for (const { s } of order) {
      const el = this.labels.get(s.id);
      if (!el) continue;
      this.projected.copy(s.labelAnchor).project(this.camera);
      const visible = this.projected.z < 1 && Math.abs(this.projected.x) < 1.2;
      el.style.visibility = visible ? 'visible' : 'hidden';
      if (!visible) continue;
      const x = (this.projected.x * 0.5 + 0.5) * this.width;
      const { w, h } = this.labelSize(el);
      // Overlap is checked on the tag's centre, half a tag above the anchor.
      let y = (-this.projected.y * 0.5 + 0.5) * this.height - h / 2;

      for (let pass = 0; pass < 6; pass++) {
        const hit = this.placedLabels.find(
          (r) => Math.abs(r.x - x) < (r.w + w) / 2 + 4 && Math.abs(r.y - y) < (r.h + h) / 2 + 2,
        );
        if (!hit) break;
        y = hit.y - (hit.h + h) / 2 - 3;
      }
      this.placedLabels.push({ x, y, w, h });
      // The tag's bottom centre sits on the anchor (or wherever it was nudged to).
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${(y + h / 2).toFixed(1)}px, 0) translate(-50%, -100%)`;
    }
  }
}

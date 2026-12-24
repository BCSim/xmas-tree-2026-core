import * as THREE from 'three';
import { CARD_HEIGHT, CARD_WIDTH } from '../constants/milestones';
import { renderPolaroidFrontCanvas } from '../utils/milestoneArtwork';
import { loadFullPhoto } from '../utils/photoVault';
import type { CardHandle } from './polaroidManager';

const CLIP_RAISE = 0.02; // moves the clip up so it grips the paper border without covering the photo
const CLIP_OVERHANG = 0.105 + CLIP_RAISE; // how far the clip then sticks out above the card
const TOP_MARGIN = 16;
const BAR_CLEARANCE = 112; // the counter bar sits 74px from the bottom; plus its height and a gap
const GAP = 12;
const FILL = 0.85; // share of the largest possible size that the card takes

/**
 * Where to hold the enlarged card: above the counter bar, `FILL` of the largest size
 * that fits there, and smaller still if needed to clear the camera preview.
 * `distance` is in front of the camera and `lift` is upwards, both in world units.
 */
export function getFocusPose(camera: THREE.PerspectiveCamera, container: HTMLElement, cardHeight: number) {
  const area = container.getBoundingClientRect();
  const width = Math.max(area.width, 1);
  const height = Math.max(area.height, 1);

  const totalHeight = cardHeight + CLIP_OVERHANG;
  // Sized as for a captioned card, so the photo is as large with or without one
  const preferred =
    FILL *
    Math.min((width * 0.92) / CARD_WIDTH, (height - TOP_MARGIN - BAR_CLEARANCE) / (CARD_HEIGHT + CLIP_OVERHANG));
  const fit = (sideInset: number, bottomInset: number) => ({
    bottomInset,
    pxPerUnit: Math.min(
      preferred,
      (width - 2 * sideInset) / CARD_WIDTH,
      (height - TOP_MARGIN - bottomInset) / totalHeight
    ),
  });

  let best = fit(0, BAR_CLEARANCE);
  const avoid = container.ownerDocument.querySelector('[data-camera-pip]')?.getBoundingClientRect();
  if (avoid) {
    // Either fit beside the corner element or above it, whichever gives the larger card.
    const beside = fit(avoid.right - area.left + GAP, BAR_CLEARANCE);
    const above = fit(0, Math.max(BAR_CLEARANCE, area.bottom - avoid.top + GAP));
    best = beside.pxPerUnit >= above.pxPerUnit ? beside : above;
  }

  const pxPerUnit = Math.max(best.pxPerUnit, (height * 0.3) / CARD_HEIGHT); // tiny windows
  const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
  const centreY = TOP_MARGIN + (height - TOP_MARGIN - best.bottomInset) / 2 + (CLIP_OVERHANG / 2) * pxPerUnit;

  return {
    distance: height / (2 * tanHalfFov * pxPerUnit),
    lift: (height / 2 - centreY) / pxPerUnit,
  };
}

interface FocusEntry {
  group: THREE.Group;
  material: THREE.MeshBasicMaterial;
  fullTexture: THREE.CanvasTexture | null;
  disposed: boolean;
}

/**
 * The enlarged card, drawn after the glow and colour effects so the photo keeps its
 * true colours. It follows the card on the tree and fades in over it.
 */
export function createFocusLayer(envMap: THREE.Texture, maxAnisotropy: number) {
  const scene = new THREE.Scene();
  scene.environment = envMap; // lights the clip, which uses the same materials as on the tree
  scene.add(new THREE.HemisphereLight('#fff2cc', '#072b1e', 0.9));
  const keyLight = new THREE.DirectionalLight('#ffdfa0', 1.65);
  keyLight.position.set(5.5, 8.5, 7.5);
  scene.add(keyLight);

  const faceGeo = new THREE.PlaneGeometry(CARD_WIDTH, CARD_HEIGHT);
  const entries = new Map<string, FocusEntry>();

  const createEntry = (card: CardHandle): FocusEntry => {
    // Starts with the thumbnail texture of the card, and keeps it if the full photo fails.
    const material = new THREE.MeshBasicMaterial({
      map: card.texture,
      transparent: true,
      opacity: 0,
      fog: false,
      toneMapped: false,
    });
    const group = new THREE.Group();
    const face = new THREE.Mesh(faceGeo, material);
    face.scale.y = card.height / CARD_HEIGHT;
    group.add(face);
    for (const clip of card.clips) {
      const copy = clip.clone();
      copy.position.y += CLIP_RAISE;
      group.add(copy);
    }
    scene.add(group);

    const entry: FocusEntry = { group, material, fullTexture: null, disposed: false };

    void loadFullPhoto(card.item.photoName).then(
      (img) => {
        if (entry.disposed) return;
        const canvas = document.createElement('canvas');
        const scale = THREE.MathUtils.clamp(img.width / 400, 1, 3); // the card photo is 400px at scale 1
        renderPolaroidFrontCanvas(canvas, img, card.item.caption, card.item.dateLabel, scale);
        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = maxAnisotropy;
        entry.fullTexture = texture;
        material.map = texture;
      },
      () => {} // the thumbnail stays
    );

    return entry;
  };

  const removeEntry = (id: string, entry: FocusEntry) => {
    entry.disposed = true;
    scene.remove(entry.group);
    entry.material.dispose();
    entry.fullTexture?.dispose();
    entries.delete(id);
  };

  return {
    /** Call after the cards have been positioned for this frame. */
    update(cards: CardHandle[], focusedId: string | null, delta: number) {
      for (const card of cards) {
        const isFocused = card.id === focusedId;
        let entry = entries.get(card.id);
        if (!entry) {
          if (!isFocused) continue;
          entry = createEntry(card);
          entries.set(card.id, entry);
        }

        const { material, group } = entry;
        material.opacity = THREE.MathUtils.lerp(material.opacity, isFocused ? 1 : 0, 1 - Math.exp(-8 * delta));
        group.position.copy(card.group.position);
        group.quaternion.copy(card.group.quaternion);
        group.scale.copy(card.group.scale);

        // Once covered, hide the card underneath so it cannot glow around the edges.
        if (material.opacity > 0.98) card.group.visible = false;
        if (!isFocused && material.opacity < 0.02) removeEntry(card.id, entry);
      }
    },
    render(renderer: THREE.WebGLRenderer, camera: THREE.Camera) {
      if (entries.size === 0) return;
      renderer.autoClear = false;
      renderer.clearDepth();
      renderer.render(scene, camera);
      renderer.autoClear = true;
    },
    dispose() {
      entries.forEach((entry, id) => removeEntry(id, entry));
      faceGeo.dispose();
    },
  };
}

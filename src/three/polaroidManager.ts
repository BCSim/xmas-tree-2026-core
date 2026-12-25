import * as THREE from 'three';
import {
  CARD_DEPTH,
  CARD_HEIGHT,
  CARD_WIDTH,
  TREE_BASE_Y,
  TREE_HEIGHT,
} from '../constants/milestones';
import type { PolaroidItem } from '../types/xmas';
import {
  createMilestoneArtworkDataUrl,
  getCardHeight,
  renderPolaroidFrontCanvas,
} from '../utils/milestoneArtwork';
import { loadThumbnail } from '../utils/photoVault';
import { computePolaroidSlotLayout, getTreeRadiusAtRatio } from '../utils/treeMath';

export interface CardHandle {
  id: string;
  item: PolaroidItem;
  group: THREE.Group;
  clips: THREE.Object3D[];
  /** CARD_HEIGHT, or less when the card has no caption. */
  height: number;
  /** Known once the thumbnail has loaded. */
  hasClip: boolean;
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  frontMat: THREE.MeshStandardMaterial;
  basePos: THREE.Vector3;
  baseQuat: THREE.Quaternion;
  scatterPos: THREE.Vector3;
  scatterQuat: THREE.Quaternion;
  phase: number;
}

export interface PolaroidManager {
  getCards: () => CardHandle[];
  getPickables: () => THREE.Object3D[];
  /** Resolves once every thumbnail has loaded or failed. */
  thumbnailsSettled: Promise<unknown>;
  dispose: () => void;
}

export function createPolaroidManager(
  scene: THREE.Scene,
  maxAnisotropy: number,
  items: PolaroidItem[]
): PolaroidManager {
  const cardBodyGeo = new THREE.BoxGeometry(CARD_WIDTH, CARD_HEIGHT, CARD_DEPTH);
  const cardFaceGeo = new THREE.PlaneGeometry(CARD_WIDTH - 0.012, CARD_HEIGHT - 0.012);
  const clipWoodGeo = new THREE.BoxGeometry(0.068, 0.155, 0.028);
  const clipSpringGeo = new THREE.TorusGeometry(0.022, 0.007, 8, 16);

  const cardPaperMat = new THREE.MeshStandardMaterial({ color: '#ede3ce', roughness: 0.82, metalness: 0.02 });
  const woodMat = new THREE.MeshStandardMaterial({ color: '#a87849', roughness: 0.72, metalness: 0.04 });
  const springMat = new THREE.MeshStandardMaterial({ color: '#c9a653', roughness: 0.3, metalness: 0.88 });

  const lookHelper = new THREE.Object3D();

  const disposeCard = (card: CardHandle) => {
    scene.remove(card.group);
    card.texture.dispose();
    card.frontMat.dispose();
  };

  /** Stretches the card to this height and keeps the clips on its top edge. */
  const setHeight = (card: CardHandle, height: number) => {
    const [body, front, clipFront, clipBack, clipSpring] = card.group.children;
    body.scale.y = height / CARD_HEIGHT;
    front.scale.y = height / CARD_HEIGHT;
    clipFront.position.y = height / 2 + 0.028;
    clipBack.position.y = height / 2 + 0.028;
    clipSpring.position.y = height / 2 + 0.036;
    card.height = height;
  };

  const createCardHandle = (item: PolaroidItem, idx: number): CardHandle => {
    const group = new THREE.Group();
    const canvas = document.createElement('canvas');
    renderPolaroidFrontCanvas(canvas, null, item.caption, item.dateLabel);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = maxAnisotropy;

    const frontMat = new THREE.MeshStandardMaterial({
      map: texture,
      roughness: 0.78,
      metalness: 0.0,
      emissive: new THREE.Color('#ffffff'),
      emissiveMap: texture,
      emissiveIntensity: 0.28,
    });

    const bodyMesh = new THREE.Mesh(cardBodyGeo, cardPaperMat);
    bodyMesh.userData.polaroidId = item.id;
    group.add(bodyMesh);

    const frontMesh = new THREE.Mesh(cardFaceGeo, frontMat);
    frontMesh.position.z = CARD_DEPTH / 2 + 0.002;
    frontMesh.userData.polaroidId = item.id;
    group.add(frontMesh);

    const clipFront = new THREE.Mesh(clipWoodGeo, woodMat);
    clipFront.position.set(0, 0, 0.015);
    clipFront.rotation.x = -0.05;
    clipFront.userData.polaroidId = item.id;
    group.add(clipFront);

    const clipBack = new THREE.Mesh(clipWoodGeo, woodMat);
    clipBack.position.set(0, 0, -0.015);
    clipBack.rotation.x = 0.05;
    clipBack.userData.polaroidId = item.id;
    group.add(clipBack);

    const clipSpring = new THREE.Mesh(clipSpringGeo, springMat);
    clipSpring.rotation.y = Math.PI / 2;
    clipSpring.userData.polaroidId = item.id;
    group.add(clipSpring);

    scene.add(group);
    const card: CardHandle = {
      id: item.id,
      item,
      group,
      clips: [clipFront, clipBack, clipSpring],
      height: CARD_HEIGHT,
      hasClip: false,
      canvas,
      texture,
      frontMat,
      basePos: new THREE.Vector3(),
      baseQuat: new THREE.Quaternion(),
      scatterPos: new THREE.Vector3(),
      scatterQuat: new THREE.Quaternion(),
      phase: idx * 0.65,
    };
    setHeight(card, getCardHeight(item.caption, item.dateLabel));
    return card;
  };

  const loadCardImage = (card: CardHandle, item: PolaroidItem, order: number) => {
    const draw = (img: HTMLImageElement) => {
      const { caption, dateLabel } = card.item;
      const oldHeight = card.canvas.height;
      renderPolaroidFrontCanvas(card.canvas, img, caption, dateLabel, 1, card.hasClip);
      // A texture cannot change size on the graphics card, so a taller one starts afresh
      if (card.canvas.height !== oldHeight) card.texture.dispose();
      card.texture.needsUpdate = true;
    };

    return loadThumbnail(item.photoName).then(({ image, hasClip, caption, dateLabel }) => {
      card.hasClip = hasClip;
      card.item = { ...item, caption, dateLabel };
      setHeight(card, getCardHeight(caption, dateLabel));
      draw(image);
    }, () => {
      const artworkImg = new Image();
      artworkImg.onload = () => draw(artworkImg);
      artworkImg.src = createMilestoneArtworkDataUrl(order, item.dateLabel, item.caption, item.theme, order);
    });
  };

  const thumbnailLoads: Promise<void>[] = [];
  const cards = items.map((item, idx) => {
    const card = createCardHandle(item, idx);

    const slot = computePolaroidSlotLayout(idx, items.length);
    const radius = getTreeRadiusAtRatio(slot.heightRatio) + 0.34;
    const y = TREE_BASE_Y + slot.heightRatio * TREE_HEIGHT;
    card.basePos.set(Math.cos(slot.angle) * radius, y, Math.sin(slot.angle) * radius);

    lookHelper.position.copy(card.basePos);
    lookHelper.lookAt(card.basePos.x * 2.4, y + 0.55, card.basePos.z * 2.4);
    lookHelper.rotateZ(slot.tiltZ);
    card.baseQuat.copy(lookHelper.quaternion);

    card.scatterPos.set(...slot.scatterPos);
    lookHelper.position.copy(card.scatterPos);
    lookHelper.lookAt(0, card.scatterPos.y, 0);
    lookHelper.rotateY(Math.PI);
    lookHelper.rotateZ(slot.tiltZ * 1.5);
    card.scatterQuat.copy(lookHelper.quaternion);

    card.group.position.copy(card.basePos);
    card.group.quaternion.copy(card.baseQuat);

    thumbnailLoads.push(loadCardImage(card, item, idx + 1));
    return card;
  });

  const pickableMeshes: THREE.Object3D[] = cards.flatMap((card) =>
    card.group.children.filter((child) => child.userData.polaroidId)
  );

  return {
    getCards: () => cards,
    getPickables: () => pickableMeshes,
    thumbnailsSettled: Promise.all(thumbnailLoads),
    dispose: () => {
      cards.forEach(disposeCard);
      cardBodyGeo.dispose();
      cardFaceGeo.dispose();
      clipWoodGeo.dispose();
      clipSpringGeo.dispose();
      cardPaperMat.dispose();
      woodMat.dispose();
      springMat.dispose();
    },
  };
}
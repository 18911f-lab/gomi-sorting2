import * as THREE from 'three';
import {
  createBackboardTexture,
  createCourtTextures,
  createPenguinFaceTexture,
  createRibbonTexture,
  createWallTexture,
  ScoreboardCanvas,
} from './textures';
import {
  CatConfig,
  CatCostumeId,
  CatEarStyle,
  CatFaceStyle,
  CatPattern,
  CatTailStyle,
  DEFAULT_CAT_CONFIG,
  getChonkScale,
  getCoatPalette,
  getCollarOption,
} from './catConfig';
import { CATEGORY_META, type TrashCategory } from './types';

export type CatExpression = 'normal' | 'blink' | 'happy' | 'dash';

export interface CatRig {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  earL: THREE.Group;
  earR: THREE.Group;
  earBaseZ: number;
  chonkScale: { sx: number; sy: number; sz: number };
  tail: THREE.Group;
  legs: THREE.Group[];
  arms: THREE.Group[];
  holdAnchor: THREE.Object3D;
  auraRing: THREE.Mesh;
  nyanArmor: THREE.Group;
  shaderMaterials: THREE.ShaderMaterial[];
  setExpression: (expr: CatExpression) => void;
  dispose: () => void;
}

export interface HoopRig {
  category: TrashCategory;
  root: THREE.Group;
  baseX: number;
  x: number;
  rimPivot: THREE.Group;
  rimMesh: THREE.Mesh;
  netMesh: THREE.Mesh;
  netBasePos: Float32Array;
  glowMat: THREE.MeshStandardMaterial;
  bend: number;
  netWave: number;
}

export interface TrashVisual {
  group: THREE.Group;
  spinTarget: THREE.Object3D;
  halo: THREE.Mesh | null;
}

export interface ArenaBundle {
  group: THREE.Group;
  scoreboard: ScoreboardCanvas;
  boardGlowMat: THREE.MeshBasicMaterial;
  partyBeams: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; baseRotZ: number; phase: number }>;
  crowdMesh: THREE.InstancedMesh;
  crowdBase: Array<{ x: number; y: number; z: number; phase: number; rotY: number; scale: number }>;
  updateCrowd: (elapsed: number, waveElapsed: number, fever: boolean) => void;
  disposeCrowd: () => void;
  ribbonTex: THREE.CanvasTexture;
  spotLights: THREE.MeshStandardMaterial[];
  courtKeyMat: THREE.PointLight[];
}

function buildTsuchinokoLoafGeometry(): THREE.BufferGeometry {
  // Asymmetric kamaboko / mochi loaf resting flush at y = 0:
  // wider & plumper toward rump (-Z), slightly smaller rounded head (+Z),
  // subtle tucked-paw chest swell, zero floating capsule symmetry.
  const geo = new THREE.SphereGeometry(1, 44, 32);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    z *= 1.18;
    const rearFactor = Math.max(0, -z / 1.18);
    const frontFactor = Math.max(0, z / 1.18);

    // Asymmetric width: rounder & wider haunches (-Z), trimmer cute head (+Z)
    const widthScale = 0.78 + rearFactor * 0.14 - frontFactor * 0.08;
    // Slight waist pinch near the shoulders for unmistakable tsuchinoko-loaf contour
    const waist = 1.0 - 0.045 * Math.exp(-Math.pow((z - 0.28) / 0.34, 2));
    x *= widthScale * waist;

    // Height shaping: low cozy center of gravity, plump rear arch
    y *= 0.62 + rearFactor * 0.08;

    // Subtle tucked-front-paws chest contour ("香箱座り")
    if (z > 0.55 && y < 0.05 && Math.abs(x) < 0.45) {
      z += Math.cos(x * 3.0) * 0.025 * Math.max(0, 1.0 - Math.abs(y + 0.15) * 4.0);
    }

    // Gentle spine lift at the head (+Z)
    if (z > 0.3 && y > -0.1) {
      y += frontFactor * 0.075;
    }

    // Flatten belly onto the floor so it sits like soft mochi (onigiri/kamaboko profile)
    if (y < -0.31) {
      y = -0.31 + (y + 0.31) * 0.14;
    }

    // Shift origin strictly to bottom-center (y = 0)
    y += 0.39;
    pos.setXYZ(i, x, Math.max(0, y), z);
  }
  geo.computeVertexNormals();
  return geo;
}

function patternIndex(p: CatPattern): number {
  if (p === 'tabby') return 1.0;
  if (p === 'calico') return 2.0;
  if (p === 'tuxedo') return 3.0;
  return 0.0;
}

function createTsuchinokoShader(
  baseHex: number,
  shadowHex: number,
  rimHex: number,
  options?: {
    usePattern?: boolean;
    pattern?: CatPattern;
    bellyHex?: number;
    stripeHex?: number;
    stripeShadowHex?: number;
    collarHex?: number | null;
  },
): THREE.ShaderMaterial {
  const usePattern = Boolean(options?.usePattern);
  const patMode = usePattern ? patternIndex(options?.pattern ?? 'tabby') : 0.0;
  const collarHex = options?.collarHex;
  const hasCollar = usePattern && collarHex != null;

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uBaseColor: { value: new THREE.Color(baseHex) },
      uShadowColor: { value: new THREE.Color(shadowHex) },
      uRimColor: { value: new THREE.Color(rimHex) },
      uBellyColor: { value: new THREE.Color(options?.bellyHex ?? 0xfcf5e6) },
      uStripeColor: { value: new THREE.Color(options?.stripeHex ?? 0xae704d) },
      uStripeShadowColor: { value: new THREE.Color(options?.stripeShadowHex ?? 0x804b36) },
      uCollarColor: { value: new THREE.Color(collarHex ?? 0x14ad9e) },
      uHasCollar: { value: hasCollar ? 1.0 : 0.0 },
      uPatternMode: { value: patMode },
      uShowBelly: { value: usePattern ? 1.0 : 0.0 },
      uLightDir: { value: new THREE.Vector3(0.42, 0.82, 0.48).normalize() },
      uRimStrength: { value: 0.72 },
      uBulge: { value: 0.0 },
      uFever: { value: 0.0 },
      uFeverColor: { value: new THREE.Color(0xffe56b) },
    },
    vertexShader: `
      uniform float uBulge;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      varying vec3 vLocalPos;
      void main() {
        vec3 pos = position;
        // Mochi-like outward flare near the floor when squashing
        float groundFactor = 1.0 - smoothstep(0.0, 0.65, pos.y);
        float bulgeAmt = groundFactor * uBulge * 0.24;
        pos.x *= 1.0 + bulgeAmt;
        pos.z *= 1.0 + bulgeAmt * 0.78;
        vLocalPos = position;
        vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
        vViewPos = -mvPosition.xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      uniform vec3 uBaseColor;
      uniform vec3 uShadowColor;
      uniform vec3 uRimColor;
      uniform vec3 uBellyColor;
      uniform vec3 uStripeColor;
      uniform vec3 uStripeShadowColor;
      uniform vec3 uCollarColor;
      uniform float uHasCollar;
      uniform float uPatternMode;
      uniform float uShowBelly;
      uniform vec3 uLightDir;
      uniform float uRimStrength;
      uniform float uFever;
      uniform vec3 uFeverColor;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      varying vec3 vLocalPos;
      void main() {
        vec3 N = normalize(vNormalView);
        vec3 V = normalize(vViewPos);
        vec3 L = normalize(uLightDir);

        vec3 albedo = uBaseColor;
        vec3 shadeCol = uShadowColor;
        float bellyMask = 0.0;

        if (uShowBelly > 0.5) {
          bellyMask = 1.0 - smoothstep(0.14, 0.42, vLocalPos.y);
          albedo = mix(albedo, uBellyColor, bellyMask * 0.85);
          shadeCol = mix(shadeCol, uBellyColor * vec3(0.89, 0.80, 0.75), bellyMask * 0.58);
        }

        // Pattern 1: Tabby curved back stripes
        if (uPatternMode > 0.5 && uPatternMode < 1.5) {
          float topMask = smoothstep(0.32, 0.58, vLocalPos.y);
          float spineZ = vLocalPos.z + vLocalPos.x * vLocalPos.x * 0.22;
          float backRegion = smoothstep(-0.98, -0.58, spineZ) * (1.0 - smoothstep(0.32, 0.65, spineZ));
          float stripeWave = smoothstep(0.45, 0.72, cos((spineZ + 0.1) * 10.5));
          float sideFade = 1.0 - smoothstep(0.32, 0.72, abs(vLocalPos.x));
          float stripeMask = topMask * backRegion * stripeWave * sideFade;
          albedo = mix(albedo, uStripeColor, stripeMask * 0.72);
          shadeCol = mix(shadeCol, uStripeShadowColor, stripeMask * 0.68);
        }

        // Pattern 2: Calico / Mike spotted patches (clearly visible from rear & sides!)
        if (uPatternMode > 1.5 && uPatternMode < 2.5) {
          float p1 = 1.0 - smoothstep(0.34, 0.41, length(vLocalPos - vec3(-0.34, 0.66, -0.35)));
          float p2 = 1.0 - smoothstep(0.30, 0.37, length(vLocalPos - vec3(0.36, 0.72, 0.18)));
          float p3 = 1.0 - smoothstep(0.28, 0.35, length(vLocalPos - vec3(0.22, 0.52, -0.78)));
          float p4 = 1.0 - smoothstep(0.22, 0.28, length(vLocalPos - vec3(-0.26, 0.86, 0.56)));
          float orangeMask = clamp(p1 + p4, 0.0, 1.0);
          float darkMask = clamp(p2 + p3, 0.0, 1.0);
          albedo = mix(albedo, uStripeColor, orangeMask * 0.92);
          shadeCol = mix(shadeCol, uStripeColor * vec3(0.8, 0.65, 0.58), orangeMask * 0.88);
          albedo = mix(albedo, uStripeShadowColor, darkMask * 0.92);
          shadeCol = mix(shadeCol, uStripeShadowColor * vec3(0.75, 0.72, 0.72), darkMask * 0.88);
        }

        // Pattern 3: Tuxedo / Hachiware saddle & forehead split
        if (uPatternMode > 2.5) {
          float saddle = smoothstep(0.38, 0.48, vLocalPos.y) * (1.0 - smoothstep(0.55, 0.75, vLocalPos.z));
          float brow = smoothstep(0.68, 0.76, vLocalPos.y) * smoothstep(0.28, 0.44, vLocalPos.z) * smoothstep(0.05, 0.22, abs(vLocalPos.x));
          float tuxMask = clamp(saddle + brow, 0.0, 1.0);
          albedo = mix(albedo, uStripeColor, tuxMask * 0.9);
          shadeCol = mix(shadeCol, uStripeShadowColor, tuxMask * 0.86);
        }

        // Optional collar/ribbon band near front neck
        if (uHasCollar > 0.5) {
          float neckDist = abs(vLocalPos.z - 0.36);
          float ribbon = (1.0 - smoothstep(0.055, 0.085, neckDist)) * (1.0 - bellyMask * 0.32);
          albedo = mix(albedo, uCollarColor, ribbon * 0.92);
          shadeCol = mix(shadeCol, uCollarColor * 0.68, ribbon * 0.88);
        }

        // Half-Lambert wrapped shading + warm toon ramp
        float ndl = dot(N, L) * 0.5 + 0.5;
        float toon = smoothstep(0.30, 0.37, ndl) * 0.65 + smoothstep(0.68, 0.75, ndl) * 0.35;
        vec3 col = mix(shadeCol, albedo, toon);

        // Fresnel rim light ("擬似もふもふ") + rainbow/golden fever shimmer
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.5);
        vec3 rimTint = mix(uRimColor, uFeverColor, uFever * 0.85);
        float rimAmt = smoothstep(0.30, 0.85, fresnel) * (uRimStrength + uFever * 0.42);
        col += rimTint * rimAmt * 0.56;

        // Subtle warm ground bounce
        col *= mix(0.93, 1.03, smoothstep(0.0, 0.48, vLocalPos.y));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  mat.userData.swColor = new THREE.Color(baseHex);
  return mat;
}

function drawCatFace(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  expr: CatExpression,
  faceStyle: CatFaceStyle,
  isDarkCoat: boolean,
  customEyeHex?: string,
  hasGlasses?: boolean,
) {
  ctx.clearRect(0, 0, w, h);

  const lineCol = isDarkCoat ? '#f8fafc' : '#473026';
  const mouthCol = isDarkCoat ? '#f1f5f9' : '#5a3d31';
  const eyeCol = customEyeHex ?? (isDarkCoat ? '#fde047' : '#473026');
  const blushCol =
    expr === 'happy' || expr === 'dash'
      ? 'rgba(244, 114, 130, 0.55)'
      : 'rgba(232, 138, 130, 0.44)';

  // Rosy kawaii cheeks
  ctx.fillStyle = blushCol;
  ctx.beginPath();
  ctx.ellipse(134, 152, 36, 19, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(378, 152, 36, 19, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = lineCol;
  ctx.fillStyle = eyeCol;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (expr === 'blink') {
    ctx.lineWidth = 11;
    ctx.beginPath();
    ctx.moveTo(146, 118);
    ctx.quadraticCurveTo(174, 132, 202, 118);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(310, 118);
    ctx.quadraticCurveTo(338, 132, 366, 118);
    ctx.stroke();
  } else if (expr === 'happy') {
    // ＞ω＜ joyful dunk face!
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(146, 98);
    ctx.lineTo(192, 118);
    ctx.lineTo(146, 136);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(366, 98);
    ctx.lineTo(320, 118);
    ctx.lineTo(366, 136);
    ctx.stroke();
  } else if (faceStyle === 'chill' && expr !== 'dash') {
    // Calm sleepy yuru-chara eyes (ーωー)
    ctx.lineWidth = 11;
    ctx.beginPath();
    ctx.moveTo(146, 116);
    ctx.lineTo(202, 116);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(310, 116);
    ctx.lineTo(366, 116);
    ctx.stroke();
  } else if (faceStyle === 'smug' && expr !== 'dash') {
    // Mischievous half-lidded eyes + eyebrows
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(144, 106);
    ctx.lineTo(204, 110);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(308, 110);
    ctx.lineTo(368, 106);
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(174, 121, 16, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(338, 121, 16, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(169, 117, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(333, 117, 4.5, 0, Math.PI * 2);
    ctx.fill();
  } else {
    const big = faceStyle === 'sparkle' || expr === 'dash';
    const rx = faceStyle === 'sparkle' ? 23 : 18;
    const ry = big ? 25 : 21;
    ctx.beginPath();
    ctx.ellipse(174, 114, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(338, 114, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();

    // Inner dark pupil when light iris color (e.g. black cat golden eyes)
    if (customEyeHex) {
      ctx.fillStyle = '#18181b';
      ctx.beginPath();
      ctx.ellipse(174, 114, 9, ry * 0.65, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(338, 114, 9, ry * 0.65, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Glossy catchlights
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(167, 104, faceStyle === 'sparkle' ? 8.5 : 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(331, 104, faceStyle === 'sparkle' ? 8.5 : 6.5, 0, Math.PI * 2);
    ctx.fill();
    if (big) {
      ctx.beginPath();
      ctx.arc(184, 125, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(348, 125, 4.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Tiny soft pink button nose
  ctx.fillStyle = '#df8a84';
  ctx.beginPath();
  ctx.ellipse(256, 136, 12, 7.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Classic ω mouth
  ctx.strokeStyle = mouthCol;
  ctx.lineWidth = 8.5;
  ctx.beginPath();
  ctx.moveTo(220, 152);
  ctx.quadraticCurveTo(238, 174, 256, 148);
  ctx.quadraticCurveTo(274, 174, 292, 152);
  ctx.stroke();

  // Delicate whiskers
  ctx.strokeStyle = isDarkCoat ? 'rgba(241, 245, 249, 0.56)' : 'rgba(90, 61, 49, 0.56)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(106, 134);
  ctx.lineTo(62, 124);
  ctx.moveTo(108, 154);
  ctx.lineTo(66, 158);
  ctx.moveTo(406, 134);
  ctx.lineTo(450, 124);
  ctx.moveTo(404, 154);
  ctx.lineTo(446, 158);
  ctx.stroke();

  // Optional dainty round gold glasses for the Professor costume
  if (hasGlasses) {
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(174, 114, 44, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(338, 114, 44, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(218, 114);
    ctx.quadraticCurveTo(256, 102, 294, 114);
    ctx.stroke();
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(130, 108);
    ctx.lineTo(84, 96);
    ctx.moveTo(382, 108);
    ctx.lineTo(428, 96);
    ctx.stroke();
  }
}

function buildEarMesh(
  style: CatEarStyle,
  side: -1 | 1,
  earMat: THREE.Material,
  innerEarMat: THREE.Material,
  castShadow: boolean,
): { group: THREE.Group; baseZ: number } {
  const g = new THREE.Group();
  let baseZ = 0.38;

  if (style === 'round') {
    baseZ = 0.44;
    g.position.set(side * 0.38, 0.86, 0.52);
    g.rotation.set(0.2, -side * 0.12, -side * baseZ);
    const outer = new THREE.Mesh(new THREE.SphereGeometry(0.2, 18, 14), earMat);
    outer.scale.set(1.0, 0.94, 0.52);
    outer.position.y = 0.12;
    outer.castShadow = castShadow;
    g.add(outer);

    const inner = new THREE.Mesh(new THREE.SphereGeometry(0.115, 14, 10), innerEarMat);
    inner.scale.set(1.0, 0.92, 0.4);
    inner.position.set(0, 0.11, 0.085);
    g.add(inner);
  } else if (style === 'lop') {
    baseZ = 1.48;
    g.position.set(side * 0.48, 0.83, 0.5);
    g.rotation.set(0.18, side * 0.18, -side * baseZ);
    const outer = new THREE.Mesh(new THREE.CapsuleGeometry(0.145, 0.28, 6, 14), earMat);
    outer.scale.set(1.0, 1.0, 0.52);
    outer.position.y = 0.14;
    outer.castShadow = castShadow;
    g.add(outer);
  } else if (style === 'big') {
    baseZ = 0.46;
    g.position.set(side * 0.35, 0.87, 0.54);
    g.rotation.set(0.22, -side * 0.16, -side * baseZ);
    const outer = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.62, 20), earMat);
    outer.position.y = 0.24;
    outer.castShadow = castShadow;
    g.add(outer);

    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), earMat);
    tip.position.y = 0.51;
    g.add(tip);

    const inner = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.42, 16), innerEarMat);
    inner.position.set(0, 0.21, 0.095);
    g.add(inner);
  } else {
    // Classic rounded triangle cat ear
    baseZ = 0.38;
    g.position.set(side * 0.36, 0.88, 0.56);
    g.rotation.set(0.24, -side * 0.14, -side * baseZ);

    const outer = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.4, 20), earMat);
    outer.position.y = 0.15;
    outer.castShadow = castShadow;
    g.add(outer);

    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 8), earMat);
    tip.position.y = 0.31;
    g.add(tip);

    const inner = new THREE.Mesh(new THREE.ConeGeometry(0.125, 0.26, 16), innerEarMat);
    inner.position.set(0, 0.13, 0.085);
    g.add(inner);
  }

  return { group: g, baseZ };
}

function buildTailMesh(
  style: CatTailStyle,
  tailMat: THREE.Material,
  castShadow: boolean,
): THREE.Group {
  const tail = new THREE.Group();
  tail.position.set(0, 0.32, -1.04);

  if (style === 'long') {
    const seg1 = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.56, 8, 14), tailMat);
    seg1.position.set(0, 0.2, -0.26);
    seg1.rotation.x = -0.98;
    seg1.castShadow = castShadow;
    tail.add(seg1);
    const tip = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.36, 8, 12), tailMat);
    tip.position.set(0, 0.52, -0.48);
    tip.rotation.x = -0.35;
    tip.castShadow = castShadow;
    tail.add(tip);
  } else if (style === 'fluffy') {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(0.26, 16, 14), tailMat);
    puff.position.set(0, 0.16, -0.14);
    puff.castShadow = castShadow;
    tail.add(puff);
    const puff2 = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10), tailMat);
    puff2.position.set(0, 0.32, -0.24);
    tail.add(puff2);
  } else if (style === 'curly') {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.1, 10, 20), tailMat);
    ring.position.set(0, 0.3, -0.14);
    ring.rotation.y = Math.PI * 0.5;
    ring.castShadow = castShadow;
    tail.add(ring);
  } else {
    const tailMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.125, 0.32, 8, 16), tailMat);
    tailMesh.position.set(0, 0.12, -0.16);
    tailMesh.rotation.x = -0.92;
    tailMesh.castShadow = castShadow;
    tail.add(tailMesh);
  }

  return tail;
}

function buildAccessory(
  accessory: CatConfig['accessory'],
  collarHex: number | null,
  castShadow: boolean,
): THREE.Group | null {
  if (accessory === 'none') return null;
  const g = new THREE.Group();

  if (accessory === 'mikan') {
    // Classic Japanese kotatsu tangerine on top of the loaf cat's head!
    g.position.set(0, 0.99, 0.44);
    const mikan = new THREE.Mesh(
      new THREE.SphereGeometry(0.2, 18, 14),
      new THREE.MeshStandardMaterial({ color: 0xff8c1a, roughness: 0.48, metalness: 0.0 }),
    );
    mikan.scale.set(1.08, 0.86, 1.08);
    mikan.castShadow = castShadow;
    g.add(mikan);
    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.032, 0.09, 8),
      new THREE.MeshStandardMaterial({ color: 0x3b6e22, roughness: 0.7 }),
    );
    stem.position.y = 0.16;
    g.add(stem);
    const leaf = new THREE.Mesh(
      new THREE.SphereGeometry(0.09, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.55 }),
    );
    leaf.scale.set(1.35, 0.28, 0.65);
    leaf.position.set(0.09, 0.19, 0.02);
    leaf.rotation.z = 0.35;
    g.add(leaf);
  } else if (accessory === 'leaf') {
    // Cute yuru-chara sprout / leaf on top of head
    g.position.set(0, 0.98, 0.46);
    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.024, 0.03, 0.24, 8),
      new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.65 }),
    );
    stem.position.y = 0.1;
    stem.rotation.z = -0.18;
    g.add(stem);
    const leafL = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 12, 8),
      new THREE.MeshStandardMaterial({ color: 0x4ade80, roughness: 0.55 }),
    );
    leafL.scale.set(1.25, 0.26, 0.68);
    leafL.position.set(-0.14, 0.24, 0);
    leafL.rotation.z = -0.45;
    leafL.castShadow = castShadow;
    g.add(leafL);
    const leafR = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 12, 8),
      new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.55 }),
    );
    leafR.scale.set(1.25, 0.26, 0.68);
    leafR.position.set(0.16, 0.24, 0);
    leafR.rotation.z = 0.4;
    leafR.castShadow = castShadow;
    g.add(leafR);
  } else if (accessory === 'ribbon') {
    // Cute bow resting by the left ear / forehead
    g.position.set(-0.22, 0.99, 0.62);
    g.rotation.set(-0.15, -0.25, 0.22);
    const ribMat = new THREE.MeshStandardMaterial({
      color: collarHex ?? 0xef4444,
      roughness: 0.45,
      metalness: 0.05,
    });
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), ribMat);
    g.add(knot);
    const wingL = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.24, 12), ribMat);
    wingL.position.set(-0.14, 0, 0);
    wingL.rotation.z = -Math.PI * 0.5;
    wingL.castShadow = castShadow;
    g.add(wingL);
    const wingR = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.24, 12), ribMat);
    wingR.position.set(0.14, 0, 0);
    wingR.rotation.z = Math.PI * 0.5;
    wingR.castShadow = castShadow;
    g.add(wingR);
  } else if (accessory === 'cap') {
    // Mini sporty basketball cap tilted casually
    g.position.set(0, 0.98, 0.44);
    g.rotation.set(0.08, 0.0, 0.06);
    const capColor = collarHex ?? 0xf59e0b;
    const capMat = new THREE.MeshStandardMaterial({ color: capColor, roughness: 0.62 });
    const brimMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.55 });
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.55),
      capMat,
    );
    dome.scale.set(1.06, 0.8, 1.08);
    dome.castShadow = castShadow;
    g.add(dome);
    const button = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), brimMat);
    button.position.y = 0.25;
    g.add(button);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.31, 0.05, 16, 1, false, -0.9, 1.8), brimMat);
    brim.position.set(0, 0.02, 0.24);
    brim.rotation.x = 0.14;
    brim.castShadow = castShadow;
    g.add(brim);
  }

  return g;
}

function createBadgeTexture(text: string, bg: string, fg: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.arc(64, 64, 58, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = fg;
  ctx.lineWidth = 8;
  ctx.stroke();
  ctx.fillStyle = fg;
  ctx.font = '900 72px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 64, 68);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildCostume(
  costume: CatCostumeId,
  castShadow: boolean,
): { group: THREE.Group; extraTextures: THREE.Texture[] } | null {
  if (costume === 'none') return null;
  const g = new THREE.Group();
  const extraTextures: THREE.Texture[] = [];

  if (costume === 'worker') {
    // Yellow safety hard hat with front headlamp + high-vis orange/white safety harness on back
    const yellowMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.28, metalness: 0.08 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 });
    const vestMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.58 });

    const hat = new THREE.Group();
    hat.position.set(0, 0.94, 0.46);
    hat.rotation.x = 0.06;
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.37, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.56),
      yellowMat,
    );
    dome.scale.set(1.06, 0.88, 1.08);
    dome.castShadow = castShadow;
    hat.add(dome);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.43, 0.45, 0.045, 22), yellowMat);
    brim.scale.set(1.02, 1.0, 1.12);
    brim.position.set(0, 0.02, 0.04);
    brim.castShadow = castShadow;
    hat.add(brim);
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.14, 0.58), yellowMat);
    rib.position.set(0, 0.24, 0.0);
    hat.add(rib);
    const lamp = new THREE.Mesh(
      new THREE.CylinderGeometry(0.075, 0.085, 0.08, 12),
      new THREE.MeshStandardMaterial({ color: 0xe0f2fe, emissive: 0xfef08a, emissiveIntensity: 0.9 }),
    );
    lamp.rotation.x = Math.PI / 2;
    lamp.position.set(0, 0.14, 0.37);
    hat.add(lamp);
    g.add(hat);

    // High-vis vest sash draped visibly across the back
    const sash = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.14, 0.72), vestMat);
    sash.position.set(0, 0.74, -0.34);
    sash.rotation.x = -0.14;
    g.add(sash);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.05, 0.22), whiteMat);
    stripe.position.set(0, 0.82, -0.34);
    stripe.rotation.x = -0.14;
    g.add(stripe);
  } else if (costume === 'ace') {
    // Crimson sports headband + fluttering tail ribbons behind + #7 jersey badge on back
    const redMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.55 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 });

    const band = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.055, 8, 28), redMat);
    band.position.set(0, 0.85, 0.44);
    band.rotation.x = Math.PI * 0.5 - 0.18;
    band.castShadow = castShadow;
    g.add(band);

    const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.022, 6, 28), whiteMat);
    stripe.position.set(0, 0.85, 0.44);
    stripe.rotation.x = Math.PI * 0.5 - 0.18;
    g.add(stripe);

    // Two fluttering ribbon tails pointing back
    const tailL = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.03, 0.48), redMat);
    tailL.position.set(-0.14, 0.9, -0.05);
    tailL.rotation.set(0.28, 0.22, 0.08);
    g.add(tailL);
    const tailR = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.03, 0.44), whiteMat);
    tailR.position.set(0.12, 0.92, -0.02);
    tailR.rotation.set(0.32, -0.25, -0.08);
    g.add(tailR);

    // Sporty #7 jersey badge across the back!
    const badgeTex = createBadgeTexture('7', '#ef4444', '#ffffff');
    extraTextures.push(badgeTex);
    const badge = new THREE.Mesh(
      new THREE.CircleGeometry(0.3, 20),
      new THREE.MeshBasicMaterial({ map: badgeTex, side: THREE.DoubleSide }),
    );
    badge.position.set(0, 0.94, -0.34);
    badge.rotation.x = -Math.PI * 0.5 + 0.18;
    g.add(badge);
  } else if (costume === 'professor') {
    // Academic mortarboard hat with golden tassel + red bow tie on chest (glasses drawn on face decal!)
    const blackMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.72, roughness: 0.28 });
    const bowMat = new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.48 });

    const cap = new THREE.Group();
    cap.position.set(0, 0.97, 0.46);
    cap.rotation.set(0.06, 0.12, -0.04);
    const skull = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.28, 0.16, 18), blackMat);
    skull.position.y = 0.06;
    skull.castShadow = castShadow;
    cap.add(skull);
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.05, 0.68), blackMat);
    board.position.y = 0.16;
    board.castShadow = castShadow;
    cap.add(board);
    const btn = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), goldMat);
    btn.position.y = 0.2;
    cap.add(btn);
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.34, 6), goldMat);
    cord.position.set(0.2, 0.18, 0.12);
    cord.rotation.z = -1.25;
    cap.add(cord);
    const tassel = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.055, 0.24, 8), goldMat);
    tassel.position.set(0.36, 0.04, 0.16);
    cap.add(tassel);
    g.add(cap);

    // Dapper red bow tie on the chest
    const bow = new THREE.Group();
    bow.position.set(0, 0.24, 1.0);
    bow.add(new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), bowMat));
    const bL = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.18, 10), bowMat);
    bL.position.x = -0.1;
    bL.rotation.z = -Math.PI * 0.5;
    bow.add(bL);
    const bR = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.18, 10), bowMat);
    bR.position.x = 0.1;
    bR.rotation.z = Math.PI * 0.5;
    bow.add(bR);
    g.add(bow);
  } else if (costume === 'firefighter') {
    // Classic wide-brimmed red fire helmet with gold emblem shield + yellow reflective collar band
    const redMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.25, metalness: 0.1 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.78, roughness: 0.22 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xca8a04, emissiveIntensity: 0.25 });

    const helm = new THREE.Group();
    helm.position.set(0, 0.94, 0.44);
    helm.rotation.x = 0.04;
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.36, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.56),
      redMat,
    );
    dome.scale.set(1.06, 0.92, 1.12);
    dome.castShadow = castShadow;
    helm.add(dome);
    // Elongated classic rear brim
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.5, 0.045, 22), redMat);
    brim.scale.set(1.02, 1.0, 1.24);
    brim.position.set(0, 0.01, -0.08);
    brim.castShadow = castShadow;
    helm.add(brim);
    // Gold front shield emblem
    const shield = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.26, 0.05), goldMat);
    shield.position.set(0, 0.18, 0.35);
    shield.rotation.x = -0.25;
    helm.add(shield);
    // Gold crest ridge
    const crest = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 0.56), goldMat);
    crest.position.set(0, 0.28, -0.04);
    helm.add(crest);
    g.add(helm);

    // Reflective safety band wrapping the back
    const backBand = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.11, 0.24), stripeMat);
    backBand.position.set(0, 0.72, -0.46);
    backBand.rotation.x = -0.18;
    g.add(backBand);
  } else if (costume === 'eco') {
    // Emerald patrol cap with gold recycle badge + flowing green hero cape!
    const emeraldMat = new THREE.MeshStandardMaterial({ color: 0x10b981, roughness: 0.45 });
    const darkGreen = new THREE.MeshStandardMaterial({ color: 0x065f46, roughness: 0.55 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xfde047, metalness: 0.75, roughness: 0.25 });

    const cap = new THREE.Group();
    cap.position.set(0, 0.96, 0.46);
    cap.rotation.x = 0.08;
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.3, 0.2, 20), emeraldMat);
    crown.position.y = 0.1;
    crown.castShadow = castShadow;
    cap.add(crown);
    const visor = new THREE.Mesh(
      new THREE.CylinderGeometry(0.34, 0.34, 0.04, 18, 1, false, -0.95, 1.9),
      darkGreen,
    );
    visor.position.set(0, 0.01, 0.24);
    visor.rotation.x = 0.14;
    cap.add(visor);
    const pin = new THREE.Mesh(new THREE.CircleGeometry(0.09, 12), goldMat);
    pin.position.set(0, 0.11, 0.34);
    cap.add(pin);
    g.add(cap);

    // Flowing emerald eco cape draped across the back!
    const cape = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.06, 1.12), emeraldMat);
    cape.position.set(0, 0.85, -0.44);
    cape.rotation.x = -0.24;
    cape.castShadow = castShadow;
    g.add(cape);
    const hem = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.065, 0.14), goldMat);
    hem.position.set(0, 0.72, -0.96);
    hem.rotation.x = -0.24;
    g.add(hem);
  } else if (costume === 'goldking') {
    // Sparkling golden crown with ruby/sapphire gems + royal crimson shoulder cape!
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xd97706,
      emissiveIntensity: 0.2,
      metalness: 0.88,
      roughness: 0.18,
    });
    const crimsonMat = new THREE.MeshStandardMaterial({ color: 0xbe123c, roughness: 0.65 });
    const furTrimMat = new THREE.MeshStandardMaterial({ color: 0xfefce8, roughness: 0.92 });

    const crown = new THREE.Group();
    crown.position.set(0, 0.97, 0.44);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.28, 0.22, 18), goldMat);
    band.position.y = 0.09;
    band.castShadow = castShadow;
    crown.add(band);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.22, 6), goldMat);
      spike.position.set(Math.sin(a) * 0.28, 0.26, Math.cos(a) * 0.28);
      crown.add(spike);
      const gem = new THREE.Mesh(
        new THREE.SphereGeometry(0.048, 8, 8),
        new THREE.MeshStandardMaterial({
          color: i % 2 === 0 ? 0xf43f5e : 0x38bdf8,
          roughness: 0.1,
          metalness: 0.2,
        }),
      );
      gem.position.set(Math.sin(a) * 0.305, 0.09, Math.cos(a) * 0.305);
      crown.add(gem);
    }
    g.add(crown);

    // Royal crimson cape with plush white ermine trim
    const cape = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.065, 1.2), crimsonMat);
    cape.position.set(0, 0.86, -0.46);
    cape.rotation.x = -0.22;
    cape.castShadow = castShadow;
    g.add(cape);
    const trimFront = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.09, 0.18), furTrimMat);
    trimFront.position.set(0, 0.98, 0.04);
    trimFront.rotation.x = -0.22;
    g.add(trimFront);
    const trimBack = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.09, 0.16), furTrimMat);
    trimBack.position.set(0, 0.72, -1.04);
    trimBack.rotation.x = -0.22;
    g.add(trimBack);
  } else if (costume === 'sennin') {
    // Dojo-exclusive Hermit Master (仙人) costume sculpted for the baguette tsuchineko loaf!
    const whiskerWhite = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.78,
      metalness: 0.0,
      emissive: 0xf1f5f9,
      emissiveIntensity: 0.14,
    });
    const indigoMat = new THREE.MeshStandardMaterial({ color: 0x222c47, roughness: 0.72 });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xe5c46c,
      emissive: 0x8f6b24,
      emissiveIntensity: 0.16,
      metalness: 0.65,
      roughness: 0.3,
    });
    const crimsonMat = new THREE.MeshStandardMaterial({ color: 0xb83227, roughness: 0.58 });
    const washiMat = new THREE.MeshStandardMaterial({ color: 0xf5ebd1, roughness: 0.85 });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x4b2e1e, roughness: 0.7 });

    // Cute kotatsu mikan perched peacefully on top of head
    const mikanG = new THREE.Group();
    mikanG.position.set(0, 0.99, 0.44);
    const mikan = new THREE.Mesh(
      new THREE.SphereGeometry(0.19, 18, 14),
      new THREE.MeshStandardMaterial({ color: 0xff8c1a, roughness: 0.48 }),
    );
    mikan.scale.set(1.08, 0.86, 1.08);
    mikan.castShadow = castShadow;
    mikanG.add(mikan);
    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.024, 0.032, 0.085, 8),
      new THREE.MeshStandardMaterial({ color: 0x3b6e22, roughness: 0.7 }),
    );
    stem.position.y = 0.15;
    mikanG.add(stem);
    const leaf = new THREE.Mesh(
      new THREE.SphereGeometry(0.088, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.55 }),
    );
    leaf.scale.set(1.35, 0.28, 0.65);
    leaf.position.set(0.085, 0.18, 0.02);
    leaf.rotation.z = 0.35;
    mikanG.add(leaf);
    g.add(mikanG);

    // Wispy white sage eyebrows floating cleanly over the sleepy face
    for (const side of [-1, 1] as const) {
      const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.22, 6, 12), whiskerWhite);
      brow.position.set(side * 0.2, 0.69, 1.06);
      brow.rotation.z = Math.PI * 0.5 - side * 0.26;
      brow.rotation.y = side * -0.28;
      g.add(brow);
      const browTip = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.18, 8), whiskerWhite);
      browTip.position.set(side * 0.36, 0.66, 0.99);
      browTip.rotation.z = -side * 1.92;
      browTip.rotation.y = side * -0.4;
      g.add(browTip);
    }

    // Long curled hermit mustache flanking the ω mouth
    for (const side of [-1, 1] as const) {
      const stache = new THREE.Mesh(new THREE.CapsuleGeometry(0.042, 0.25, 6, 12), whiskerWhite);
      stache.position.set(side * 0.21, 0.42, 1.12);
      stache.rotation.z = Math.PI * 0.5 + side * 0.24;
      stache.rotation.y = side * -0.34;
      g.add(stache);
      const curl = new THREE.Mesh(
        new THREE.TorusGeometry(0.068, 0.024, 8, 14, Math.PI * 1.25),
        whiskerWhite,
      );
      curl.position.set(side * 0.35, 0.41, 1.04);
      curl.rotation.y = side * -0.45;
      curl.rotation.z = side > 0 ? -0.4 : Math.PI + 0.4;
      g.add(curl);
    }

    // Fluffy white chin beard tuft right under the mouth
    const beardBase = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), whiskerWhite);
    beardBase.scale.set(1.05, 0.95, 0.72);
    beardBase.position.set(0, 0.27, 1.11);
    g.add(beardBase);
    const beardTip = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.22, 10), whiskerWhite);
    beardTip.rotation.x = Math.PI - 0.18;
    beardTip.position.set(0, 0.14, 1.13);
    g.add(beardTip);

    // Traditional indigo haori cape draped across the plump baguette back
    const cape = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.065, 1.08), indigoMat);
    cape.position.set(0, 0.85, -0.34);
    cape.rotation.x = -0.2;
    cape.castShadow = castShadow;
    g.add(cape);
    const goldHemBack = new THREE.Mesh(new THREE.BoxGeometry(1.21, 0.072, 0.12), goldMat);
    goldHemBack.position.set(0, 0.74, -0.84);
    goldHemBack.rotation.x = -0.2;
    g.add(goldHemBack);
    const goldHemFront = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.074, 0.11), goldMat);
    goldHemFront.position.set(0, 0.95, 0.16);
    goldHemFront.rotation.x = -0.2;
    g.add(goldHemFront);

    // Crimson & gold braided cord around the neck/shoulders
    const cord = new THREE.Mesh(
      new THREE.TorusGeometry(0.56, 0.042, 8, 28, Math.PI * 1.45),
      crimsonMat,
    );
    cord.position.set(0, 0.61, 0.34);
    cord.rotation.x = Math.PI * 0.42;
    cord.rotation.z = Math.PI * 0.78;
    g.add(cord);
    const clasp = new THREE.Mesh(new THREE.SphereGeometry(0.062, 10, 8), goldMat);
    clasp.position.set(0, 0.18, 0.98);
    g.add(clasp);

    // Rolled cream washi Tips scroll strapped diagonally across the haori cape
    const scrollG = new THREE.Group();
    scrollG.position.set(0, 0.92, -0.44);
    scrollG.rotation.y = 0.28;
    scrollG.rotation.x = -0.2;
    const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.96, 16), washiMat);
    roll.rotation.z = Math.PI * 0.5;
    roll.castShadow = castShadow;
    scrollG.add(roll);
    for (const s of [-1, 1] as const) {
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.065, 14), woodMat);
      cap.rotation.z = Math.PI * 0.5;
      cap.position.x = s * 0.49;
      scrollG.add(cap);
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 8), goldMat);
      knob.position.x = s * 0.54;
      scrollG.add(knob);
    }
    const tie = new THREE.Mesh(new THREE.CylinderGeometry(0.104, 0.104, 0.11, 14), crimsonMat);
    tie.rotation.z = Math.PI * 0.5;
    scrollG.add(tie);
    g.add(scrollG);
  }

  return { group: g, extraTextures };
}

export function createCatModel(
  maxAnisotropy: number,
  castShadow: boolean,
  config: CatConfig = DEFAULT_CAT_CONFIG,
): CatRig {
  const root = new THREE.Group();
  const body = new THREE.Group(); // Origin strictly at bottom-center (y = 0)
  root.add(body);

  const coat = getCoatPalette(config.coatId);
  const collar = getCollarOption(config.collarId);
  const chonkScale = getChonkScale(config.chonk);

  const furMat = createTsuchinokoShader(coat.baseHex, coat.shadowHex, coat.rimHex, {
    usePattern: true,
    pattern: config.pattern,
    bellyHex: coat.bellyHex,
    stripeHex: coat.stripeHex,
    stripeShadowHex: coat.stripeShadowHex,
    collarHex: collar.hex,
  });
  const earMat = createTsuchinokoShader(coat.baseHex, coat.shadowHex, coat.rimHex);
  const innerEarMat = createTsuchinokoShader(coat.innerEarHex, coat.shadowHex, coat.rimHex);
  const tailMat = createTsuchinokoShader(coat.tailHex, coat.shadowHex, coat.rimHex);
  const shaderMaterials = [furMat, earMat, innerEarMat, tailMat];

  // Primary asymmetric tsuchinoko loaf body (no legs/arms — tucked paws!)
  const bodyGeo = buildTsuchinokoLoafGeometry();
  const bodyMesh = new THREE.Mesh(bodyGeo, furMat);
  bodyMesh.castShadow = castShadow;
  bodyMesh.receiveShadow = castShadow;
  body.add(bodyMesh);

  // Separate stylized cat ears pivoted at base for independent twitching
  const earLBuild = buildEarMesh(config.ear, -1, earMat, innerEarMat, castShadow);
  const earRBuild = buildEarMesh(config.ear, 1, earMat, innerEarMat, castShadow);
  body.add(earLBuild.group);
  body.add(earRBuild.group);

  // Tail variant pivoted at rump base
  const tail = buildTailMesh(config.tail, tailMat, castShadow);
  body.add(tail);

  // Costume takes priority on head to prevent clipping with small head accessories
  const costumeBuild = buildCostume(config.costume, castShadow);
  const extraTextures: THREE.Texture[] = costumeBuild ? costumeBuild.extraTextures : [];
  if (costumeBuild) {
    body.add(costumeBuild.group);
  } else {
    const accGroup = buildAccessory(config.accessory, collar.hex, castShadow);
    if (accGroup) body.add(accGroup);
  }

  // Dynamic collar bell when collar is enabled (skip for professor bow tie & sennin beard to avoid overlap)
  if (collar.hex != null && config.costume !== 'professor' && config.costume !== 'sennin') {
    const bell = new THREE.Mesh(
      new THREE.SphereGeometry(0.085, 12, 10),
      new THREE.MeshStandardMaterial({ color: 0xfde047, metalness: 0.85, roughness: 0.2 }),
    );
    bell.position.set(0, 0.22, 0.99);
    body.add(bell);
  }

  // Dynamic Canvas face decal curved cleanly across the front (+Z) — zero extra face geometry!
  const faceCanvas = document.createElement('canvas');
  faceCanvas.width = 512;
  faceCanvas.height = 256;
  const faceCtx = faceCanvas.getContext('2d')!;
  const faceTex = new THREE.CanvasTexture(faceCanvas);
  faceTex.colorSpace = THREE.SRGBColorSpace;
  faceTex.anisotropy = maxAnisotropy;
  const isDarkCoat = coat.id === 'kuro';
  const hasGlasses = config.costume === 'professor';
  drawCatFace(faceCtx, 512, 256, 'normal', config.face, isDarkCoat, coat.eyeHex, hasGlasses);

  const faceGeo = new THREE.SphereGeometry(0.75, 28, 18, -0.62, 1.24, Math.PI * 0.31, 0.54);
  const faceMat = new THREE.MeshBasicMaterial({
    map: faceTex,
    transparent: true,
    depthWrite: false,
  });
  const faceMesh = new THREE.Mesh(faceGeo, faceMat);
  faceMesh.userData.isDecal = true;
  faceMesh.position.set(0, 0.52, 0.485);
  faceMesh.rotation.x = 0.06;
  faceMesh.rotation.y = Math.PI * 0.5;
  faceMesh.scale.set(0.95, 0.84, 0.94);
  body.add(faceMesh);

  let currentExpr: CatExpression = 'normal';
  const setExpression = (expr: CatExpression) => {
    if (expr === currentExpr) return;
    currentExpr = expr;
    drawCatFace(faceCtx, 512, 256, expr, config.face, isDarkCoat, coat.eyeHex, hasGlasses);
    faceTex.needsUpdate = true;
  };

  // Dummy empty head/legs/arms groups to stay API-compatible without extra draw calls
  const head = new THREE.Group();
  body.add(head);
  const legs: THREE.Group[] = [];
  const arms: THREE.Group[] = [];

  // FEVER Nyan Cat Pop-Tart snack armor (hidden normally, pops in smoothly during FEVER!)
  const nyanArmor = new THREE.Group();
  nyanArmor.position.set(0, 0.5, -0.18);
  const toastMat = new THREE.MeshStandardMaterial({
    color: 0xf4c98e,
    roughness: 0.72,
    metalness: 0.0,
    emissive: 0x92400e,
    emissiveIntensity: 0.14,
  });
  const crustMat = new THREE.MeshStandardMaterial({
    color: 0xd9944c,
    roughness: 0.8,
    metalness: 0.0,
  });
  const icingMat = new THREE.MeshStandardMaterial({
    color: 0xff85c8,
    roughness: 0.32,
    metalness: 0.04,
    emissive: 0xff4fa3,
    emissiveIntensity: 0.32,
  });
  const sprinkleColors = [0xff1e70, 0xffe600, 0x38bdf8, 0x4ade80, 0xffffff, 0xc084fc];
  const sprinkleGeo = new THREE.BoxGeometry(0.11, 0.05, 0.055);
  const sprinkleMats = sprinkleColors.map(
    (c) => new THREE.MeshBasicMaterial({ color: c }),
  );

  // Main chunky toast biscuit shell hugging the plump middle while leaving head/face/tail free
  const toastCore = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.78, 1.38), toastMat);
  toastCore.castShadow = castShadow;
  nyanArmor.add(toastCore);

  // Subtle darker baked crust edge frame around the biscuit
  const crustTop = new THREE.Mesh(new THREE.BoxGeometry(1.61, 0.1, 1.43), crustMat);
  crustTop.position.y = 0.36;
  nyanArmor.add(crustTop);
  const crustBot = new THREE.Mesh(new THREE.BoxGeometry(1.61, 0.1, 1.43), crustMat);
  crustBot.position.y = -0.34;
  nyanArmor.add(crustBot);

  // Thick glossy strawberry-pink icing slabs on top, left, right & back so it's unmistakable from every angle!
  const icingTop = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.1, 1.18), icingMat);
  icingTop.position.y = 0.41;
  nyanArmor.add(icingTop);
  const icingLeft = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.56, 1.14), icingMat);
  icingLeft.position.set(-0.77, 0.02, 0);
  nyanArmor.add(icingLeft);
  const icingRight = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.56, 1.14), icingMat);
  icingRight.position.set(0.77, 0.02, 0);
  nyanArmor.add(icingRight);
  const icingBack = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.56, 0.1), icingMat);
  icingBack.position.set(0, 0.02, -0.68);
  nyanArmor.add(icingBack);

  // Colorful candy sprinkles on top, sides & rear
  const sprinkleSpots: Array<[number, number, number, number, number]> = [
    [-0.42, 0.465, -0.28, 0, 0.35],
    [0.12, 0.465, -0.36, 0, -0.4],
    [0.44, 0.465, -0.1, 0, 0.8],
    [-0.24, 0.465, 0.24, 0, -0.6],
    [0.28, 0.465, 0.3, 0, 0.2],
    [-0.02, 0.465, 0.02, 0, 1.1],
    [-0.825, 0.16, -0.32, Math.PI * 0.5, 0.4],
    [-0.825, -0.1, -0.05, Math.PI * 0.5, -0.5],
    [-0.825, 0.12, 0.32, Math.PI * 0.5, 0.25],
    [0.825, 0.14, -0.3, Math.PI * 0.5, -0.4],
    [0.825, -0.12, 0.04, Math.PI * 0.5, 0.5],
    [0.825, 0.16, 0.3, Math.PI * 0.5, -0.2],
    [-0.4, 0.15, -0.735, 0, 0.5],
    [0.05, -0.08, -0.735, 0, -0.3],
    [0.38, 0.16, -0.735, 0, 0.7],
    [-0.18, 0.2, -0.735, 0, -0.6],
  ];
  sprinkleSpots.forEach(([sx, sy, sz, rx, ry], i) => {
    const sp = new THREE.Mesh(sprinkleGeo, sprinkleMats[i % sprinkleMats.length]);
    sp.position.set(sx, sy, sz);
    sp.rotation.set(rx, ry, rx !== 0 ? Math.PI * 0.5 : 0);
    nyanArmor.add(sp);
  });

  nyanArmor.visible = false;
  nyanArmor.scale.setScalar(0.001);
  body.add(nyanArmor);

  // Held trash anchor floating cleanly above the plump rounded back
  const holdAnchor = new THREE.Object3D();
  holdAnchor.position.set(0, 1.38, -0.05);
  body.add(holdAnchor);

  // Subtle floor ring (cyan normal / glowing gold during FEVER)
  const auraRing = new THREE.Mesh(
    new THREE.RingGeometry(0.92, 1.09, 36),
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    }),
  );
  auraRing.rotation.x = -Math.PI / 2;
  auraRing.position.y = 0.03;
  root.add(auraRing);

  const dispose = () => {
    faceTex.dispose();
    extraTextures.forEach((t) => t.dispose());
    bodyGeo.dispose();
    faceGeo.dispose();
    faceMat.dispose();
    shaderMaterials.forEach((m) => m.dispose());
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        if (obj.geometry !== bodyGeo && obj.geometry !== faceGeo) obj.geometry.dispose();
        const mat = obj.material;
        if (Array.isArray(mat)) {
          mat.forEach((m) => {
            if (m !== faceMat && !shaderMaterials.includes(m as THREE.ShaderMaterial)) m.dispose();
          });
        } else if (mat !== faceMat && !shaderMaterials.includes(mat as THREE.ShaderMaterial)) {
          mat.dispose();
        }
      }
    });
  };

  return {
    root,
    body,
    head,
    earL: earLBuild.group,
    earR: earRBuild.group,
    earBaseZ: earLBuild.baseZ,
    chonkScale: { sx: chonkScale.sx, sy: chonkScale.sy, sz: chonkScale.sz },
    tail,
    legs,
    arms,
    holdAnchor,
    auraRing,
    nyanArmor,
    shaderMaterials,
    setExpression,
    dispose,
  };
}

export function createHoopModel(
  category: TrashCategory,
  x: number,
  maxAnisotropy: number,
  castShadow: boolean,
): HoopRig {
  const root = new THREE.Group();
  root.position.set(x, 0, -15.6);

  const accentHex = CATEGORY_META[category].hex;

  const steelMat = new THREE.MeshStandardMaterial({ color: 0x2a3746, roughness: 0.35, metalness: 0.78 });
  const padMat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.62, metalness: 0.05 });
  const glowMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 0.35,
    roughness: 0.3,
    metalness: 0.2,
  });

  // Heavy padded stanchion base
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.75, 1.2, 1.9), padMat);
  base.position.set(0, 0.6, -0.55);
  base.castShadow = castShadow;
  base.receiveShadow = true;
  root.add(base);

  // Main steel mast
  const mast = new THREE.Mesh(new THREE.BoxGeometry(0.38, 4.4, 0.38), steelMat);
  mast.position.set(0, 2.5, -0.65);
  mast.castShadow = castShadow;
  root.add(mast);

  // Safety column pad
  const colPad = new THREE.Mesh(new THREE.BoxGeometry(0.54, 2.4, 0.54), padMat);
  colPad.position.set(0, 2.0, -0.65);
  colPad.castShadow = castShadow;
  root.add(colPad);

  // Horizontal support arm
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.28, 1.65), steelMat);
  arm.position.set(0, 4.55, 0.05);
  arm.castShadow = castShadow;
  root.add(arm);

  // Backboard frame (composite backing + crisp front decal glass)
  const boardBack = new THREE.Mesh(new THREE.BoxGeometry(3.8, 2.5, 0.14), steelMat);
  boardBack.position.set(0, 4.85, 0.72);
  boardBack.castShadow = castShadow;
  root.add(boardBack);

  // Glowing perimeter LED trim around backboard
  const topLed = new THREE.Mesh(new THREE.BoxGeometry(3.92, 0.12, 0.18), glowMat);
  topLed.position.set(0, 6.12, 0.73);
  root.add(topLed);
  const botLed = new THREE.Mesh(new THREE.BoxGeometry(3.92, 0.12, 0.18), glowMat);
  botLed.position.set(0, 3.58, 0.73);
  root.add(botLed);

  // Backboard acrylic decal
  const boardTex = createBackboardTexture(category, maxAnisotropy);
  const boardFace = new THREE.Mesh(
    new THREE.PlaneGeometry(3.7, 2.4),
    new THREE.MeshStandardMaterial({
      map: boardTex,
      roughness: 0.18,
      metalness: 0.08,
    }),
  );
  boardFace.position.set(0, 4.85, 0.8);
  root.add(boardFace);

  // Breakaway rim pivot at backboard connection
  const rimPivot = new THREE.Group();
  rimPivot.position.set(0, 3.92, 0.82);
  root.add(rimPivot);

  // Mounting bracket
  const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.26, 0.18), steelMat);
  bracket.position.set(0, 0, 0.08);
  rimPivot.add(bracket);

  // Orange metallic rim
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xff6b1a,
    roughness: 0.28,
    metalness: 0.82,
  });
  const rimMesh = new THREE.Mesh(new THREE.TorusGeometry(0.88, 0.085, 12, 28), rimMat);
  rimMesh.rotation.x = Math.PI / 2;
  rimMesh.position.set(0, 0, 1.0);
  rimMesh.castShadow = castShadow;
  rimPivot.add(rimMesh);

  // Woven rope net (open tapered wireframe cylinder that ripples on slam!)
  const netGeo = new THREE.CylinderGeometry(0.84, 0.48, 1.15, 14, 5, true);
  netGeo.translate(0, -0.58, 0);
  const netMat = new THREE.MeshBasicMaterial({
    color: 0xf8fafc,
    wireframe: true,
    transparent: true,
    opacity: 0.85,
  });
  const netMesh = new THREE.Mesh(netGeo, netMat);
  netMesh.position.set(0, -0.04, 1.0);
  rimPivot.add(netMesh);

  const posAttr = netGeo.attributes.position as THREE.BufferAttribute;
  const netBasePos = new Float32Array(posAttr.array.length);
  netBasePos.set(posAttr.array as Float32Array);

  return {
    category,
    root,
    baseX: x,
    x,
    rimPivot,
    rimMesh,
    netMesh,
    netBasePos,
    glowMat,
    bend: 0,
    netWave: 0,
  };
}

export function createTrashModel(kindId: string, gold: boolean, castShadow: boolean): TrashVisual {
  const group = new THREE.Group();
  const spinTarget = new THREE.Group();
  group.add(spinTarget);

  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: 0xd97706,
    emissiveIntensity: 0.28,
    metalness: 0.88,
    roughness: 0.18,
  });

  const makeMat = (color: number, roughness = 0.65, metalness = 0.0, extra?: THREE.MeshStandardMaterialParameters) =>
    gold
      ? goldMat
      : new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });

  const add = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x = 0,
    y = 0,
    z = 0,
    rx = 0,
    ry = 0,
    rz = 0,
  ) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.castShadow = castShadow;
    m.receiveShadow = true;
    spinTarget.add(m);
    return m;
  };

  switch (kindId) {
    case 'paper': {
      // Crumpled paper wad with layered folds
      add(new THREE.DodecahedronGeometry(0.42, 0), makeMat(0xf5f2e6, 0.9), 0, 0.44, 0, 0.2, 0.4, 0);
      add(new THREE.IcosahedronGeometry(0.26, 0), makeMat(0xe5e0cf, 0.92), 0.16, 0.56, 0.14, 0.5, 0.1, 0.3);
      add(new THREE.BoxGeometry(0.32, 0.08, 0.28), makeMat(0xfcfbf5, 0.88), -0.18, 0.32, 0.16, 0.3, 0.2, -0.4);
      break;
    }
    case 'bento': {
      // Black divided bento tray with food remnants
      add(new THREE.BoxGeometry(1.0, 0.24, 0.72), makeMat(0x1e242c, 0.55, 0.05), 0, 0.18, 0);
      add(new THREE.BoxGeometry(0.4, 0.1, 0.52), makeMat(0xf3efe4, 0.85), -0.22, 0.3, 0);
      add(new THREE.BoxGeometry(0.4, 0.12, 0.25), makeMat(0xc2410c, 0.72), 0.22, 0.3, -0.12);
      add(new THREE.BoxGeometry(0.34, 0.1, 0.22), makeMat(0x65a30d, 0.75), 0.22, 0.29, 0.15);
      // Slightly open oil-smudged lid
      add(
        new THREE.BoxGeometry(1.02, 0.05, 0.7),
        makeMat(0xd6d3d1, 0.3, 0, { transparent: !gold, opacity: gold ? 1 : 0.48 }),
        0,
        0.48,
        -0.18,
        -0.45,
        0,
        0,
      );
      break;
    }
    case 'newspaper': {
      // Folded newspaper stack with dark text lines and cross twine
      add(new THREE.BoxGeometry(0.84, 0.18, 0.64), makeMat(0xe5e0d1, 0.92), 0, 0.18, 0);
      add(new THREE.BoxGeometry(0.8, 0.09, 0.6), makeMat(0xd4cfc0, 0.94), 0.02, 0.31, -0.02, 0, 0.08, 0);
      add(new THREE.BoxGeometry(0.56, 0.02, 0.12), makeMat(0x475569, 0.88), -0.06, 0.36, -0.14, 0, 0.08, 0);
      add(new THREE.BoxGeometry(0.62, 0.02, 0.06), makeMat(0x64748b, 0.88), 0.0, 0.36, 0.05, 0, 0.08, 0);
      add(new THREE.BoxGeometry(0.88, 0.3, 0.05), makeMat(0x92400e, 0.8), 0, 0.23, 0);
      break;
    }
    case 'papercup': {
      // Tapered white cup with kraft sleeve & straw/lid
      add(new THREE.CylinderGeometry(0.32, 0.22, 0.78, 14), makeMat(0xf8fafc, 0.55), 0, 0.42, 0);
      add(new THREE.CylinderGeometry(0.29, 0.25, 0.32, 14), makeMat(0xb07d48, 0.88), 0, 0.38, 0);
      add(new THREE.CylinderGeometry(0.34, 0.34, 0.09, 14), makeMat(0x334155, 0.45), 0, 0.82, 0);
      add(new THREE.CylinderGeometry(0.035, 0.035, 0.34, 8), makeMat(0xef4444, 0.4), 0.08, 0.96, 0, 0, 0, -0.18);
      break;
    }
    case 'foodbag': {
      // Knotted kitchen waste bag
      add(new THREE.SphereGeometry(0.42, 12, 10), makeMat(0xd9f99d, 0.42, 0.0, { transparent: !gold, opacity: gold ? 1 : 0.92 }), 0, 0.4, 0).scale.set(1.05, 0.9, 1.0);
      add(new THREE.ConeGeometry(0.22, 0.28, 7), makeMat(0xbef264, 0.45), 0, 0.8, 0, 0, 0, Math.PI);
      add(new THREE.BoxGeometry(0.34, 0.07, 0.14), makeMat(0x65a30d, 0.6), 0, 0.72, 0, 0, 0.4, 0);
      break;
    }
    case 'pet': {
      // Clear glossy PET bottle with ribbed waist & label band
      const bottleMat = gold
        ? goldMat
        : new THREE.MeshPhysicalMaterial({
            color: 0xbae6fd,
            roughness: 0.08,
            metalness: 0.0,
            clearcoat: 1.0,
            clearcoatRoughness: 0.05,
            transparent: true,
            opacity: 0.84,
          });
      add(new THREE.CylinderGeometry(0.25, 0.26, 0.74, 14), bottleMat, 0, 0.4, 0);
      add(new THREE.CylinderGeometry(0.11, 0.24, 0.22, 14), bottleMat, 0, 0.88, 0);
      add(new THREE.CylinderGeometry(0.258, 0.258, 0.28, 14), makeMat(0x0284c7, 0.42), 0, 0.42, 0);
      add(new THREE.CylinderGeometry(0.125, 0.125, 0.12, 12), makeMat(0xf8fafc, 0.45), 0, 1.03, 0);
      break;
    }
    case 'can': {
      // Shiny metallic aluminum can with pull tab
      add(new THREE.CylinderGeometry(0.28, 0.28, 0.78, 18), makeMat(0xe2e8f0, 0.22, 0.9), 0, 0.44, 0);
      add(new THREE.CylinderGeometry(0.284, 0.284, 0.28, 18), makeMat(0x2563eb, 0.28, 0.65), 0, 0.44, 0);
      add(new THREE.CylinderGeometry(0.23, 0.28, 0.08, 16), makeMat(0xcbd5e1, 0.2, 0.92), 0, 0.86, 0);
      add(new THREE.BoxGeometry(0.14, 0.03, 0.08), makeMat(0x94a3b8, 0.2, 0.95), 0, 0.91, 0.04);
      break;
    }
    case 'glass': {
      // Emerald LatheGeometry glass bottle
      const pts = [
        new THREE.Vector2(0.0, 0),
        new THREE.Vector2(0.27, 0),
        new THREE.Vector2(0.28, 0.48),
        new THREE.Vector2(0.16, 0.68),
        new THREE.Vector2(0.11, 0.78),
        new THREE.Vector2(0.11, 1.04),
        new THREE.Vector2(0.135, 1.08),
        new THREE.Vector2(0.09, 1.08),
      ];
      const bottleMat = gold
        ? goldMat
        : new THREE.MeshPhysicalMaterial({
            color: 0x34d399,
            roughness: 0.1,
            metalness: 0.05,
            clearcoat: 1.0,
            transparent: true,
            opacity: 0.88,
          });
      add(new THREE.LatheGeometry(pts, 16), bottleMat, 0, 0.06, 0);
      add(new THREE.CylinderGeometry(0.284, 0.284, 0.26, 16), makeMat(0xfef3c7, 0.78), 0, 0.34, 0);
      break;
    }
    case 'milk': {
      // Opened white & sky-blue milk carton
      add(new THREE.BoxGeometry(0.46, 0.78, 0.46), makeMat(0xf8fafc, 0.55), 0, 0.42, 0);
      add(new THREE.BoxGeometry(0.47, 0.24, 0.47), makeMat(0x0ea5e9, 0.52), 0, 0.44, 0);
      // Angled roof flaps (opened for recycling)
      add(new THREE.BoxGeometry(0.46, 0.06, 0.34), makeMat(0xe2e8f0, 0.58), 0, 0.89, 0.12, -0.45, 0, 0);
      add(new THREE.BoxGeometry(0.46, 0.06, 0.34), makeMat(0x38bdf8, 0.55), 0, 0.89, -0.12, 0.45, 0, 0);
      break;
    }
    case 'book': {
      // Stacked paperback/notebook bundle with spine & strap
      add(new THREE.BoxGeometry(0.68, 0.22, 0.86), makeMat(0x2563eb, 0.72), 0, 0.16, 0);
      add(new THREE.BoxGeometry(0.64, 0.16, 0.82), makeMat(0xfef9c3, 0.88), 0.02, 0.21, 0);
      add(new THREE.BoxGeometry(0.66, 0.18, 0.84), makeMat(0xe11d48, 0.74), 0.01, 0.36, -0.02, 0, 0.09, 0);
      add(new THREE.BoxGeometry(0.62, 0.12, 0.8), makeMat(0xf8fafc, 0.9), 0.03, 0.38, -0.02, 0, 0.09, 0);
      add(new THREE.BoxGeometry(0.72, 0.34, 0.05), makeMat(0xf8fafc, 0.82), 0, 0.26, 0);
      break;
    }
    case 'spray': {
      // Tall aerosol / gas canister with safety cap and nozzle
      add(new THREE.CylinderGeometry(0.21, 0.21, 0.86, 16), makeMat(0xf97316, 0.28, 0.72), 0, 0.48, 0);
      add(new THREE.CylinderGeometry(0.214, 0.214, 0.32, 16), makeMat(0x1e293b, 0.35, 0.4), 0, 0.46, 0);
      add(new THREE.CylinderGeometry(0.16, 0.21, 0.1, 16), makeMat(0xe2e8f0, 0.22, 0.88), 0, 0.95, 0);
      add(new THREE.CylinderGeometry(0.06, 0.06, 0.12, 10), makeMat(0xf8fafc, 0.4), 0, 1.04, 0);
      break;
    }
    case 'tray': {
      // Shallow foam/plastic food tray or dish
      add(new THREE.BoxGeometry(0.92, 0.11, 0.68), makeMat(0xf1f5f9, 0.38), 0, 0.14, 0);
      add(new THREE.BoxGeometry(0.76, 0.08, 0.52), makeMat(0xe2e8f0, 0.45), 0, 0.18, 0);
      add(new THREE.BoxGeometry(0.94, 0.04, 0.7), makeMat(0x38bdf8, 0.35), 0, 0.21, 0, 0, 0, 0);
      break;
    }
    case 'bag': {
      // Crinkled translucent shopping / plastic pouch bag
      add(
        new THREE.SphereGeometry(0.38, 12, 10),
        makeMat(0xe0f2fe, 0.32, 0, { transparent: !gold, opacity: gold ? 1 : 0.82 }),
        0,
        0.36,
        0,
      ).scale.set(1.08, 0.88, 0.78);
      add(new THREE.BoxGeometry(0.14, 0.28, 0.09), makeMat(0xf0f9ff, 0.35), -0.18, 0.72, 0, 0, 0, 0.22);
      add(new THREE.BoxGeometry(0.14, 0.28, 0.09), makeMat(0xf0f9ff, 0.35), 0.18, 0.72, 0, 0, 0, -0.22);
      break;
    }
    case 'disc': {
      // Iridescent CD/DVD/record disc or tape roll
      add(new THREE.CylinderGeometry(0.46, 0.46, 0.06, 20), makeMat(0x38bdf8, 0.16, 0.85), 0, 0.22, 0, 0.45, 0, 0);
      add(new THREE.CylinderGeometry(0.14, 0.14, 0.075, 16), makeMat(0x0f172a, 0.6), 0, 0.22, 0, 0.45, 0, 0);
      add(new THREE.CylinderGeometry(0.44, 0.44, 0.03, 20), makeMat(0xe2e8f0, 0.2, 0.9), 0, 0.3, 0.14, 0.2, 0.3, 0.15);
      break;
    }
    case 'clothes': {
      // Folded fabric / clothing stack
      add(new THREE.BoxGeometry(0.86, 0.2, 0.7), makeMat(0x6366f1, 0.92), 0, 0.16, 0);
      add(new THREE.BoxGeometry(0.76, 0.18, 0.62), makeMat(0xf472b6, 0.94), 0.02, 0.34, -0.02, 0, 0.12, 0);
      add(new THREE.BoxGeometry(0.68, 0.1, 0.28), makeMat(0xf8fafc, 0.9), 0, 0.44, 0.1, 0, -0.08, 0);
      break;
    }
    case 'utensil': {
      // Bundle of chopsticks / pencils / brush-like sticks
      add(new THREE.CylinderGeometry(0.06, 0.05, 0.96, 8), makeMat(0xd97706, 0.78), -0.1, 0.44, 0, 0.32, 0, 0.28);
      add(new THREE.CylinderGeometry(0.055, 0.045, 0.94, 8), makeMat(0xfbbf24, 0.72), 0.08, 0.44, 0.06, -0.25, 0.1, -0.22);
      add(new THREE.CylinderGeometry(0.05, 0.05, 0.84, 8), makeMat(0x0ea5e9, 0.45), 0.02, 0.42, -0.08, 0.12, 0.2, 0.05);
      add(new THREE.CylinderGeometry(0.18, 0.18, 0.07, 12), makeMat(0xef4444, 0.75), 0, 0.38, 0, 0.1, 0, 0);
      break;
    }
    case 'shoe': {
      // Stylized sneaker silhouette
      add(new THREE.BoxGeometry(0.42, 0.12, 0.88), makeMat(0xf8fafc, 0.6), 0, 0.12, 0);
      add(new THREE.BoxGeometry(0.38, 0.24, 0.66), makeMat(0xef4444, 0.72), 0, 0.28, -0.06);
      add(new THREE.BoxGeometry(0.36, 0.24, 0.34), makeMat(0xdc2626, 0.72), 0, 0.48, -0.22);
      add(new THREE.BoxGeometry(0.3, 0.06, 0.28), makeMat(0xf8fafc, 0.85), 0, 0.42, 0.08, 0.35, 0, 0);
      break;
    }
    case 'tube': {
      // Fluorescent lamp tube in protective sleeve
      add(new THREE.CylinderGeometry(0.09, 0.09, 1.18, 12), makeMat(0xf8fafc, 0.22, 0.1, { emissive: 0xe0f2fe, emissiveIntensity: 0.25 }), 0, 0.46, 0, 0, 0, 0.55);
      add(new THREE.CylinderGeometry(0.1, 0.1, 0.12, 12), makeMat(0x94a3b8, 0.28, 0.85), -0.3, 0.94, 0, 0, 0, 0.55);
      add(new THREE.CylinderGeometry(0.1, 0.1, 0.12, 12), makeMat(0x94a3b8, 0.28, 0.85), 0.3, -0.02, 0, 0, 0, 0.55);
      break;
    }
    case 'cardboard':
    default: {
      // Flat-folded corrugated cardboard bundle tied with twine
      add(new THREE.BoxGeometry(0.92, 0.14, 0.72), makeMat(0xc08a52, 0.9), 0, 0.15, 0);
      add(new THREE.BoxGeometry(0.9, 0.14, 0.7), makeMat(0xae7842, 0.92), 0, 0.3, 0, 0, 0.06, 0);
      add(new THREE.BoxGeometry(0.2, 0.02, 0.72), makeMat(0xe2d5be, 0.7), 0.18, 0.38, 0, 0, 0.06, 0);
      add(new THREE.BoxGeometry(0.94, 0.32, 0.05), makeMat(0x52525b, 0.65), 0, 0.22, 0);
      add(new THREE.BoxGeometry(0.05, 0.32, 0.74), makeMat(0x52525b, 0.65), 0, 0.22, 0);
      break;
    }
  }

  let halo: THREE.Mesh | null = null;
  if (gold) {
    halo = new THREE.Mesh(
      new THREE.TorusGeometry(0.72, 0.055, 8, 28),
      new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.92 }),
    );
    halo.rotation.x = Math.PI / 2;
    halo.position.y = 0.12;
    group.add(halo);
  }

  return { group, spinTarget, halo };
}

export function createArena(
  scene: THREE.Scene,
  maxAnisotropy: number,
  isSoftwareGl: boolean,
  wide = false,
): ArenaBundle {
  const group = new THREE.Group();
  group.name = 'arenaGroup';
  scene.add(group);

  const courtW = wide ? 42 : 28;
  const halfW = courtW / 2;
  const wallX = halfW + 8.8;
  const { map: courtMap, roughnessMap: courtRough } = createCourtTextures(maxAnisotropy, wide);
  const wallTex = createWallTexture(maxAnisotropy);
  const ribbonTex = createRibbonTexture(maxAnisotropy);

  // Extended surrounding floor so nothing floats in void
  const outerFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(wide ? 120 : 90, 90),
    new THREE.MeshStandardMaterial({ color: 0x0f1d2b, roughness: 0.88, metalness: 0.0 }),
  );
  outerFloor.rotation.x = -Math.PI / 2;
  outerFloor.position.y = -0.06;
  outerFloor.receiveShadow = !isSoftwareGl;
  group.add(outerFloor);

  // Main polished maple basketball court
  const court = new THREE.Mesh(
    new THREE.BoxGeometry(courtW, 0.14, 38),
    new THREE.MeshStandardMaterial({
      map: courtMap,
      roughnessMap: courtRough,
      roughness: 0.68,
      metalness: 0.04,
    }),
  );
  court.position.set(0, -0.07, 0);
  court.receiveShadow = !isSoftwareGl;
  group.add(court);

  // Back wall behind hoops
  const backWallMat = new THREE.MeshStandardMaterial({
    map: wallTex.clone(),
    roughness: 0.78,
    metalness: 0.05,
  });
  (backWallMat.map as THREE.CanvasTexture).repeat.set(wide ? 4.5 : 3, 1);
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(courtW + 18, 12, 0.6), backWallMat);
  backWall.position.set(0, 6, -19.2);
  backWall.receiveShadow = !isSoftwareGl;
  group.add(backWall);

  // Side recessed arena walls behind bleachers
  const sideWallMat = new THREE.MeshStandardMaterial({
    map: wallTex.clone(),
    roughness: 0.82,
    metalness: 0.05,
  });
  (sideWallMat.map as THREE.CanvasTexture).repeat.set(4, 1);
  for (const side of [-1, 1]) {
    const sw = new THREE.Mesh(new THREE.BoxGeometry(0.6, 12, 46), sideWallMat);
    sw.position.set(side * wallX, 6, 0);
    group.add(sw);
  }

  // Steel roof trusses & warm overhead light strips
  const trussMat = new THREE.MeshStandardMaterial({ color: 0x1e2c3a, roughness: 0.45, metalness: 0.75 });
  const spotLights: THREE.MeshStandardMaterial[] = [];
  const lightXs = wide ? [-15, -5, 5, 15] : [-8, 0, 8];
  for (let z = -14; z <= 14; z += 7) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(wallX * 2 + 1, 0.45, 0.45), trussMat);
    beam.position.set(0, 12.2, z);
    group.add(beam);

    for (const x of lightXs) {
      const fixtureMat = new THREE.MeshStandardMaterial({
        color: 0xfff8e7,
        emissive: 0xfff1c9,
        emissiveIntensity: 1.15,
        roughness: 0.2,
      });
      spotLights.push(fixtureMat);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.16, 0.65), fixtureMat);
      lamp.position.set(x, 11.9, z);
      group.add(lamp);
    }
  }

  // Glowing LED ribbon boards along baselines and sidelines
  const ribbonMat = new THREE.MeshBasicMaterial({ map: ribbonTex });
  for (const side of [-1, 1]) {
    const rb = new THREE.Mesh(new THREE.PlaneGeometry(38, 0.75), ribbonMat);
    rb.position.set(side * (halfW + 0.08), 0.45, 0);
    rb.rotation.y = side === -1 ? Math.PI / 2 : -Math.PI / 2;
    group.add(rb);
  }

  // Back baseline ribbon board
  const backRibbon = new THREE.Mesh(new THREE.PlaneGeometry(courtW, 0.8), ribbonMat);
  backRibbon.position.set(0, 0.48, -18.88);
  group.add(backRibbon);

  // Two-tier arena bleachers on both sides
  const stepMat1 = new THREE.MeshStandardMaterial({ color: 0x243648, roughness: 0.72, metalness: 0.1 });
  const stepMat2 = new THREE.MeshStandardMaterial({ color: 0x1a2836, roughness: 0.76, metalness: 0.1 });
  for (const side of [-1, 1]) {
    const b1 = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.3, 36), stepMat1);
    b1.position.set(side * (halfW + 2.0), 0.65, 0);
    b1.receiveShadow = !isSoftwareGl;
    group.add(b1);

    const b2 = new THREE.Mesh(new THREE.BoxGeometry(3.6, 2.7, 36), stepMat2);
    b2.position.set(side * (halfW + 5.5), 1.35, 0);
    b2.receiveShadow = !isSoftwareGl;
    group.add(b2);

    // Subtle safety railing
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.8, 36), trussMat);
    rail.position.set(side * (halfW + 0.22), 1.25, 0);
    group.add(rail);
  }

  // Instanced glossy sofubi penguin spectators (matching hero cat finish & low draw calls!)
  const penguinPalette = [0x1c2b45, 0x2a3b55, 0x334763, 0x24344d, 0x3d4f69];
  const sortingAccColors = [0xe94b4b, 0x2cb673, 0x3186ff, 0xf4c430];

  interface PenguinMeta {
    x: number;
    y: number; // bleacher top surface y
    z: number;
    phase: number;
    rotY: number;
    scale: number;
    accType: 'none' | 'cap' | 'flag';
    accIndex: number;
    accColor: number;
  }

  const penguins: PenguinMeta[] = [];
  const crowdBase: ArenaBundle['crowdBase'] = [];
  const capIndices: number[] = [];
  const flagIndices: number[] = [];
  let pIdx = 0;

  for (const side of [-1, 1]) {
    const faceYaw = side === -1 ? Math.PI / 2 : -Math.PI / 2;
    for (let tier = 0; tier < 2; tier++) {
      const tx = side * (halfW + (tier === 0 ? 1.9 : 5.3));
      const yTop = tier === 0 ? 1.3 : 2.7;
      for (let z = -15.5; z <= 15.5; z += 1.65) {
        const px = tx + (((pIdx * 17) % 11) - 5) * 0.04;
        const pz = z + (((pIdx * 13) % 9) - 4) * 0.04;
        const scaleJitter = 0.92 + ((pIdx * 37) % 21) * 0.01;
        const yawJitter = (((pIdx * 29) % 19) - 9) * 0.03;
        const phase = pIdx * 0.67;
        const mod = pIdx % 3;
        const accType: PenguinMeta['accType'] = mod === 0 ? 'cap' : mod === 2 ? 'flag' : 'none';
        const accColor = sortingAccColors[pIdx % sortingAccColors.length];
        let accIndex = -1;
        if (accType === 'cap') {
          accIndex = capIndices.length;
          capIndices.push(pIdx);
        } else if (accType === 'flag') {
          accIndex = flagIndices.length;
          flagIndices.push(pIdx);
        }

        penguins.push({
          x: px,
          y: yTop,
          z: pz,
          phase,
          rotY: faceYaw + yawJitter,
          scale: scaleJitter,
          accType,
          accIndex,
          accColor,
        });
        crowdBase.push({
          x: px,
          y: yTop + 0.59 * scaleJitter,
          z: pz,
          phase,
          rotY: faceYaw + yawJitter,
          scale: scaleJitter,
        });
        pIdx++;
      }
    }
  }

  const pCount = penguins.length;
  // Shared sofubi vinyl glossy finish matching the hero cat
  const bodyGeo = new THREE.CapsuleGeometry(0.36, 0.46, 8, 16);
  const bodyMat = new THREE.MeshStandardMaterial({ roughness: 0.28, metalness: 0.08 });
  const crowdMesh = new THREE.InstancedMesh(bodyGeo, bodyMat, pCount);
  crowdMesh.frustumCulled = false;

  // Curved cream belly & cute face decal (wraps smoothly around front of capsule!)
  const faceGeo = new THREE.PlaneGeometry(0.64, 0.78, 6, 3);
  const fPos = faceGeo.attributes.position;
  for (let i = 0; i < fPos.count; i++) {
    const fx = fPos.getX(i);
    const fy = fPos.getY(i);
    const theta = fx / 0.368;
    const curveZ = Math.cos(theta) * 0.368;
    const curveX = Math.sin(theta) * 0.368;
    // Slight vertical tuck near top/bottom so it hugs the capsule shoulders
    const yNorm = Math.abs(fy) / 0.39;
    const tuck = Math.max(0.84, 1 - Math.max(0, yNorm - 0.55) * 0.35);
    fPos.setXYZ(i, curveX * tuck, fy, curveZ * tuck);
  }
  faceGeo.computeVertexNormals();
  const penguinFaceTex = createPenguinFaceTexture(maxAnisotropy);
  const faceMat = new THREE.MeshStandardMaterial({
    map: penguinFaceTex,
    transparent: true,
    alphaTest: 0.12,
    roughness: 0.34,
    metalness: 0.02,
  });
  const faceMesh = new THREE.InstancedMesh(faceGeo, faceMat, pCount);
  faceMesh.frustumCulled = false;
  faceMesh.userData.isDecal = true;

  // Cute orange cone beaks
  const beakGeo = new THREE.ConeGeometry(0.1, 0.25, 10);
  beakGeo.rotateX(Math.PI / 2);
  const beakMat = new THREE.MeshStandardMaterial({
    color: 0xff9b28,
    roughness: 0.3,
    metalness: 0.04,
  });
  const beakMesh = new THREE.InstancedMesh(beakGeo, beakMat, pCount);
  beakMesh.frustumCulled = false;
  beakMesh.userData.isDecal = true;

  // Animated flippers (2 per penguin)
  const flipperGeo = new THREE.CapsuleGeometry(0.09, 0.28, 5, 10);
  const flipperMat = new THREE.MeshStandardMaterial({ roughness: 0.28, metalness: 0.08 });
  const flipperMesh = new THREE.InstancedMesh(flipperGeo, flipperMat, pCount * 2);
  flipperMesh.frustumCulled = false;
  flipperMesh.userData.isDecal = true;

  // Sorting 4-color mini caps
  const capCount = Math.max(1, capIndices.length);
  const capGeo = new THREE.SphereGeometry(0.28, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  const brimGeo = new THREE.BoxGeometry(0.32, 0.055, 0.24);
  const accMat = new THREE.MeshStandardMaterial({ roughness: 0.32, metalness: 0.06 });
  const capMesh = new THREE.InstancedMesh(capGeo, accMat, capCount);
  const brimMesh = new THREE.InstancedMesh(brimGeo, accMat, capCount);
  capMesh.frustumCulled = false;
  brimMesh.frustumCulled = false;
  capMesh.userData.isDecal = true;
  brimMesh.userData.isDecal = true;

  // Sorting 4-color headbands & mini cheer flags
  const flagCount = Math.max(1, flagIndices.length);
  const bandGeo = new THREE.TorusGeometry(0.35, 0.045, 7, 16);
  bandGeo.rotateX(Math.PI / 2);
  const poleGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.48, 6);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.55 });
  const flagGeo = new THREE.BoxGeometry(0.26, 0.17, 0.035);
  const bandMesh = new THREE.InstancedMesh(bandGeo, accMat, flagCount);
  const poleMesh = new THREE.InstancedMesh(poleGeo, poleMat, flagCount);
  const flagMesh = new THREE.InstancedMesh(flagGeo, accMat, flagCount);
  bandMesh.frustumCulled = false;
  poleMesh.frustumCulled = false;
  flagMesh.frustumCulled = false;
  bandMesh.userData.isDecal = true;
  poleMesh.userData.isDecal = true;
  flagMesh.userData.isDecal = true;

  // Assign per-instance colors once
  const tmpColor = new THREE.Color();
  for (let i = 0; i < pCount; i++) {
    const p = penguins[i];
    tmpColor.setHex(penguinPalette[i % penguinPalette.length]);
    crowdMesh.setColorAt(i, tmpColor);
    flipperMesh.setColorAt(i * 2, tmpColor);
    flipperMesh.setColorAt(i * 2 + 1, tmpColor);

    if (p.accType === 'cap') {
      tmpColor.setHex(p.accColor);
      capMesh.setColorAt(p.accIndex, tmpColor);
      brimMesh.setColorAt(p.accIndex, tmpColor);
    } else if (p.accType === 'flag') {
      tmpColor.setHex(p.accColor);
      bandMesh.setColorAt(p.accIndex, tmpColor);
      flagMesh.setColorAt(p.accIndex, tmpColor);
    }
  }
  if (crowdMesh.instanceColor) crowdMesh.instanceColor.needsUpdate = true;
  if (flipperMesh.instanceColor) flipperMesh.instanceColor.needsUpdate = true;
  if (capMesh.instanceColor) capMesh.instanceColor.needsUpdate = true;
  if (brimMesh.instanceColor) brimMesh.instanceColor.needsUpdate = true;
  if (bandMesh.instanceColor) bandMesh.instanceColor.needsUpdate = true;
  if (flagMesh.instanceColor) flagMesh.instanceColor.needsUpdate = true;

  group.add(crowdMesh, faceMesh, beakMesh, flipperMesh, capMesh, brimMesh, bandMesh, poleMesh, flagMesh);

  // Reusable math scratch objects (zero GC inside frame loop)
  const _rootMat = new THREE.Matrix4();
  const _localMat = new THREE.Matrix4();
  const _outMat = new THREE.Matrix4();
  const _pos = new THREE.Vector3();
  const _quat = new THREE.Quaternion();
  const _scl = new THREE.Vector3();
  const _eul = new THREE.Euler();

  const updateCrowd = (elapsed: number, waveElapsed: number, fever: boolean) => {
    const amp = fever ? 0.2 : 0.14;
    const bounceSpd = fever ? 6.2 : 3.4;

    for (let i = 0; i < pCount; i++) {
      const p = penguins[i];
      const sq = Math.sin(elapsed * bounceSpd + p.phase) * amp;
      const sy = Math.max(0.72, 1 + sq);
      const sxz = 1 / Math.sqrt(sy);

      // Z-axis staggered dunk cheer wave ("応援ウェーブ")
      const delay = (15.5 - p.z) * 0.032;
      const localW = waveElapsed - delay;
      let jumpY = 0;
      let flipperRaise = 0;
      if (localW > 0 && localW < 0.78) {
        const u = localW / 0.78;
        const wave = Math.sin(u * Math.PI);
        jumpY = wave * (fever ? 1.05 : 0.85);
        flipperRaise = wave * 1.95;
      } else if (fever) {
        jumpY = Math.abs(Math.sin(elapsed * 7.5 + p.phase)) * 0.35;
        flipperRaise = 0.7 + Math.sin(elapsed * 9 + p.phase) * 0.55;
      }

      const swayZ = Math.sin(elapsed * (fever ? 4.4 : 2.2) + p.phase) * (amp * 0.55);

      // Grounded penguin root matrix (pivot at bleacher surface)
      _pos.set(p.x, p.y + jumpY, p.z);
      _eul.set(0, p.rotY, swayZ);
      _quat.setFromEuler(_eul);
      _scl.set(p.scale * sxz, p.scale * sy, p.scale * sxz);
      _rootMat.compose(_pos, _quat, _scl);

      // Body
      _pos.set(0, 0.59, 0);
      _quat.identity();
      _scl.set(1, 1, 1);
      _localMat.compose(_pos, _quat, _scl);
      _outMat.multiplyMatrices(_rootMat, _localMat);
      crowdMesh.setMatrixAt(i, _outMat);

      // Curved face/belly decal
      _pos.set(0, 0.56, 0.008);
      _quat.identity();
      _scl.set(1, 1, 1);
      _localMat.compose(_pos, _quat, _scl);
      _outMat.multiplyMatrices(_rootMat, _localMat);
      faceMesh.setMatrixAt(i, _outMat);

      // Orange beak
      _pos.set(0, 0.72, 0.43);
      _quat.identity();
      _scl.set(1, 1, 1);
      _localMat.compose(_pos, _quat, _scl);
      _outMat.multiplyMatrices(_rootMat, _localMat);
      beakMesh.setMatrixAt(i, _outMat);

      // Flippers (hug sides at rest, swing wide outward & up on dunk cheer!)
      _pos.set(-0.39, 0.54 + flipperRaise * 0.08, 0.04);
      _eul.set(0, 0, -0.28 - flipperRaise * 0.65);
      _quat.setFromEuler(_eul);
      _localMat.compose(_pos, _quat, _scl);
      _outMat.multiplyMatrices(_rootMat, _localMat);
      flipperMesh.setMatrixAt(i * 2, _outMat);

      _pos.set(0.39, 0.54 + flipperRaise * 0.08, 0.04);
      _eul.set(0, 0, 0.28 + flipperRaise * 0.65);
      _quat.setFromEuler(_eul);
      _localMat.compose(_pos, _quat, _scl);
      _outMat.multiplyMatrices(_rootMat, _localMat);
      flipperMesh.setMatrixAt(i * 2 + 1, _outMat);

      // Accessories
      if (p.accType === 'cap') {
        _pos.set(0, 0.96, 0);
        _quat.identity();
        _localMat.compose(_pos, _quat, _scl);
        _outMat.multiplyMatrices(_rootMat, _localMat);
        capMesh.setMatrixAt(p.accIndex, _outMat);

        _pos.set(0, 0.97, 0.25);
        _quat.identity();
        _localMat.compose(_pos, _quat, _scl);
        _outMat.multiplyMatrices(_rootMat, _localMat);
        brimMesh.setMatrixAt(p.accIndex, _outMat);
      } else if (p.accType === 'flag') {
        _pos.set(0, 0.86, 0);
        _quat.identity();
        _localMat.compose(_pos, _quat, _scl);
        _outMat.multiplyMatrices(_rootMat, _localMat);
        bandMesh.setMatrixAt(p.accIndex, _outMat);

        const waveTilt = -0.15 + flipperRaise * 0.28 + Math.sin(elapsed * (fever ? 11 : 4.2) + p.phase) * 0.14;
        _pos.set(0.45, 0.78 + flipperRaise * 0.12, 0.12);
        _eul.set(0, 0, waveTilt);
        _quat.setFromEuler(_eul);
        _localMat.compose(_pos, _quat, _scl);
        _outMat.multiplyMatrices(_rootMat, _localMat);
        poleMesh.setMatrixAt(p.accIndex, _outMat);

        _pos.set(0.45 + Math.cos(waveTilt) * 0.12 - Math.sin(waveTilt) * 0.14, 0.92 + flipperRaise * 0.12, 0.12);
        _eul.set(0, Math.sin(elapsed * 8 + p.phase) * 0.16, waveTilt);
        _quat.setFromEuler(_eul);
        _localMat.compose(_pos, _quat, _scl);
        _outMat.multiplyMatrices(_rootMat, _localMat);
        flagMesh.setMatrixAt(p.accIndex, _outMat);
      }
    }

    crowdMesh.instanceMatrix.needsUpdate = true;
    faceMesh.instanceMatrix.needsUpdate = true;
    beakMesh.instanceMatrix.needsUpdate = true;
    flipperMesh.instanceMatrix.needsUpdate = true;
    capMesh.instanceMatrix.needsUpdate = true;
    brimMesh.instanceMatrix.needsUpdate = true;
    bandMesh.instanceMatrix.needsUpdate = true;
    poleMesh.instanceMatrix.needsUpdate = true;
    flagMesh.instanceMatrix.needsUpdate = true;
  };

  // Seed initial matrices so frame 0 renders penguins properly grounded
  updateCrowd(0, -999, false);
  crowdMesh.computeBoundingSphere();

  const disposeCrowd = () => {
    penguinFaceTex.dispose();
  };

  // Jumbotron live scoreboard on the back wall
  const scoreboard = new ScoreboardCanvas(maxAnisotropy);
  const bw = wide ? 16.0 : 13.2;
  const boardGlowMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.25,
  });
  const boardHalo = new THREE.Mesh(
    new THREE.BoxGeometry(bw + 0.65, 4.75, 0.36),
    boardGlowMat,
  );
  boardHalo.position.set(0, 8.2, -18.84);
  boardHalo.userData.isDecal = true;
  group.add(boardHalo);

  const boardFrame = new THREE.Mesh(
    new THREE.BoxGeometry(bw, 4.15, 0.5),
    new THREE.MeshStandardMaterial({ color: 0x101923, roughness: 0.35, metalness: 0.72 }),
  );
  boardFrame.position.set(0, 8.2, -18.75);
  group.add(boardFrame);

  const boardScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(wide ? 15.2 : 12.6, 3.65),
    new THREE.MeshBasicMaterial({ map: scoreboard.texture }),
  );
  boardScreen.position.set(0, 8.2, -18.48);
  group.add(boardScreen);

  // Sweeping stadium celebration light cones (visible only on dunk flash & Fever!)
  const partyBeams: ArenaBundle['partyBeams'] = [];
  const beamGeo = new THREE.ConeGeometry(4.2, 17, 16, 1, true);
  beamGeo.translate(0, -8.5, 0);
  const beamPositions = wide ? [-13.5, -4.5, 4.5, 13.5] : [-8.5, -2.8, 2.8, 8.5];
  beamPositions.forEach((bx, idx) => {
    const beamMat = new THREE.MeshBasicMaterial({
      color: idx % 2 === 0 ? 0xfde047 : 0x38bdf8,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(bx, 11.8, -11.5);
    const baseRotZ = (idx < 2 ? 1 : -1) * 0.24;
    beam.rotation.set(0.28, 0, baseRotZ);
    beam.userData.isDecal = true;
    beam.visible = false;
    group.add(beam);
    partyBeams.push({ mesh: beam, mat: beamMat, baseRotZ, phase: idx * 1.4 });
  });

  // Accent point lights over the hoops (non-shadow for speed)
  const courtKeyMat: THREE.PointLight[] = [];
  if (wide) {
    const specs: Array<[number, number]> = [
      [0xff5a5a, -11.4],
      [0x34d399, -3.8],
      [0x60a5fa, 3.8],
      [0xfbbf24, 11.4],
    ];
    for (const [hex, lx] of specs) {
      const pl = new THREE.PointLight(hex, 7.5, 18, 1.8);
      pl.position.set(lx, 5.2, -13.2);
      group.add(pl);
      courtKeyMat.push(pl);
    }
  } else {
    const burnLight = new THREE.PointLight(0xff5a5a, 8, 18, 1.8);
    burnLight.position.set(-5.2, 5.2, -13.2);
    group.add(burnLight);
    const resLight = new THREE.PointLight(0x34d399, 8, 18, 1.8);
    resLight.position.set(5.2, 5.2, -13.2);
    group.add(resLight);
    courtKeyMat.push(burnLight, resLight);
  }

  return {
    group,
    scoreboard,
    boardGlowMat,
    partyBeams,
    crowdMesh,
    crowdBase,
    updateCrowd,
    disposeCrowd,
    ribbonTex,
    spotLights,
    courtKeyMat,
  };
}

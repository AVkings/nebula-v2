import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { AmbientConfig } from '../types/nimbus';
import {
  TIME_AROMA_PROFILES,
  resolveTimeAroma,
  type TimeAromaId,
} from '../utils/timeAroma';

interface CloudSkyBackgroundProps {
  ambient: AmbientConfig;
  activeAroma?: TimeAromaId;
  isPlaying?: boolean;
  customBgUrl: string | null;
  customBgType: 'image' | 'video' | null;
}

const isSoftwareWebGL = (() => {
  if (typeof document === 'undefined') return false;
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
})();

// Pre-allocated scratch helpers (zero GC inside animation loop)
const _dummyObj = new THREE.Object3D();
const _targetColor = new THREE.Color();
const _targetPos = new THREE.Vector3();

function createCelestialGlowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const c = size / 2;
    const grad = ctx.createRadialGradient(c, c, 2, c, c, c);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.96)');
    grad.addColorStop(0.24, 'rgba(255, 248, 232, 0.72)');
    grad.addColorStop(0.55, 'rgba(255, 224, 188, 0.24)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createProceduralCloudTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const lobes = [
      { x: 0.5, y: 0.52, r: 0.44, a: 0.84 },
      { x: 0.34, y: 0.54, r: 0.32, a: 0.68 },
      { x: 0.66, y: 0.52, r: 0.34, a: 0.7 },
      { x: 0.5, y: 0.35, r: 0.3, a: 0.66 },
      { x: 0.42, y: 0.62, r: 0.28, a: 0.58 },
      { x: 0.58, y: 0.6, r: 0.28, a: 0.58 },
    ];
    for (const lobe of lobes) {
      const cx = lobe.x * size;
      const cy = lobe.y * size;
      const rad = lobe.r * size;
      const grad = ctx.createRadialGradient(cx, cy, rad * 0.06, cx, cy, rad);
      grad.addColorStop(0, `rgba(255, 255, 255, ${lobe.a})`);
      grad.addColorStop(0.45, `rgba(248, 253, 255, ${lobe.a * 0.72})`);
      grad.addColorStop(0.8, `rgba(225, 245, 255, ${lobe.a * 0.2})`);
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

interface CloudPuff {
  sprite: THREE.Sprite;
  baseY: number;
  baseScale: number;
  speed: number;
  phase: number;
  wrapX: number;
}

interface CloudCluster3D {
  group: THREE.Group;
  baseY: number;
  speed: number;
  phase: number;
  wrapX: number;
}

interface FloatingNote3D {
  group: THREE.Group;
  baseX: number;
  baseY: number;
  baseZ: number;
  phase: number;
  speed: number;
  orbitRadius: number;
}

interface SkyPearl {
  x: number;
  y: number;
  z: number;
  speedY: number;
  scale: number;
  phase: number;
}

export const CloudSkyBackground: React.FC<CloudSkyBackgroundProps> = ({
  ambient,
  activeAroma: propAroma,
  isPlaying = false,
  customBgUrl,
  customBgType,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const ambientRef = useRef(ambient);
  ambientRef.current = ambient;
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;

  const activeAroma: TimeAromaId = useMemo(
    () => propAroma ?? resolveTimeAroma(ambient.timeAroma ?? 'auto'),
    [propAroma, ambient.timeAroma],
  );
  const activeAromaRef = useRef<TimeAromaId>(activeAroma);
  activeAromaRef.current = activeAroma;
  const aromaProfile = TIME_AROMA_PROFILES[activeAroma];

  const skyPalette = aromaProfile.skyGradient;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: !isSoftwareWebGL,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(
      isSoftwareWebGL ? 1 : Math.min(window.devicePixelRatio || 1, 1.75),
    );
    renderer.setSize(container.clientWidth, container.clientHeight);
    container.appendChild(renderer.domElement);

    const initialProfile = TIME_AROMA_PROFILES[activeAromaRef.current];
    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(initialProfile.fogColor, 0.014);

    // Procedural Studio PBR Environment Reflection
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(
      52,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      140,
    );
    camera.position.set(0, 0.4, 15.5);

    // Warm/Cool Time-Adaptive Lighting Rig
    const hemiLight = new THREE.HemisphereLight(
      initialProfile.hemiSky,
      initialProfile.hemiGround,
      initialProfile.hemiIntensity,
    );
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(
      initialProfile.keyColor,
      initialProfile.keyIntensity,
    );
    keyLight.position.set(...initialProfile.keyPosition);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(
      initialProfile.rimColor,
      initialProfile.rimIntensity,
    );
    rimLight.position.set(-12, -4, -10);
    scene.add(rimLight);

    // Subtle Sun / Moon Celestial Horizon Glow
    const celestialTex = createCelestialGlowTexture();
    const celestialMat = new THREE.SpriteMaterial({
      map: celestialTex,
      color: initialProfile.keyColor,
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const celestialSprite = new THREE.Sprite(celestialMat);
    celestialSprite.scale.set(22, 22, 1);
    celestialSprite.position.set(
      initialProfile.keyPosition[0] * 1.4,
      initialProfile.keyPosition[1] * 0.72,
      -26,
    );
    scene.add(celestialSprite);

    const disposables: Array<{ dispose: () => void }> = [
      envTex,
      celestialTex,
      celestialMat,
    ];

    // 1. COMPOSITE 3D VOLUMETRIC SCULPTED CLOUD ISLANDS (8 groups, 6 puffs each)
    const cloud3DGeo = new THREE.IcosahedronGeometry(1, 2);
    const cloud3DMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      emissive: '#e4f5ff',
      emissiveIntensity: 0.16,
      roughness: 0.92,
      metalness: 0.02,
      transparent: true,
      opacity: 0.88,
    });
    const cloudAccentMat = new THREE.MeshStandardMaterial({
      color: '#e6f6ff',
      emissive: '#bfefff',
      emissiveIntensity: 0.14,
      roughness: 0.88,
      metalness: 0.04,
      transparent: true,
      opacity: 0.82,
    });
    disposables.push(cloud3DGeo, cloud3DMat, cloudAccentMat);

    const cloudClusters: CloudCluster3D[] = [];
    const clusterCoords = [
      { x: -13, y: 4.8, z: -7, scale: 1.15, speed: 0.55 },
      { x: 11, y: 5.1, z: -11, scale: 1.3, speed: 0.42 },
      { x: -7, y: -4.2, z: -5, scale: 1.05, speed: 0.65 },
      { x: 14, y: -3.2, z: -9, scale: 1.25, speed: 0.48 },
      { x: -20, y: 1.2, z: -13, scale: 1.45, speed: 0.36 },
      { x: 3, y: 6.4, z: -15, scale: 1.5, speed: 0.32 },
      { x: -17, y: -5.4, z: -12, scale: 1.35, speed: 0.39 },
      { x: 8, y: -0.4, z: -14, scale: 1.2, speed: 0.44 },
    ];

    const lobeOffsets = [
      { x: 0, y: 0.2, z: 0, sx: 1.5, sy: 0.95, sz: 1.1, alt: false },
      { x: -1.15, y: -0.1, z: 0.15, sx: 1.05, sy: 0.78, sz: 0.92, alt: true },
      { x: 1.2, y: -0.05, z: -0.1, sx: 1.1, sy: 0.8, sz: 0.95, alt: false },
      { x: -0.45, y: 0.68, z: 0.08, sx: 0.95, sy: 0.82, sz: 0.88, alt: false },
      { x: 0.58, y: 0.6, z: -0.12, sx: 0.88, sy: 0.75, sz: 0.82, alt: true },
      { x: 0.1, y: -0.35, z: 0.3, sx: 1.65, sy: 0.55, sz: 0.85, alt: true },
    ];

    clusterCoords.forEach((cfg, i) => {
      const group = new THREE.Group();
      lobeOffsets.forEach((lobe) => {
        const mesh = new THREE.Mesh(
          cloud3DGeo,
          lobe.alt ? cloudAccentMat : cloud3DMat,
        );
        mesh.position.set(lobe.x, lobe.y, lobe.z);
        mesh.scale.set(lobe.sx, lobe.sy, lobe.sz);
        group.add(mesh);
      });
      group.position.set(cfg.x, cfg.y, cfg.z);
      group.scale.setScalar(cfg.scale);
      scene.add(group);
      cloudClusters.push({
        group,
        baseY: cfg.y,
        speed: cfg.speed,
        phase: i * 1.1,
        wrapX: 26,
      });
    });

    // 2. VOLUMETRIC MIST CLOUD SPRITE LAYERS
    const cloudTexture = createProceduralCloudTexture();
    disposables.push(cloudTexture);
    const puffs: CloudPuff[] = [];

    const bankConfigs = [
      { x: -10, y: 4.5, z: -9, speed: 0.65, count: 7, scale: 6.4, opacity: 0.56 },
      { x: 5, y: 5.2, z: -13, speed: 0.45, count: 7, scale: 7.4, opacity: 0.48 },
      { x: -3, y: -3.2, z: -7, speed: 0.72, count: 7, scale: 6.1, opacity: 0.58 },
      { x: 12, y: 0.6, z: -11, speed: 0.55, count: 7, scale: 6.9, opacity: 0.5 },
    ];

    bankConfigs.forEach((bank) => {
      for (let i = 0; i < bank.count; i++) {
        const mat = new THREE.SpriteMaterial({
          map: cloudTexture,
          color: i % 2 === 0 ? '#ffffff' : '#f2faff',
          transparent: true,
          opacity: bank.opacity * (0.75 + Math.random() * 0.25),
          depthWrite: false,
        });
        disposables.push(mat);

        const sprite = new THREE.Sprite(mat);
        const offsetX = (Math.random() - 0.5) * 10;
        const offsetY = (Math.random() - 0.5) * 2.4;
        const offsetZ = (Math.random() - 0.5) * 2;
        sprite.position.set(bank.x + offsetX, bank.y + offsetY, bank.z + offsetZ);
        const puffScale = bank.scale * (0.75 + Math.random() * 0.5);
        sprite.scale.set(puffScale * 1.45, puffScale * 0.88, 1);
        scene.add(sprite);

        puffs.push({
          sprite,
          baseY: bank.y + offsetY,
          baseScale: puffScale,
          speed: bank.speed * (0.9 + Math.random() * 0.2),
          phase: Math.random() * Math.PI * 2,
          wrapX: 25,
        });
      }
    });

    // 3. FLOATING 3D SKY RINGS & PLAY-REACTIVE HORIZON HALO (4 composite rings)
    const skyRingMat = new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      emissive: '#75cbf6',
      emissiveIntensity: 0.28,
      roughness: 0.16,
      metalness: 0.12,
      clearcoat: 1,
      clearcoatRoughness: 0.12,
      transparent: true,
      opacity: 0.72,
    });
    const ringAccentMat = new THREE.MeshPhysicalMaterial({
      color: '#bceeff',
      emissive: '#3ea2e3',
      emissiveIntensity: 0.22,
      roughness: 0.2,
      metalness: 0.25,
      clearcoat: 0.9,
      transparent: true,
      opacity: 0.6,
    });
    disposables.push(skyRingMat, ringAccentMat);

    const ringSpecs = [
      { radius: 5.2, tube: 0.08, x: 0, y: 0.6, z: -8.5, rx: 0.55, ry: 0.3, mat: skyRingMat },
      { radius: 6.4, tube: 0.055, x: 0, y: 0.6, z: -9.5, rx: -0.45, ry: -0.4, mat: ringAccentMat },
      { radius: 2.3, tube: 0.06, x: -7.8, y: 2.9, z: -4.2, rx: 0.7, ry: 0.5, mat: skyRingMat },
      { radius: 2.6, tube: 0.06, x: 8.2, y: -1.9, z: -4.8, rx: -0.6, ry: 0.4, mat: ringAccentMat },
    ];

    const skyRings: Array<{ mesh: THREE.Mesh; baseY: number; rx: number; ry: number; phase: number }> = [];
    ringSpecs.forEach((spec, idx) => {
      const geo = new THREE.TorusGeometry(spec.radius, spec.tube, 18, 72);
      disposables.push(geo);
      const mesh = new THREE.Mesh(geo, spec.mat);
      mesh.position.set(spec.x, spec.y, spec.z);
      mesh.rotation.set(spec.rx, spec.ry, 0);
      scene.add(mesh);
      skyRings.push({
        mesh,
        baseY: spec.y,
        rx: spec.rx,
        ry: spec.ry,
        phase: idx * 1.4,
      });
    });

    // 4. COMPOSITE 3D MUSICAL NOTES & CRYSTAL CHIMES (10 groups)
    const noteHeadGeo = new THREE.SphereGeometry(0.24, 16, 12);
    const noteStemGeo = new THREE.CylinderGeometry(0.038, 0.038, 0.78, 10);
    const noteFlagGeo = new THREE.BoxGeometry(0.28, 0.14, 0.06);
    const chimeGemGeo = new THREE.OctahedronGeometry(0.26, 0);

    const noteMat = new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      emissive: '#5bb4e6',
      emissiveIntensity: 0.25,
      roughness: 0.18,
      metalness: 0.35,
      clearcoat: 1,
    });
    const gemMat = new THREE.MeshPhysicalMaterial({
      color: '#d4f3ff',
      emissive: '#2c92d5',
      emissiveIntensity: 0.3,
      roughness: 0.12,
      metalness: 0.15,
      clearcoat: 1,
      transparent: true,
      opacity: 0.88,
    });
    disposables.push(noteHeadGeo, noteStemGeo, noteFlagGeo, chimeGemGeo, noteMat, gemMat);

    const floatingNotes: FloatingNote3D[] = [];
    for (let i = 0; i < 10; i++) {
      const group = new THREE.Group();
      if (i % 2 === 0) {
        // Composite 3-part 3D eighth-note sculpture
        const head = new THREE.Mesh(noteHeadGeo, noteMat);
        head.scale.set(1.25, 0.9, 0.85);
        head.rotation.z = 0.3;

        const stem = new THREE.Mesh(noteStemGeo, gemMat);
        stem.position.set(0.2, 0.38, 0);

        const flag = new THREE.Mesh(noteFlagGeo, noteMat);
        flag.position.set(0.32, 0.68, 0);
        flag.rotation.z = -0.45;

        group.add(head, stem, flag);
      } else {
        // Composite 2-part crystal chime sculpture
        const gem = new THREE.Mesh(chimeGemGeo, gemMat);
        gem.scale.set(0.95, 1.45, 0.95);
        const halo = new THREE.Mesh(
          new THREE.TorusGeometry(0.38, 0.025, 8, 28),
          noteMat,
        );
        disposables.push(halo.geometry);
        halo.rotation.x = Math.PI * 0.42;
        group.add(gem, halo);
      }

      const angle = (i / 10) * Math.PI * 2;
      const baseX = Math.cos(angle) * (6.2 + (i % 3) * 2.1);
      const baseY = ((i % 4) - 1.5) * 1.9;
      const baseZ = -2.5 - (i % 4) * 2.2;
      group.position.set(baseX, baseY, baseZ);
      scene.add(group);

      floatingNotes.push({
        group,
        baseX,
        baseY,
        baseZ,
        phase: angle,
        speed: 0.4 + (i % 3) * 0.14,
        orbitRadius: 0.45 + (i % 2) * 0.25,
      });
    }

    // 5. INSTANCED FLOATING SKY PEARLS (36 spheres via InstancedMesh)
    const pearlCount = 36;
    const pearlGeo = new THREE.SphereGeometry(0.14, 14, 10);
    const pearlMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      emissive: '#b8e8ff',
      emissiveIntensity: 0.28,
      roughness: 0.22,
      metalness: 0.18,
    });
    disposables.push(pearlGeo, pearlMat);

    const pearlInstanced = new THREE.InstancedMesh(pearlGeo, pearlMat, pearlCount);
    pearlInstanced.frustumCulled = false;
    const pearls: SkyPearl[] = [];
    const tmpColor = new THREE.Color();

    for (let i = 0; i < pearlCount; i++) {
      pearls.push({
        x: (Math.random() - 0.5) * 26,
        y: (Math.random() - 0.5) * 14,
        z: -2 - Math.random() * 11,
        speedY: 0.25 + Math.random() * 0.35,
        scale: 0.7 + Math.random() * 0.85,
        phase: Math.random() * Math.PI * 2,
      });
      tmpColor.setHSL(0.55 + (i % 4) * 0.015, 0.65, 0.94);
      pearlInstanced.setColorAt(i, tmpColor);
    }
    if (pearlInstanced.instanceColor) {
      pearlInstanced.instanceColor.needsUpdate = true;
    }
    scene.add(pearlInstanced);

    // 6. OPTIONAL WEATHER PARTICLES (Drizzle / Motes)
    const particleCount = 140;
    const particlePos = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      particlePos[i * 3] = (Math.random() - 0.5) * 34;
      particlePos[i * 3 + 1] = (Math.random() - 0.5) * 20;
      particlePos[i * 3 + 2] = (Math.random() - 0.5) * 12;
    }
    const particleGeo = new THREE.BufferGeometry();
    particleGeo.setAttribute('position', new THREE.BufferAttribute(particlePos, 3));
    const particleMat = new THREE.PointsMaterial({
      color: '#ffffff',
      size: 0.12,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    disposables.push(particleGeo, particleMat);
    const particles = new THREE.Points(particleGeo, particleMat);
    particles.visible = false;
    scene.add(particles);

    if (!isSoftwareWebGL) {
      renderer.compile(scene, camera);
    }

    // Modern THREE.Timer (no deprecated THREE.Clock)
    const timer = new THREE.Timer();
    let frameId = 0;
    let disposed = false;
    let musicEnergy = 0;
    const pointerTarget = { x: 0, y: 0 };
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const handlePointerMove = (e: PointerEvent) => {
      if (prefersReducedMotion) return;
      const w = Math.max(1, window.innerWidth);
      const h = Math.max(1, window.innerHeight);
      pointerTarget.x = (e.clientX / w - 0.5) * 2;
      pointerTarget.y = (0.5 - e.clientY / h) * 2;
    };
    window.addEventListener('pointermove', handlePointerMove, { passive: true });

    const afterDraw = (cb: () => void) => {
      if (!renderer || disposed) return;
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (gl && typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) return;
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      } else {
        frameId = window.setTimeout(cb, 80);
      }
    };

    const tick = (now?: number) => {
      if (disposed || !renderer) return;
      timer.update(now ?? performance.now());
      const dt = Math.min(timer.getDelta(), 0.1);
      const elapsed = timer.getElapsed();

      // Gentle 3D camera parallax glide following cursor
      if (!prefersReducedMotion) {
        camera.position.x = THREE.MathUtils.damp(
          camera.position.x,
          pointerTarget.x * 1.15,
          2.6,
          dt,
        );
        camera.position.y = THREE.MathUtils.damp(
          camera.position.y,
          0.4 + pointerTarget.y * 0.65,
          2.6,
          dt,
        );
        camera.lookAt(0, 0.15, 0);
      }

      // Smoothly transition sky lighting, fog, clouds, rings & celestial glow to active time-of-day aroma
      const targetProfile = TIME_AROMA_PROFILES[activeAromaRef.current];
      const aromaLerp = 1 - Math.exp(-1.9 * dt);
      if (scene.fog instanceof THREE.FogExp2) {
        _targetColor.set(targetProfile.fogColor);
        scene.fog.color.lerp(_targetColor, aromaLerp);
      }
      _targetColor.set(targetProfile.hemiSky);
      hemiLight.color.lerp(_targetColor, aromaLerp);
      _targetColor.set(targetProfile.hemiGround);
      hemiLight.groundColor.lerp(_targetColor, aromaLerp);
      hemiLight.intensity = THREE.MathUtils.lerp(
        hemiLight.intensity,
        targetProfile.hemiIntensity,
        aromaLerp,
      );

      _targetColor.set(targetProfile.keyColor);
      keyLight.color.lerp(_targetColor, aromaLerp);
      keyLight.intensity = THREE.MathUtils.lerp(
        keyLight.intensity,
        targetProfile.keyIntensity,
        aromaLerp,
      );
      _targetPos.set(...targetProfile.keyPosition);
      keyLight.position.lerp(_targetPos, aromaLerp);

      celestialMat.color.lerp(_targetColor, aromaLerp);
      _targetPos.set(
        targetProfile.keyPosition[0] * 1.4,
        targetProfile.keyPosition[1] * 0.72,
        -26,
      );
      celestialSprite.position.lerp(_targetPos, aromaLerp);
      const celestialScale = 21 + Math.sin(elapsed * 0.45) * 0.8 + musicEnergy * 1.4;
      celestialSprite.scale.set(celestialScale, celestialScale, 1);

      _targetColor.set(targetProfile.rimColor);
      rimLight.color.lerp(_targetColor, aromaLerp);
      rimLight.intensity = THREE.MathUtils.lerp(
        rimLight.intensity,
        targetProfile.rimIntensity,
        aromaLerp,
      );

      _targetColor.set(targetProfile.cloudPrimary);
      cloud3DMat.color.lerp(_targetColor, aromaLerp);
      _targetColor.set(targetProfile.cloudEmissive);
      cloud3DMat.emissive.lerp(_targetColor, aromaLerp);
      _targetColor.set(targetProfile.cloudAccent);
      cloudAccentMat.color.lerp(_targetColor, aromaLerp);
      _targetColor.set(targetProfile.cloudAccentEmissive);
      cloudAccentMat.emissive.lerp(_targetColor, aromaLerp);

      _targetColor.set(targetProfile.ringEmissive);
      skyRingMat.emissive.lerp(_targetColor, aromaLerp);
      noteMat.emissive.lerp(_targetColor, aromaLerp);
      _targetColor.set(targetProfile.ringAccentEmissive);
      ringAccentMat.emissive.lerp(_targetColor, aromaLerp);
      gemMat.emissive.lerp(_targetColor, aromaLerp);
      _targetColor.set(targetProfile.pearlEmissive);
      pearlMat.emissive.lerp(_targetColor, aromaLerp);

      _targetColor.set(targetProfile.spriteTint);
      for (let i = 0; i < puffs.length; i++) {
        puffs[i].sprite.material.color.lerp(_targetColor, aromaLerp);
      }

      // Smoothly ramp audio-reactive animation energy when a song is playing
      musicEnergy = THREE.MathUtils.damp(
        musicEnergy,
        isPlayingRef.current ? 1 : 0,
        3.5,
        dt,
      );
      const speedBoost = 1 + musicEnergy * 0.85;

      // Drift 3D cloud islands
      for (let i = 0; i < cloudClusters.length; i++) {
        const c = cloudClusters[i];
        c.group.position.x += c.speed * speedBoost * dt;
        if (c.group.position.x > c.wrapX) c.group.position.x = -c.wrapX;
        c.group.position.y =
          c.baseY + Math.sin(elapsed * 0.55 + c.phase) * (0.28 + musicEnergy * 0.16);
        c.group.rotation.y = Math.sin(elapsed * 0.25 + c.phase) * 0.08;
      }

      // Drift mist cloud sprites
      for (let i = 0; i < puffs.length; i++) {
        const p = puffs[i];
        p.sprite.position.x += p.speed * dt;
        if (p.sprite.position.x > p.wrapX) p.sprite.position.x = -p.wrapX;
        p.sprite.position.y = p.baseY + Math.sin(elapsed * 0.4 + p.phase) * 0.35;
        const breathe = 1 + Math.sin(elapsed * 0.5 + p.phase) * 0.04;
        p.sprite.scale.set(
          p.baseScale * 1.45 * breathe,
          p.baseScale * 0.88 * breathe,
          1,
        );
      }

      // Animate 3D sky rings (pulse & spin smoothly with music)
      for (let i = 0; i < skyRings.length; i++) {
        const r = skyRings[i];
        r.mesh.rotation.z += dt * (0.12 + musicEnergy * 0.26) * (i % 2 === 0 ? 1 : -1);
        r.mesh.rotation.x = r.rx + Math.sin(elapsed * 0.45 + r.phase) * 0.12;
        r.mesh.position.y =
          r.baseY + Math.sin(elapsed * 0.65 + r.phase) * (0.2 + musicEnergy * 0.18);
        const pulse =
          1 + musicEnergy * Math.sin(elapsed * 3.1 + r.phase) * 0.045;
        r.mesh.scale.setScalar(pulse);
      }
      skyRingMat.emissiveIntensity = 0.25 + musicEnergy * 0.28;

      // Animate 3D musical notes & crystal chimes
      for (let i = 0; i < floatingNotes.length; i++) {
        const n = floatingNotes[i];
        const beatScale =
          1 + musicEnergy * (0.14 + Math.sin(elapsed * 3.8 + n.phase) * 0.12);
        n.group.position.x =
          n.baseX + Math.cos(elapsed * n.speed + n.phase) * n.orbitRadius;
        n.group.position.y =
          n.baseY +
          Math.sin(elapsed * (n.speed + musicEnergy * 0.5) + n.phase) *
            (0.45 + musicEnergy * 0.32);
        n.group.rotation.y += dt * (0.6 + musicEnergy * 1.25);
        n.group.rotation.z = Math.sin(elapsed * 0.9 + n.phase) * (0.15 + musicEnergy * 0.18);
        n.group.scale.setScalar(beatScale);
      }

      // Update InstancedMesh rising pearls
      for (let i = 0; i < pearlCount; i++) {
        const p = pearls[i];
        p.y += p.speedY * speedBoost * dt;
        if (p.y > 7.5) p.y = -7.5;
        _dummyObj.position.set(
          p.x + Math.sin(elapsed * 0.7 + p.phase) * 0.35,
          p.y,
          p.z,
        );
        const s = p.scale * (1 + musicEnergy * Math.sin(elapsed * 3.2 + p.phase) * 0.18);
        _dummyObj.scale.setScalar(s);
        _dummyObj.updateMatrix();
        pearlInstanced.setMatrixAt(i, _dummyObj.matrix);
      }
      pearlInstanced.instanceMatrix.needsUpdate = true;

      // Weather particles (drizzle / motes)
      const pType = ambientRef.current.particleType;
      if (pType !== 'none') {
        particles.visible = true;
        particleMat.size = pType === 'drizzle' ? 0.08 : 0.15;
        particleMat.opacity = pType === 'drizzle' ? 0.55 : 0.72;
        const posAttr = particleGeo.getAttribute('position') as THREE.BufferAttribute;
        const arr = posAttr.array as Float32Array;
        const fall = pType === 'drizzle' ? 6.2 : 0.45;
        const drift = pType === 'drizzle' ? 0.9 : 0.35;
        for (let i = 0; i < particleCount; i++) {
          arr[i * 3] += drift * dt;
          arr[i * 3 + 1] -= fall * dt;
          if (arr[i * 3 + 1] < -10) {
            arr[i * 3 + 1] = 10;
            arr[i * 3] = (Math.random() - 0.5) * 34;
          }
          if (arr[i * 3] > 17) arr[i * 3] = -17;
        }
        posAttr.needsUpdate = true;
      } else {
        particles.visible = false;
      }

      renderer.render(scene, camera);
      if (isSoftwareWebGL) {
        afterDraw(() => tick());
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    const handleResize = () => {
      if (!renderer || !container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };

    const canvasEl = renderer.domElement;
    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglUnavailable(true);
    };
    const onContextRestored = () => {
      setWebglUnavailable(false);
    };

    canvasEl.addEventListener('webglcontextlost', onContextLost, false);
    canvasEl.addEventListener('webglcontextrestored', onContextRestored, false);
    window.addEventListener('resize', handleResize);

    frameId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('pointermove', handlePointerMove);
      canvasEl.removeEventListener('webglcontextlost', onContextLost);
      canvasEl.removeEventListener('webglcontextrestored', onContextRestored);

      disposables.forEach((d) => d.dispose());
      renderer?.dispose();
      if (canvasEl.parentNode === container) {
        container.removeChild(canvasEl);
      }
    };
  }, []);

  const fogTintAlpha = Math.max(0.02, Math.min(0.65, ambient.scrimOpacity * 0.72));
  const fogBlurPx = Math.max(0, Math.min(20, ambient.backdropBlur * 2.4));

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-0 overflow-hidden pointer-events-none select-none transition-all duration-1000"
      style={{ background: skyPalette }}
    >
      {customBgUrl && customBgType === 'image' && (
        <img
          src={customBgUrl}
          alt=""
          className={`absolute inset-0 w-full h-full object-cover ${
            ambient.kenBurnsMotion ? 'animate-ken-burns' : ''
          }`}
        />
      )}
      {customBgUrl && customBgType === 'video' && (
        <video
          src={customBgUrl}
          autoPlay
          loop
          muted
          playsInline
          className="absolute inset-0 w-full h-full object-cover"
        />
      )}

      {/* Three.js WebGL Volumetric 3D Cloud & Music Elements Scene */}
      {!webglUnavailable && (
        <div ref={mountRef} className="absolute inset-0 w-full h-full" />
      )}

      {/* Atmospheric time-of-day fog veil */}
      <div
        className="absolute inset-0 transition-all duration-700"
        style={{
          background: `linear-gradient(180deg, ${aromaProfile.fogVeilTop} 0%, ${aromaProfile.fogVeilBottom} 100%)`,
          opacity: Math.max(0.18, Math.min(1, fogTintAlpha * 2.4)),
          backdropFilter: fogBlurPx > 0 ? `blur(${fogBlurPx}px)` : undefined,
          WebkitBackdropFilter: fogBlurPx > 0 ? `blur(${fogBlurPx}px)` : undefined,
        }}
      />
    </div>
  );
};

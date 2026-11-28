import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { ExampleItem, Room } from "../../data/types";
import { color, tone } from "../../theme/tokens";
import styles from "./RoomScene.module.css";

const CM = 0.01; // scene units are metres
const CUT = 90; // walls are cut at this height, like a model on a desk

/** Room plan coordinates (cm, y away from the south wall) to scene coordinates. */
function toScene(room: Room, x: number, y: number): [number, number] {
  return [(x - room.width / 2) * CM, (y - room.length / 2) * CM];
}

function box(w: number, h: number, d: number, mat: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(Math.max(w, 0.5) * CM, Math.max(h, 0.5) * CM, Math.max(d, 0.5) * CM), mat);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/** Wall segments along one wall, with gaps for doors and lowered parts under windows. */
function buildWalls(room: Room, group: THREE.Group) {
  const wallMat = new THREE.MeshStandardMaterial({ color: color.paper, roughness: 0.95 });
  const glassMat = new THREE.MeshStandardMaterial({ color: color.glass, transparent: true, opacity: 0.45, roughness: 0.1 });
  const radMat = new THREE.MeshStandardMaterial({ color: "#f2f2ee", roughness: 0.6 });
  const T = 10;
  for (const wall of [0, 1, 2, 3] as const) {
    const len = wall % 2 === 0 ? room.width : room.length;
    const openings = [
      ...room.doors.filter((d) => d.wall === wall).map((d) => ({ a: d.offset, b: d.offset + d.width, kind: "door" as const, sill: 0 })),
      ...room.windows.filter((w) => w.wall === wall).map((w) => ({ a: w.offset, b: w.offset + w.width, kind: "window" as const, sill: w.sill })),
    ].sort((p, q) => p.a - q.a);
    const segments: Array<{ a: number; b: number; h: number; glass?: number }> = [];
    let cursor = -T;
    for (const o of openings) {
      if (o.a > cursor) segments.push({ a: cursor, b: o.a, h: CUT });
      if (o.kind === "window") segments.push({ a: o.a, b: o.b, h: o.sill, glass: CUT - o.sill });
      cursor = o.b;
    }
    if (cursor < len + T) segments.push({ a: cursor, b: len + T, h: CUT });
    for (const s of segments) {
      const span = s.b - s.a;
      const mid = (s.a + s.b) / 2;
      const place = (mesh: THREE.Mesh, height: number, base: number) => {
        let x = 0;
        let y = 0;
        if (wall === 0) [x, y] = [mid, -T / 2];
        if (wall === 2) [x, y] = [mid, room.length + T / 2];
        if (wall === 1) [x, y] = [room.width + T / 2, mid];
        if (wall === 3) [x, y] = [-T / 2, mid];
        const [sx, sz] = toScene(room, x, y);
        mesh.position.set(sx, (base + height / 2) * CM, sz);
        if (wall % 2 === 1) mesh.rotation.y = Math.PI / 2;
        group.add(mesh);
      };
      if (s.h > 0) place(box(span, s.h, T, wallMat), s.h, 0);
      if (s.glass) place(box(span, s.glass, 2, glassMat), s.glass, s.h);
    }
  }
  for (const r of room.radiators) {
    const len = r.width;
    const mesh = box(len, 55, r.depth, radMat);
    const along = r.offset + len / 2;
    const pos: Record<number, [number, number]> = {
      0: [along, r.depth / 2],
      2: [along, room.length - r.depth / 2],
      1: [room.width - r.depth / 2, along],
      3: [r.depth / 2, along],
    };
    const [x, y] = pos[r.wall]!;
    const [sx, sz] = toScene(room, x, y);
    mesh.position.set(sx, 47.5 * CM, sz);
    if (r.wall % 2 === 1) mesh.rotation.y = Math.PI / 2;
    group.add(mesh);
  }
  for (const c of room.columns) {
    const mesh = box(c.w, CUT, c.d, wallMat);
    const [sx, sz] = toScene(room, c.x, c.y);
    mesh.position.set(sx, (CUT / 2) * CM, sz);
    group.add(mesh);
  }
  // door swings drawn on the floor
  const swingMat = new THREE.MeshBasicMaterial({ color: color.graphiteSoft, transparent: true, opacity: 0.12, side: THREE.DoubleSide });
  for (const d of room.doors.filter((x) => x.swingsIn)) {
    const r = d.width * CM;
    const arc = new THREE.Mesh(new THREE.CircleGeometry(r, 24, 0, Math.PI / 2), swingMat);
    arc.rotation.x = Math.PI / 2;
    const hinge: Record<number, [number, number, number]> = {
      0: [d.offset, 0, 0],
      2: [d.offset + d.width, room.length, Math.PI],
      1: [room.width, d.offset, Math.PI / 2],
      3: [0, d.offset + d.width, -Math.PI / 2],
    };
    const [hx, hy, turn] = hinge[d.wall]!;
    const [sx, sz] = toScene(room, hx, hy);
    arc.position.set(sx, 0.002, sz);
    arc.rotation.z = turn;
    group.add(arc);
  }
}

function buildItem(room: Room, item: ExampleItem): THREE.Group {
  const g = new THREE.Group();
  const flagged = item.problems.length > 0 || !item.delivered;
  for (const b of item.asset.boxes) {
    const c = tone[b.tone](item.asset.color);
    const mat = new THREE.MeshStandardMaterial({
      color: c,
      roughness: b.tone === "metal" ? 0.4 : 0.85,
      transparent: !item.delivered,
      opacity: item.delivered ? 1 : 0.35,
    });
    mat.userData.baseOpacity = mat.opacity;
    const mesh = box(b.w, b.h, b.d, mat);
    mesh.position.set(b.x * CM, (b.z + b.h / 2) * CM, b.y * CM);
    g.add(mesh);
    if (flagged) {
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry), new THREE.LineBasicMaterial({ color: color.problem }));
      edges.position.copy(mesh.position);
      g.add(edges);
    }
  }
  const [sx, sz] = toScene(room, item.x, item.y);
  g.position.set(sx, 0, sz);
  g.rotation.y = (-item.rot * Math.PI) / 180;
  g.userData.key = item.key;
  return g;
}

export function RoomScene({ room, items, focus }: { room: Room; items: ExampleItem[]; focus: string | null }) {
  const host = useRef<HTMLDivElement>(null);
  const furniture = useRef<THREE.Group | null>(null);
  const sceneRef = useRef<{ scene: THREE.Scene; render: () => void } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    } catch {
      setFailed("This browser cannot draw 3D (WebGL is off). The list beside the room shows the same design.");
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(color.plaster);
    const span = Math.max(room.width, room.length) * CM;
    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
    camera.position.set(span * 0.55, span * 1.05, span * 1.15);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.2, 0);
    controls.maxPolarAngle = Math.PI / 2.15;
    controls.minDistance = span * 0.5;
    controls.maxDistance = span * 3;
    controls.enableDamping = true;

    scene.add(new THREE.HemisphereLight("#ffffff", color.plasterDeep, 1.6));
    const sun = new THREE.DirectionalLight("#fff6e8", 1.8);
    sun.position.set(-span, span * 2, span * 0.6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera as THREE.OrthographicCamera;
    sc.left = sc.bottom = -span;
    sc.right = sc.top = span;
    scene.add(sun);

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(room.width * CM, room.length * CM), new THREE.MeshStandardMaterial({ color: color.floor, roughness: 1 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);
    const grid = new THREE.GridHelper(Math.max(room.width, room.length) * CM, Math.round(Math.max(room.width, room.length) / 50), color.rule, color.rule);
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = 0.35;
    grid.position.y = 0.001;
    scene.add(grid);

    const walls = new THREE.Group();
    buildWalls(room, walls);
    scene.add(walls);

    const resize = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    let raf = 0;
    const loop = () => {
      controls.update();
      renderer.render(scene, camera);
      raf = requestAnimationFrame(loop);
    };
    loop();
    sceneRef.current = { scene, render: () => renderer.render(scene, camera) };
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.dispose();
      renderer.dispose();
      el.removeChild(renderer.domElement);
      sceneRef.current = null;
      furniture.current = null;
    };
  }, [room]);

  useEffect(() => {
    const s = sceneRef.current;
    if (!s) return;
    if (furniture.current) s.scene.remove(furniture.current);
    const g = new THREE.Group();
    for (const it of items) g.add(buildItem(room, it));
    furniture.current = g;
    s.scene.add(g);
    // One short settle when the design changes: pieces drop into place, unless motion is reduced.
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const start = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / 420);
      const e = 1 - (1 - k) ** 3;
      g.children.forEach((c, i) => {
        const delay = Math.min(i * 0.06, 0.3);
        const kk = Math.max(0, Math.min(1, (e - delay) / (1 - delay)));
        c.position.y = (1 - kk) * 0.25;
      });
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [items, room]);

  useEffect(() => {
    const g = furniture.current;
    if (!g) return;
    for (const child of g.children) {
      const dim = focus !== null && child.userData.key !== focus;
      child.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          const m = o.material as THREE.MeshStandardMaterial;
          const base = (m.userData.baseOpacity as number | undefined) ?? 1;
          m.opacity = dim ? 0.18 : base;
          m.transparent = m.opacity < 1;
        }
      });
    }
  }, [focus, items]);

  if (failed) return <div className={styles.fallback}>{failed}</div>;
  return <div ref={host} className={styles.host} aria-label="3D view of the room; drag to turn it" role="img" />;
}

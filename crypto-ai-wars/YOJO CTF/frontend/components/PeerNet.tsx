"use client";
// Decentralized network: a globe of peer nodes, each linked to its nearest neighbours. Blocks (bright packets)
// gossip from node to node; a node flashes when a packet reaches it, like consensus spreading through the mesh.
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { readPalette, useThemeName } from "@/lib/palette";

export default function PeerNet() {
  const host = useRef<HTMLDivElement>(null);
  const theme = useThemeName();
  useEffect(() => {
    const el = host.current; if (!el || !theme) return;
    const c = readPalette(); const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let r: THREE.WebGLRenderer;
    try { r = new THREE.WebGLRenderer({ antialias: true, alpha: true }); } catch { el.classList.add("no-webgl"); return; }
    r.setPixelRatio(Math.min(devicePixelRatio, 2)); el.appendChild(r.domElement);
    const scene = new THREE.Scene(); const cam = new THREE.PerspectiveCamera(42, 1, .1, 100); cam.position.z = 8.4;
    const world = new THREE.Group(); scene.add(world);
    // peers on a fibonacci sphere
    const N = 64, R = 2.6, pts: THREE.Vector3[] = [];
    for (let i = 0; i < N; i++) { const y = 1 - (i / (N - 1)) * 2, rad = Math.sqrt(1 - y * y), t = i * 2.399963; pts.push(new THREE.Vector3(Math.cos(t) * rad * R, y * R, Math.sin(t) * rad * R)); }
    const nodeGeo = new THREE.OctahedronGeometry(.075);
    const nodes = pts.map((p) => { const m = new THREE.Mesh(nodeGeo, new THREE.MeshBasicMaterial({ color: c.toxic })); m.position.copy(p); world.add(m); return m; });
    // links to 3 nearest peers
    const edges: [number, number][] = []; const seen = new Set<string>();
    pts.forEach((p, i) => pts.map((q, j) => [j, p.distanceTo(q)] as [number, number]).filter(([j]) => j !== i).sort((a, b) => a[1] - b[1]).slice(0, 3)
      .forEach(([j]) => { const k = i < j ? `${i}-${j}` : `${j}-${i}`; if (!seen.has(k)) { seen.add(k); edges.push([i, j]); } }));
    const lg = new THREE.BufferGeometry().setFromPoints(edges.flatMap(([a, b]) => [pts[a], pts[b]]));
    world.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: c.lime, transparent: true, opacity: c.light ? .38 : .22 })));
    // faint shell + core ledger cube
    world.add(new THREE.Mesh(new THREE.SphereGeometry(R * .98, 32, 24), new THREE.MeshBasicMaterial({ color: c.emerald, transparent: true, opacity: c.light ? .45 : .3 })));
    const cube = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(.9, .9, .9)), new THREE.LineBasicMaterial({ color: c.spark }));
    const cube2 = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(.55, .55, .55)), new THREE.LineBasicMaterial({ color: c.lime }));
    scene.add(cube, cube2);
    // gossip packets
    const pkGeo = new THREE.SphereGeometry(.05, 8, 8);
    const packets = Array.from({ length: 22 }, () => { const m = new THREE.Mesh(pkGeo, new THREE.MeshBasicMaterial({ color: c.spark })); world.add(m); return { m, e: edges[(Math.random() * edges.length) | 0], t: Math.random(), s: .4 + Math.random() * .6 }; });
    const flash = new Float32Array(N);
    const size = () => { const w = el.clientWidth, h = el.clientHeight || w; r.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); };
    size(); const ro = new ResizeObserver(size); ro.observe(el);
    let mx = 0, my = 0; const mv = (e: PointerEvent) => { mx = e.clientX / innerWidth - .5; my = e.clientY / innerHeight - .5; }; addEventListener("pointermove", mv);
    let vis = true; const io = new IntersectionObserver(([e]) => (vis = e.isIntersecting)); io.observe(el);
    let raf = 0, last = performance.now(); const col = new THREE.Color(), lo = new THREE.Color(c.toxic), hi = new THREE.Color(c.spark);
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick); if (!vis) return; const dt = Math.min(.05, (now - last) / 1000); last = now;
      world.rotation.y += dt * .12; world.rotation.x += (my * .5 - world.rotation.x) * .04; world.rotation.z += (mx * .3 - world.rotation.z) * .04;
      cube.rotation.x += dt * .5; cube.rotation.y += dt * .7; cube2.rotation.x -= dt * .8; cube2.rotation.z += dt * .6;
      packets.forEach((p) => { p.t += dt * p.s; if (p.t >= 1) { const to = p.e[1]; flash[to] = 1; const next = edges.filter((e) => e[0] === to || e[1] === to); const e = next[(Math.random() * next.length) | 0]; p.e = e[0] === to ? e : [e[1], e[0]]; p.t = 0; }
        p.m.position.lerpVectors(pts[p.e[0]], pts[p.e[1]], p.t); });
      nodes.forEach((n, i) => { flash[i] *= .94; (n.material as THREE.MeshBasicMaterial).color.copy(col.copy(lo).lerp(hi, flash[i])); n.scale.setScalar(1 + flash[i] * 1.6); });
      r.render(scene, cam);
    };
    if (still) r.render(scene, cam); else raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); removeEventListener("pointermove", mv); r.dispose(); scene.traverse((o: any) => { o.geometry?.dispose(); o.material?.dispose?.(); }); el.innerHTML = ""; };
  }, [theme]);
  return <div ref={host} className="peer-net" aria-hidden="true" />;
}

"use client";
// 3D "crypto AI core": a forged-metal icosahedron (Doom armour) inside an orange lattice,
// gyroscope rings and orbiting cipher glyphs. Pauses off-screen; one still frame with reduced motion.
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { readPalette, useThemeName } from "@/lib/palette";

const GLYPHS = ["AES", "RSA", "SHA", "0x7F", "λ", "AI", "∑", "01", "ECC", "#", "XOR", "Ω", "{ }", "≠", "π", "256"];

function glyphTexture(text: string, fill: string, glow: string, blur: number) {
  const c = document.createElement("canvas");
  c.width = 256; c.height = 128;
  const g = c.getContext("2d")!;
  g.font = "700 64px 'JetBrains Mono', monospace";
  g.textAlign = "center"; g.textBaseline = "middle";
  g.shadowColor = glow; g.shadowBlur = blur;
  g.fillStyle = fill; g.fillText(text, 128, 66);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export default function CryptoCore({ className }: { className?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const theme = useThemeName();

  useEffect(() => {
    const el = host.current; if (!el || !theme) return;
    const c = readPalette(), LIME = c.lime, TOXIC = c.toxic;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" }); }
    catch { el.classList.add("core-fallback"); return; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
    camera.position.set(0, 0, 8.6);

    const rig = new THREE.Group(); scene.add(rig);

    // forged-metal core
    const core = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.15, 1),
      new THREE.MeshStandardMaterial({ color: c.light ? c.lime : c.emerald, metalness: c.light ? 0.35 : 0.92, roughness: 0.28, flatShading: true, emissive: c.moss, emissiveIntensity: c.light ? 0.25 : 0.35 }),
    );
    rig.add(core);
    // inner energy
    const heart = new THREE.Mesh(new THREE.SphereGeometry(0.42, 32, 32), new THREE.MeshBasicMaterial({ color: LIME, transparent: true, opacity: 0.9 }));
    rig.add(heart);
    // lattice
    const lattice = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(1.62, 1)),
      new THREE.LineBasicMaterial({ color: LIME, transparent: true, opacity: 0.55 }),
    );
    rig.add(lattice);
    // node beads on the lattice vertices
    const pos = (lattice.geometry.attributes.position as THREE.BufferAttribute);
    const beads = new THREE.Points(
      new THREE.BufferGeometry().setAttribute("position", pos.clone()),
      new THREE.PointsMaterial({ color: c.spark, size: 0.08, transparent: true, opacity: 0.95 }),
    );
    rig.add(beads);

    // gyroscope rings
    const rings: THREE.Mesh[] = [];
    [[2.2, 0.012, 0.6], [2.55, 0.008, -0.9], [2.9, 0.016, 1.4]].forEach(([r, t, tilt], i) => {
      const m = new THREE.Mesh(new THREE.TorusGeometry(r, t, 8, 160),
        new THREE.MeshBasicMaterial({ color: i === 1 ? TOXIC : LIME, transparent: true, opacity: i === 1 ? 0.5 : 0.75 }));
      m.rotation.set(Math.PI / 2 + tilt, tilt * 0.6, 0);
      rings.push(m); rig.add(m);
    });

    // orbiting cipher glyphs
    const glyphs: { s: THREE.Sprite; r: number; a: number; y: number; v: number }[] = [];
    GLYPHS.forEach((t, i) => {
      const mat = new THREE.SpriteMaterial({ map: glyphTexture(t, c.pale, c.light ? "#FFFFFF" : c.lime, 18), transparent: true, depthWrite: false, opacity: 0.85 });
      const s = new THREE.Sprite(mat);
      s.scale.set(0.62, 0.31, 1);
      const g = { s, r: 2.4 + (i % 4) * 0.28, a: (i / GLYPHS.length) * Math.PI * 2, y: ((i % 5) - 2) * 0.42, v: 0.12 + (i % 3) * 0.05 };
      glyphs.push(g); rig.add(s);
    });

    // data dust
    const N = 700, dust = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const r = 3.2 + Math.random() * 4, th = Math.random() * Math.PI * 2, ph = Math.acos(2 * Math.random() - 1);
      dust[i * 3] = r * Math.sin(ph) * Math.cos(th); dust[i * 3 + 1] = r * Math.cos(ph) * 0.6; dust[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
    }
    const field = new THREE.Points(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(dust, 3)),
      new THREE.PointsMaterial({ color: TOXIC, size: 0.025, transparent: true, opacity: 0.7 }));
    scene.add(field);

    // light: soft ambient, warm heart, violet rim, a hard key for the metal
    scene.add(new THREE.AmbientLight(c.light ? 0xffe3ee : 0x2a1b22, 1.2));
    const inner = new THREE.PointLight(LIME, 18, 6); rig.add(inner);
    const key = new THREE.DirectionalLight(0xfff0f5, 2.2); key.position.set(3, 4, 5); scene.add(key);
    const rim = new THREE.DirectionalLight(c.toxic, 3); rim.position.set(-4, -2, -3); scene.add(rim);

    const resize = () => {
      const w = el.clientWidth, h = el.clientHeight || w;
      renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize); ro.observe(el);

    let tx = 0, ty = 0;
    const onMove = (e: PointerEvent) => {
      const b = el.getBoundingClientRect();
      tx = ((e.clientX - b.left) / b.width - 0.5) * 0.6; ty = ((e.clientY - b.top) / b.height - 0.5) * 0.4;
    };
    window.addEventListener("pointermove", onMove, { passive: true });

    let visible = true, raf = 0;
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible && !still) loop(); }, { threshold: 0.01 });
    io.observe(el);

    const clock = new THREE.Clock();
    const frame = () => {
      const t = clock.getElapsedTime();
      core.rotation.set(t * 0.18, t * 0.26, 0);
      lattice.rotation.set(-t * 0.08, -t * 0.12, t * 0.05); beads.rotation.copy(lattice.rotation);
      rings[0].rotation.z = t * 0.35; rings[1].rotation.z = -t * 0.22; rings[2].rotation.z = t * 0.15;
      const pulse = 0.85 + Math.sin(t * 2.2) * 0.15;
      heart.scale.setScalar(pulse); inner.intensity = 14 + pulse * 8;
      glyphs.forEach(g => { const a = g.a + t * g.v; g.s.position.set(Math.cos(a) * g.r, g.y + Math.sin(t * 0.8 + g.a) * 0.12, Math.sin(a) * g.r); });
      field.rotation.y = t * 0.02;
      rig.rotation.y += (tx - rig.rotation.y) * 0.05; rig.rotation.x += (ty - rig.rotation.x) * 0.05;
      renderer.render(scene, camera);
    };
    function loop() { cancelAnimationFrame(raf); const step = () => { if (!visible) return; frame(); raf = requestAnimationFrame(step); }; step(); }
    if (still) frame(); else loop();

    return () => {
      cancelAnimationFrame(raf); io.disconnect(); ro.disconnect();
      window.removeEventListener("pointermove", onMove);
      scene.traverse(o => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose?.();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        (Array.isArray(mat) ? mat : mat ? [mat] : []).forEach(x => { (x as THREE.SpriteMaterial).map?.dispose(); x.dispose(); });
      });
      renderer.dispose(); renderer.domElement.remove();
    };
  }, [theme]);

  return <div ref={host} className={`crypto-core ${className ?? ""}`} aria-hidden="true" />;
}

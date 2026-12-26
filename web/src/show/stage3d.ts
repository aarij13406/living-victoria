import * as THREE from 'three';
import type { Engine } from '../engine/engine.ts';
import { isPhone } from '../engine/device.ts';
import { U } from '../engine/env.ts';
import type { Fleet } from '../live/fleet.ts';
import { LAYERS, layerOfEntity } from '../live/layers.ts';
import type { Live } from '../live/store.ts';
import type { World } from '../live/world.ts';
import type { App } from '../ui/app.ts';
import { h } from '../ui/dom.ts';
import type { Entity } from '../../../shared/model.ts';
import { CITY } from '../../../shared/city.ts';
import { toX, toZ } from '../../../shared/geo.ts';
import { Flight, PLANE, pose } from './plane.ts';
import { Show, type Stage } from './show.ts';

/** The opening, the names and the seaplane, in the full 3D city. */
export function stage3d(en: Engine, live: Live, fleet: Fleet, world: World, app: App) {
  const ui = document.getElementById('ui')!, canvas = en.canvas, wide = !isPhone(), v = new THREE.Vector3(), touch: (() => void)[] = []; let flight: Flight | null = null, tick: (() => void) | null = null, back = { ...en.rig.goal };
  const xz = (e: Entity): [number, number] => { const t = fleet.tracks.get(e.id); return t ? [t.x, t.z] : [toX(e.lon), toZ(e.lat)]; };
  const px = (x: number, y: number, z: number): [number, number] | null => { v.set(x, y, z).project(en.rig.cam); return v.z > 1 ? null : [((v.x + 1) / 2) * canvas.clientWidth, ((1 - v.y) / 2) * canvas.clientHeight]; };

  // ---- the aircraft
  const tri = (F: typeof PLANE) => { const P: number[] = [], C: number[] = [], c = new THREE.Color(); for (const f of F) { c.set(f.c); for (let i = 1; i + 1 < f.p.length; i++) for (const p of [f.p[0], f.p[i], f.p[i + 1]]) { P.push(...p); C.push(c.r, c.g, c.b); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('tint', new THREE.Float32BufferAttribute(C, 3)); return g; };
  const plane = new THREE.Mesh(tri(PLANE), new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...U }, vertexShader: 'attribute vec3 tint; varying vec3 vT,vW; void main(){ vT=tint; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: 'precision highp float; uniform vec3 uSunDir,uSunCol,uSkyCol,uGndCol; uniform float uNight; varying vec3 vT,vW; void main(){ vec3 N=normalize(cross(dFdx(vW),dFdy(vW))); if(dot(N,cameraPosition-vW)<0.) N=-N; vec3 l=uSunCol*max(dot(N,uSunDir),0.)*.9+mix(uGndCol,uSkyCol,N.y*.5+.5)+uNight*vec3(.5,.46,.4); gl_FragColor=vec4(vT*l,1.); }' }));
  const shade = new THREE.Mesh(tri([{ c: '#000000', p: [[-7.2, 0, -1.9], [7.2, 0, -1.9], [7.2, 0, -0.1], [-7.2, 0, -0.1]] }, { c: '#000000', p: [[-0.7, 0, -5], [0.7, 0, -5], [0.6, 0, -1.9], [-0.6, 0, -1.9]] }, { c: '#000000', p: [[-0.6, 0, -0.1], [0.6, 0, -0.1], [0.3, 0, 4.4], [-0.3, 0, 4.4]] }, { c: '#000000', p: [[-2.5, 0, 4.4], [2.5, 0, 4.4], [2.5, 0, 5.6], [-2.5, 0, 5.6]] }]), new THREE.MeshBasicMaterial({ color: 0x0a1016, transparent: true, opacity: 0.34, side: THREE.DoubleSide, depthTest: false, depthWrite: false })); shade.renderOrder = 41;
  const disc = new THREE.Mesh(new THREE.CircleGeometry(1.45, 28), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false })); disc.position.set(0, 0.75, -5.25); plane.add(disc); for (const m of [plane, shade]) { m.frustumCulled = false; m.visible = false; en.scene.add(m); } plane.matrixAutoUpdate = shade.matrixAutoUpdate = false;
  const arrow = h('i', { class: 'nextarrow', hidden: true }); ui.append(arrow);
  const M = new THREE.Matrix4(), look = new THREE.Vector3(), size = 2.5, fly = () => {
    if (flight) return; app.close(); app.select(null); back = { ...en.rig.goal }; let f!: Flight; const T = show.targets(), hud = show.flying((f = new Flight(-1500, 1050, 105, 170, T, (t) => hud.found(t))), land); f.hd = 48; f.attach(canvas); flight = f; tick = hud.tick; plane.visible = shade.visible = true; y = 110; en.rig.snap({ x: f.x, z: f.z, dist: 1100, tilt: 34, az: f.hd }); en.rig.startFollow(() => look); Object.assign(en.rig.goal, { dist: wide ? 560 : 720, tilt: 23 }); addEventListener('keydown', esc);
  }, esc = (e: KeyboardEvent) => { if (e.key === 'Escape') land(); }; let y = 110;
  const land = () => { const f = flight; if (!f) return; removeEventListener('keydown', esc); f.detach(); flight = null; tick = null; arrow.hidden = true; plane.visible = shade.visible = false; en.rig.follow = null; en.rig.flyTo({ x: f.x, z: f.z, dist: Math.min(2200, back.dist), tilt: 34 }); show.landed(f); };
  const step = (dt: number) => {
    const f = flight!; f.step(Math.min(dt, 0.05), (x, z) => x > toX(CITY.bounds.west) + 900 && x < toX(CITY.bounds.east) - 900 && z > toZ(CITY.bounds.north) + 900 && z < toZ(CITY.bounds.south) - 900);
    const a = (f.hd * Math.PI) / 180, g = Math.max(0, en.city.height(f.x, f.z)), G = Math.max(g, en.city.height(f.x + Math.sin(a) * 260, f.z - Math.cos(a) * 260)); y += (G + 112 - y) * (1 - Math.exp(-dt * 1.2)); const P = pose(f.hd, f.bank, f.pitch, size), X = P([1, 0.5, 0]), Y = P([0, 1.5, 0]), Z = P([0, 0.5, 1]);
    M.set(X[0], Y[0], Z[0], f.x, X[1], Y[1], Z[1], y, X[2], Y[2], Z[2], f.z, 0, 0, 0, 1); plane.matrix.copy(M); plane.updateMatrixWorld(true); const d = U.uSunDir.value as THREE.Vector3, k = (y - g) / Math.max(0.55, d.y), c = Math.cos(a) * size, s = Math.sin(a) * size; shade.matrix.set(c, 0, -s, f.x - d.x * k, 0, 1, 0, g + 1.5, s, 0, c, f.z - d.z * k, 0, 0, 0, 1); shade.updateMatrixWorld(true);
    look.set(f.x + Math.sin(a) * 34, y - 14, f.z - Math.cos(a) * 34); const r = en.rig; if (!r.follow) r.startFollow(() => look); r.goal.az = r.pose.az + ((((f.hd - r.pose.az) % 360) + 540) % 360) - 180; r.goal.dist = (wide ? 560 : 720) * (1 + Math.max(0, f.fast) * 0.22); r.goal.tilt = 23; tick?.();
    const n = f.next(), q = n && n.d > 240 ? px(f.x, y, f.z) : null; arrow.hidden = !q; if (n && q) { const b = ((n.brg - r.pose.az) * Math.PI) / 180, R = wide ? 120 : 92; arrow.style.transform = `translate(${(q[0] + Math.sin(b) * R).toFixed(1)}px,${(q[1] - Math.cos(b) * R * 0.62).toFixed(1)}px) rotate(${b.toFixed(3)}rad)`; }
  };

  // ---- names beside the pins, startups first, wherever there is room
  const box = h('div', { class: 'names', 'aria-hidden': 'true' }), pool = new Map<string, { e: HTMLElement; w: number }>(); document.body.insertBefore(box, ui); let n = 0, keep = new Set<string>();
  const names = () => {
    const mpp = en.mpp, W = canvas.clientWidth, H = canvas.clientHeight, L = world.shown.filter((m: any) => m.e?.props.layer === 'startups' || ((mpp < 1.4 || flight) && ['companies', 'founder-support'].includes(m.e?.props.layer))) as any[]; if (++n % 8 === 0) { const C = document.body.classList, B: number[][] = [[0, H - 90, W, H], [0, 0, 300, 110]]; if (wide && C.contains('showing')) B.push([0, 100, 490, H - 90]); if (wide && C.contains('listing')) B.push([0, 100, 380, H - 90]); for (const m of world.shown as any[]) B.push([m.sx - 11, m.sy - 11, m.sx + 11, m.sy + 11]); keep = new Set(); if (mpp < 6) for (const m of L.sort((a, b) => +(b.e.props.layer === 'startups') - +(a.e.props.layer === 'startups'))) { if (m.id === world.selected || keep.size > 34) continue; const w = pool.get(m.id)?.w ?? m.e.label.length * 7 + 12, b = [m.sx + 14, m.sy - 10, m.sx + 16 + w, m.sy + 10]; if (b[2] > W - 6 || B.some((q) => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1])) continue; B.push(b); keep.add(m.id); } }
    const on = new Set<string>(); for (const m of L) { if (!keep.has(m.id)) continue; on.add(m.id); let p = pool.get(m.id); if (!p) { const e = h('span', { class: 'nm k-' + m.e.props.layer }, m.e.label); box.append(e); pool.set(m.id, (p = { e, w: e.offsetWidth })); } p.e.classList.toggle('got', !!flight?.found.has(m.id)); p.e.style.transform = `translate(${(m.sx + 16).toFixed(1)}px,${(m.sy - 9).toFixed(1)}px)`; p.e.classList.add('in'); } for (const [id, p] of pool) if (!on.has(id)) p.e.classList.remove('in');
  };
  const spot = (id: string | null) => { const e = id ? live.entities.get(id) : null; world.selected = null; if (!e) { app.here?.set(null); if (!app.sel) fleet.selected = null; return; } if (app.sel) return; if (fleet.tracks.has(e.id)) { app.here?.set(null); fleet.selected = e.id; return; } fleet.selected = null; const [x, z] = xz(e); app.here?.set({ id: 'spot' + e.id, name: e.label, color: layerOfEntity(e)?.color ?? '#e9c98c', x, z }); };
  const S: Stage = { live, xz, go: (id) => { app.select({ t: 'entity', id }); app.goThere(); }, ride: (id) => { app.select({ t: 'entity', id }); const t = fleet.tracks.get(id); if (t) en.rig.flyTo({ x: t.x, z: t.z, dist: 700, tilt: 34 }, 2.2); setTimeout(() => { if (app.sel?.t === 'entity' && app.sel.id === id) app.ride(); }, 2300); }, spot,
    onScreen: (id) => { const e = live.entities.get(id); if (!e) return false; const [x, z] = xz(e), q = px(x, Math.max(0, en.city.height(x, z)), z); return !!q && q[0] > (wide ? 520 : 40) && q[0] < canvas.clientWidth - 120 && q[1] > 130 && q[1] < (wide ? canvas.clientHeight - 130 : canvas.clientHeight * 0.42); },
    fly, spin: () => { app.select(null); app.close(); en.rig.flyTo({ x: -270, z: 720, dist: wide ? 1400 : 2000, tilt: 21, az: 34 }, 3); setTimeout(() => { en.rig.drift = 5; app.say('Right-drag, or two fingers, to turn it yourself'); }, 3100); }, walk: () => { const t = app.firstTour(); if (t) app.tour(t, 0); }, layer: (id) => { const l = LAYERS.find((l) => l.id === id); if (l && !l.on) { l.on = true; world.invalidate(); } }, touched: (f) => touch.push(f), home: () => {} };
  canvas.addEventListener('pointerdown', () => { for (const f of touch.splice(0)) f(); }); canvas.addEventListener('wheel', () => { for (const f of touch.splice(0)) f(); }, { passive: true });
  en.onFrame.push((dt) => { if (flight) step(dt); names(); }); let show: Show; return { open: () => (show = new Show(S, ui)), fly, get flight() { return flight; } };
}

import * as THREE from 'three';
import type { Engine } from '../engine/engine.ts';
import { h } from '../ui/dom.ts';

export interface Spot { id: string; name: string; color: string; x: number; z: number }
/** "It is here": a pulsing ring on the ground and a name flag over whatever is selected. When the spot is out of view the flag waits at the edge and points to it. */
export class Here {
  el = h('button', { class: 'here', hidden: true, onclick: () => this.go?.() }, h('i'), h('span')) as HTMLButtonElement; go: (() => void) | null = null;
  private ring: THREE.Mesh; private m: THREE.ShaderMaterial; private at: Spot | null = null; private k = 0; private t = 0; private w = 0;
  constructor(private en: Engine) {
    this.m = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: { c: { value: new THREE.Color() }, t: { value: 0 }, k: { value: 0 } },
      vertexShader: 'varying vec2 v; void main(){ v=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'precision highp float; varying vec2 v; uniform vec3 c; uniform float t,k; float band(float d,float r,float w){ float a=fwidth(d); return smoothstep(r-w-a,r-w,d)*(1.-smoothstep(r,r+a,d)); } void main(){ float d=length(v); if(d>1.) discard; float a=band(d,.34,.07)+(1.-smoothstep(.0,.34,d))*.34; for(int i=0;i<2;i++){ float p=fract(t*.45+float(i)*.5); a+=band(d,.34+.64*p,.035)*(1.-p)*.95; } gl_FragColor=vec4(mix(c,vec3(1.),.12),min(a,1.)*k); }' });
    const g = new THREE.PlaneGeometry(2, 2); g.rotateX(-Math.PI / 2); this.ring = new THREE.Mesh(g, this.m); this.ring.frustumCulled = false; this.ring.renderOrder = 58; this.ring.visible = false; en.scene.add(this.ring);
  }
  set(s: Spot | null) {
    if (s && this.at?.id !== s.id) { this.k = 0; this.t = 0; this.w = 0; this.el.querySelector('span')!.textContent = s.name; this.el.style.setProperty('--c', s.color); this.el.setAttribute('aria-label', `${s.name}: show on the map`); }
    this.at = s; if (!s) { this.el.hidden = true; this.ring.visible = false; }
  }
  /** starts the pulse again, so asking to be taken somewhere always shows something */
  ping() { this.t = 0; this.k = 0; this.el.classList.remove('ping'); void this.el.offsetWidth; this.el.classList.add('ping'); }
  update(dt: number) {
    const s = this.at; if (!s) return; this.k = Math.min(1, this.k + dt * 3); this.t += dt; const { canvas, rig, mpp } = this.en, W = canvas.clientWidth, H = canvas.clientHeight, y = Math.max(0, this.en.city.height(s.x, s.z));
    const r = Math.max(24, 105 * mpp); this.ring.visible = true; this.ring.position.set(s.x, y + 1.5, s.z); this.ring.scale.set(r, 1, r); this.ring.updateMatrix(); this.ring.updateMatrixWorld(true); this.m.uniforms.c.value.set(s.color); this.m.uniforms.t.value = this.t; this.m.uniforms.k.value = this.k;
    const v = new THREE.Vector3(s.x, y, s.z).applyMatrix4(rig.cam.matrixWorldInverse), behind = v.z > 0; v.applyMatrix4(rig.cam.projectionMatrix); let x = ((v.x + 1) / 2) * W, q = ((1 - v.y) / 2) * H; if (behind) { x = W - x; q = H + Math.abs(q); }
    this.el.hidden = false; this.w ||= this.el.offsetWidth; const half = this.w / 2 + 14, X = Math.min(W - half, Math.max(half, x)), Y = Math.min(W <= 760 ? H * 0.44 : H - 60, Math.max(W <= 760 ? 200 : 140, q)), off = behind || x < 0 || x > W || q < 40 || q > H;
    this.el.classList.toggle('off', off); this.el.style.opacity = String(this.k); if (off) this.el.style.setProperty('--a', `${(Math.atan2(q - Y, x - X) * 180) / Math.PI - 90}deg`);
    this.el.style.transform = `translate(${(off ? X : x).toFixed(1)}px,${(off ? Y : q - 46).toFixed(1)}px) translate(-50%,-100%)`;
  }
}

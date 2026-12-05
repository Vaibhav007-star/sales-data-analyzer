import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const DEFAULT_CAMERA_POS = new THREE.Vector3(24, 22, 30);
const DEFAULT_TARGET = new THREE.Vector3(0, 2, 0);

function makeTextSprite(text, color = "#cbd5e1") {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.font = "600 22px Inter, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = color;
  ctx.fillText(text, canvas.width / 2, canvas.height / 2);

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(5.4, 1.35, 1);
  return sprite;
}

export class SalesMatrix3D {
  constructor(containerEl, tooltipEl, onSelectCell, onAutoRotateChange = null) {
    this.container = containerEl;
    this.tooltipEl = tooltipEl;
    this.onSelectCell = onSelectCell;
    this.onAutoRotateChange = onAutoRotateChange;

    this.motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    this.reducedMotion = this.motionQuery.matches;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0f172a);

    const w = containerEl.clientWidth || 640;
    const h = containerEl.clientHeight || 360;
    this.camera = new THREE.PerspectiveCamera(42, w / h, 0.5, 250);
    this.camera.position.copy(DEFAULT_CAMERA_POS);

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    containerEl.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.copy(DEFAULT_TARGET);
    this.controls.enableDamping = !this.reducedMotion;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 16;
    this.controls.maxDistance = 68;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.06;
    this.controls.autoRotate = !this.reducedMotion;
    this.controls.autoRotateSpeed = 0.6;

    this.barsGroup = new THREE.Group();
    this.scene.add(this.barsGroup);

    this.labelsGroup = new THREE.Group();
    this.scene.add(this.labelsGroup);

    this.pickableMeshes = [];
    this.selectedIndex = -1;
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.pointerDownPos = null;

    this.scene.add(new THREE.AmbientLight(0xf1f5f9, 0.95));
    const dir = new THREE.DirectionalLight(0xffffff, 1.15);
    dir.position.set(20, 40, 25);
    this.scene.add(dir);

    const grid = new THREE.GridHelper(32, 8, 0x334155, 0x1e293b);
    this.scene.add(grid);

    this._bindEvents();
    this._observeResize();
    this._animate();
  }

  _updateAxisLabels(regions, categories) {
    while (this.labelsGroup.children.length > 0) {
      const s = this.labelsGroup.children[0];
      this.labelsGroup.remove(s);
      if (s.material?.map) s.material.map.dispose();
      if (s.material) s.material.dispose();
    }

    const catOffset = ((categories.length - 1) * 5.5) / 2;
    const regOffset = ((regions.length - 1) * 5.0) / 2;

    categories.forEach((cat, cIdx) => {
      const sprite = makeTextSprite(cat, "#94a3b8");
      sprite.position.set(-catOffset + cIdx * 5.5, 0.4, regOffset + 4.5);
      this.labelsGroup.add(sprite);
    });
    regions.forEach((reg, rIdx) => {
      const sprite = makeTextSprite(reg, "#cbd5e1");
      sprite.position.set(-catOffset - 5.2, 0.4, -regOffset + rIdx * 5.0);
      this.labelsGroup.add(sprite);
    });
  }

  setCells(cells, highlightedRegion = "") {
    while (this.barsGroup.children.length > 0) {
      const c = this.barsGroup.children[0];
      this.barsGroup.remove(c);
      if (c.geometry) c.geometry.dispose();
      if (c.material) c.material.dispose();
    }
    this.pickableMeshes = [];
    this.selectedIndex = -1;

    const regions = [...new Set(cells.map((c) => c.region))].sort();
    const categories = [...new Set(cells.map((c) => c.category))].sort();
    this._updateAxisLabels(regions, categories);

    const catOffset = ((categories.length - 1) * 5.5) / 2;
    const regOffset = ((regions.length - 1) * 5.0) / 2;
    const maxRev = Math.max(1, ...cells.map((c) => c.revenue));

    cells.forEach((cell) => {
      const rIdx = Math.max(0, regions.indexOf(cell.region));
      const cIdx = Math.max(0, categories.indexOf(cell.category));
      const x = -catOffset + cIdx * 5.5;
      const z = -regOffset + rIdx * 5.0;
      const height = 1.2 + (cell.revenue / maxRev) * 14.0;

      const color = cell.margin_pct >= 25 ? 0x14b8a6 : cell.margin_pct >= 15 ? 0x3b82f6 : 0xf59e0b;
      const dimmed = Boolean(highlightedRegion && cell.region !== highlightedRegion);
      const geo = new THREE.BoxGeometry(3.1, height, 3.1);
      const mat = new THREE.MeshStandardMaterial({
        color,
        roughness: 0.32,
        metalness: 0.08,
        transparent: dimmed,
        opacity: dimmed ? 0.3 : 1.0,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, height / 2, z);
      mesh.userData = { cell, baseColor: color };
      this.barsGroup.add(mesh);
      this.pickableMeshes.push(mesh);
    });
  }

  setAutoRotate(enabled) {
    this.controls.autoRotate = enabled && !this.reducedMotion;
  }

  resetCamera() {
    this.camera.position.copy(DEFAULT_CAMERA_POS);
    this.controls.target.copy(DEFAULT_TARGET);
    this.controls.update();
  }

  zoomBy(factor) {
    const offset = this.camera.position.clone().sub(this.controls.target);
    const nextLen = THREE.MathUtils.clamp(offset.length() * factor, this.controls.minDistance, this.controls.maxDistance);
    offset.setLength(nextLen);
    this.camera.position.copy(this.controls.target).add(offset);
    this.controls.update();
  }

  stepSelection(delta) {
    if (!this.pickableMeshes.length) return;
    if (this.selectedIndex < 0) {
      this.selectedIndex = delta >= 0 ? 0 : this.pickableMeshes.length - 1;
    } else {
      this.selectedIndex = (this.selectedIndex + delta + this.pickableMeshes.length) % this.pickableMeshes.length;
    }
    this._highlightMesh(this.selectedIndex);
    const cell = this.pickableMeshes[this.selectedIndex].userData.cell;
    this.onSelectCell?.(cell);
  }

  _highlightMesh(index) {
    this.pickableMeshes.forEach((m, i) => {
      m.material.emissive.setHex(i === index ? 0x1e293b : 0x000000);
      m.material.emissiveIntensity = i === index ? 0.65 : 0;
    });
  }

  _renderTooltip(cell, left, top) {
    this.tooltipEl.replaceChildren();
    const title = document.createElement("strong");
    title.textContent = `${cell.region} · ${cell.category}`;
    const br = document.createElement("br");
    const stats = document.createElement("span");
    stats.textContent = `Sales: $${cell.revenue_k}K · Margin: ${cell.margin_pct}%`;
    this.tooltipEl.append(title, br, stats);
    this.tooltipEl.style.left = `${left}px`;
    this.tooltipEl.style.top = `${top}px`;
    this.tooltipEl.classList.remove("hidden");
  }

  _pickAtClientXY(clientX, clientY) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    return { hits: this.raycaster.intersectObjects(this.pickableMeshes, false), rect };
  }

  _bindEvents() {
    const dom = this.renderer.domElement;

    this.controls.addEventListener("start", () => {
      if (this.controls.autoRotate) {
        this.controls.autoRotate = false;
        this.onAutoRotateChange?.(false);
      }
    });

    this.motionQuery.addEventListener("change", (e) => {
      this.reducedMotion = e.matches;
      this.controls.enableDamping = !this.reducedMotion;
      if (this.reducedMotion) {
        this.controls.autoRotate = false;
        this.onAutoRotateChange?.(false);
      }
    });

    dom.addEventListener("pointermove", (e) => {
      const { hits, rect } = this._pickAtClientXY(e.clientX, e.clientY);
      if (hits.length > 0) {
        const c = hits[0].object.userData.cell;
        dom.style.cursor = "pointer";
        this._renderTooltip(c, e.clientX - rect.left + 12, e.clientY - rect.top - 12);
      } else {
        dom.style.cursor = "grab";
        this.tooltipEl.classList.add("hidden");
      }
    });

    dom.addEventListener("pointerleave", () => {
      this.tooltipEl.classList.add("hidden");
    });

    dom.addEventListener("pointerdown", (e) => {
      this.pointerDownPos = { x: e.clientX, y: e.clientY };
    });

    dom.addEventListener("pointerup", (e) => {
      if (!this.pointerDownPos) return;
      const dist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
      this.pointerDownPos = null;
      if (dist >= 6) return;

      const { hits } = this._pickAtClientXY(e.clientX, e.clientY);
      if (hits.length > 0) {
        const idx = this.pickableMeshes.indexOf(hits[0].object);
        this.selectedIndex = idx;
        this._highlightMesh(idx);
        this.onSelectCell?.(hits[0].object.userData.cell);
      }
    });

    this.container.addEventListener("keydown", (e) => {
      if (e.key === "ArrowRight" || e.key === "ArrowDown") {
        e.preventDefault();
        this.stepSelection(1);
      } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
        e.preventDefault();
        this.stepSelection(-1);
      }
    });
  }

  _observeResize() {
    if (typeof ResizeObserver === "undefined") return;
    this.resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          this.camera.aspect = width / height;
          this.camera.updateProjectionMatrix();
          this.renderer.setSize(width, height);
        }
      }
    });
    this.resizeObserver.observe(this.container);
  }

  _animate() {
    requestAnimationFrame(() => this._animate());
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }
}

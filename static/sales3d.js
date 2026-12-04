import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const REGIONS = ["North", "South", "East", "West"];
const CATEGORIES = ["Cloud & SaaS", "Electronics", "Office Tech", "Furniture", "Accessories"];

export class SalesMatrix3D {
  constructor(containerEl, tooltipEl, onSelectCell) {
    this.container = containerEl;
    this.tooltipEl = tooltipEl;
    this.onSelectCell = onSelectCell;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x07110d);

    const w = containerEl.clientWidth || 640;
    const h = containerEl.clientHeight || 320;
    this.camera = new THREE.PerspectiveCamera(42, w / h, 0.5, 250);
    this.camera.position.set(28, 24, 34);

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    containerEl.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 0.7;

    this.barsGroup = new THREE.Group();
    this.scene.add(this.barsGroup);

    this.pickableMeshes = [];
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();

    this.scene.add(new THREE.AmbientLight(0xe2ece7, 0.9));
    const dir = new THREE.DirectionalLight(0xffffff, 1.15);
    dir.position.set(20, 40, 25);
    this.scene.add(dir);

    const grid = new THREE.GridHelper(32, 8, 0x2c5545, 0x152e24);
    this.scene.add(grid);

    this._bindEvents();
    this._animate();
  }

  setCells(cells) {
    while (this.barsGroup.children.length > 0) {
      const c = this.barsGroup.children[0];
      this.barsGroup.remove(c);
      if (c.geometry) c.geometry.dispose();
      if (c.material) c.material.dispose();
    }
    this.pickableMeshes = [];

    const maxRev = Math.max(1, ...cells.map((c) => c.revenue));

    cells.forEach((cell) => {
      const rIdx = Math.max(0, REGIONS.indexOf(cell.region));
      const cIdx = Math.max(0, CATEGORIES.indexOf(cell.category));
      const x = -10 + cIdx * 5;
      const z = -7.5 + rIdx * 5;
      const height = 1.2 + (cell.revenue / maxRev) * 14.0;

      const color = cell.margin_pct >= 25 ? 0x10b981 : cell.margin_pct >= 15 ? 0xc86d32 : 0xf59e0b;
      const geo = new THREE.BoxGeometry(3.2, height, 3.2);
      const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.3, metalness: 0.1 });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, height / 2, z);
      mesh.userData = { cell };
      this.barsGroup.add(mesh);
      this.pickableMeshes.push(mesh);
    });
  }

  setAutoRotate(enabled) {
    this.controls.autoRotate = enabled;
  }

  _bindEvents() {
    const dom = this.renderer.domElement;
    dom.addEventListener("pointermove", (e) => {
      const rect = dom.getBoundingClientRect();
      this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      this.raycaster.setFromCamera(this.pointer, this.camera);
      const hits = this.raycaster.intersectObjects(this.pickableMeshes, false);
      if (hits.length > 0) {
        const c = hits[0].object.userData.cell;
        dom.style.cursor = "pointer";
        this.tooltipEl.innerHTML = `<b>${c.region} · ${c.category}</b><br/>Rev: <b>$${c.revenue_k}K</b> · Margin: <b>${c.margin_pct}%</b>`;
        this.tooltipEl.style.left = `${e.clientX - rect.left + 10}px`;
        this.tooltipEl.style.top = `${e.clientY - rect.top - 10}px`;
        this.tooltipEl.classList.remove("hidden");
      } else {
        dom.style.cursor = "grab";
        this.tooltipEl.classList.add("hidden");
      }
    });

    dom.addEventListener("click", () => {
      this.raycaster.setFromCamera(this.pointer, this.camera);
      const hits = this.raycaster.intersectObjects(this.pickableMeshes, false);
      if (hits.length > 0 && this.onSelectCell) {
        this.onSelectCell(hits[0].object.userData.cell);
      }
    });

    window.addEventListener("resize", () => {
      const w = this.container.clientWidth || 640;
      const h = this.container.clientHeight || 320;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    });
  }

  _animate() {
    requestAnimationFrame(() => this._animate());
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }
}

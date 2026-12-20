import * as THREE from 'three';
import { SelectionOutline } from './selection-outline.js';

const transformPanels = ['move', 'rotate', 'scale'];

function stageBackground() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(114,114,0,114,114,180);
  gradient.addColorStop(0,'#3f5166');
  gradient.addColorStop(1,'#1d2837');
  ctx.fillStyle = gradient;
  ctx.fillRect(0,0,256,256);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// Short line segments avoid losing an entire grid axis when one endpoint
// crosses the camera plane with a logarithmic depth buffer.
function stageGrid() {
  const vertices = [];
  for (let i=-50; i<=50; i++) for (let j=-50; j<50; j+=5) {
    vertices.push(i,0,j, i,0,j+5, j,0,i, j+5,0,i);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  return new THREE.LineSegments(geometry,new THREE.LineBasicMaterial({
    color:0x8498ac, transparent:true, opacity:0.23
  }));
}

export class PhoneViewport {
  constructor(runtime) {
    this.runtime = runtime;
    this.marker = {position:new THREE.Vector3(),visible:false};
    this.hydrated = new Set();
    this.outline = new SelectionOutline();
    runtime.scene.add(this.outline);
    const canvas = runtime.renderer.domElement;
    // OrbitControls and TransformControls receive the same pointer stream.
    // Hand a two-finger gesture to OrbitControls before either control sees it.
    canvas.addEventListener('pointerdown', event => {
      if (!this.active || event.isPrimary) return;
      this.cancel();
      runtime.transform.enabled = false;
    }, true);
    canvas.addEventListener('pointerup', event => {
      if (this.tap && !this.moved(event)) runtime.pick(event);
      this.tap = null;
    });
    canvas.addEventListener('pointercancel', () => this.cancel());
    if (typeof ResizeObserver !== 'undefined') {
      this.observer = new ResizeObserver(() => {
        if (document.body.classList.contains('cm-phone')) runtime.resize();
      });
      this.observer.observe(runtime.container);
    }
    runtime.store.subscribe(event => this.onEvent(event));
  }

  cancel() {
    this.tap = null;
    if (this.active && this.runtime.transform.dragging) this.runtime.transform.pointerUp(null);
  }

  down(event) {
    if (!event.isPrimary) {
      this.runtime.transform.enabled = this.interactive;
      return;
    }
    this.tap = event.button === 0 ? event : null;
  }

  moved(event) {
    return event.pointerId !== this.tap.pointerId ||
      Math.hypot(event.clientX - this.tap.clientX, event.clientY - this.tap.clientY) >= 7;
  }

  move(event) {
    if (!this.tap) return;
    if (this.moved(event)) this.tap = null;
    // Do not turn normal finger jitter on a handle into a transformation.
    else if (this.runtime.transform.dragging) event.stopImmediatePropagation();
  }

  onEvent(event) {
    const {runtime,hydrated} = this;
    if (event.type === 'projectLoaded') hydrated.clear();
    this.dirty = true;
    if (!this.active) return;
    if (event.type === 'selectionChanged') this.revealPart = !!event.importedElement;
    if (event.type === 'projectLoaded') runtime.focusScene();
    if (event.type === 'objectCreated' && runtime.store.getObject(event.objectId)?.type.startsWith('primitive.')) runtime.focusSelection();
    // Undo, material changes and other rebuilds also hydrate assets. Keep
    // the user's camera in those cases, only frame a newly imported model.
    if (event.type === 'externalAssetReady' && !hydrated.has(event.objectId)) {
      hydrated.add(event.objectId);
      const selected = runtime.store.selection.activeObjectId;
      if (selected === event.objectId) runtime.focusSelection();
      else if (!selected) runtime.focusScene();
    }
  }

  selectedNode() {
    const {store,objectMap} = this.runtime;
    const {activeObjectId,importedElement} = store.selection;
    const root = objectMap.get(activeObjectId);
    if (!root || importedElement?.rootObjectId !== activeObjectId) return root;
    // The transform target may be a virtual pivot, never use it for bounds.
    let match;
    root.traverse(child => {
      if (child.userData.cm3dImportedElement?.sourceKey === importedElement.sourceKey) match = child;
    });
    return match;
  }

  resize(w,h) {
    const {scene,transform,camera,orbit} = this.runtime;
    const isPhone = document.body.classList.contains('cm-phone');
    if (!isPhone && !this.active) return;
    this.dirty = true;
    if (!this.background) {
      this.background = stageBackground();
      this.grid = stageGrid();
      if (!this.runtime.modelRoot.children.length) {
        camera.position.set(2.7,3.55,6.2);
        orbit.update();
      }
    }
    if (this.active !== isPhone) {
      if (isPhone) this.desktop = {grid:this.runtime.grid,background:scene.background};
      const current = this.runtime.grid;
      const next = isPhone ? this.grid : this.desktop.grid;
      next.visible = current.visible;
      next.scale.copy(current.scale);
      scene.remove(current);
      scene.add(next);
      this.runtime.grid = next;
      scene.background = isPhone ? this.background : this.desktop.background;
      this.active = isPhone;
    }
    if (!isPhone) {
      this.marker.visible = false;
      if (this.axes) this.axes.visible = true;
      transform.getHelper().visible = Boolean(transform.object);
      transform.enabled = true;
      transform.setSize(1);
      this.runtime.applyToolSettings();
      this.frame = null;
      this.tap = null;
      return;
    }
    this.panel = document.body.dataset.phonePanel;
    this.interactive = transformPanels.includes(this.panel);
    transform.enabled = this.interactive;
    transform.setMode(this.panel === 'pivot' ? 'translate' : this.runtime.store.toolMode);
    transform.setSize(Math.min(1, 340/h, w*0.86/h));
    // Adapt the last fitted view when the sheet opens, closes or turns.
    // Respect manual pan/zoom/orbit, which must take precedence over auto-fit.
    const frame = this.frame;
    if (frame && frame.aspect !== camera.aspect) {
      if (camera.position.distanceTo(frame.position) < 1e-8 && this.runtime.orbit.target.equals(frame.center)) this.fit(frame.box);
      else this.frame = null;
    }
  }

  update() {
    const {transform,camera,store} = this.runtime;
    if (this.dirty) {
      const node = this.selectedNode();
      let visible = !!node && !store.selection.sketchElement;
      for (let item = node; item && visible; item = item.parent) visible = item.visible;
      this.outline.visible = visible && !['sketch','camera.perspective'].includes(store.getObject(store.selection.activeObjectId)?.type);
      if (this.outline.visible) {
        node.updateWorldMatrix(true,true);
        const bounds = this.outline.box.setFromObject(node);
        this.outline.visible = !bounds.isEmpty();
        // Selection arrows can point outside a previously zoomed-in view.
        // Preserve the camera if even a portion of the next part is in view.
        if (this.active && this.outline.visible && this.revealPart) {
          camera.updateMatrixWorld();
          const matrix = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
          if (!new THREE.Frustum().setFromProjectionMatrix(matrix).intersectsBox(bounds)) this.runtime.focusSelection();
        }
      }
      this.outline.node = this.outline.visible ? node : null;
      this.revealPart = false;
      this.axes ??= this.runtime.scene.children.find(item => item.userData.cm3dViewportReference);
      if (this.active && this.axes) this.axes.visible = !this.outline.visible;
    }
    this.outline.update(this.runtime, this.dirty);
    this.dirty = false;
    this.pivotDrag?.update();
    if (this.active) transform.getHelper().visible = !!transform.object && this.interactive;
  }

  fit(box) {
    const {camera,orbit} = this.runtime;
    const center = box.getCenter(new THREE.Vector3());
    const direction = camera.position.clone().sub(orbit.target).normalize();
    const inverse = camera.quaternion.clone().invert();
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.getEffectiveFOV()/2));
    const corner = new THREE.Vector3();
    let distance = 1e-6;
    // Each corner must fit both the horizontal and vertical frustum. Include
    // its signed depth so the front of a long object cannot clip the edges.
    for (const x of [box.min.x,box.max.x]) for (const y of [box.min.y,box.max.y]) for (const z of [box.min.z,box.max.z]) {
      corner.set(x,y,z).sub(center).applyQuaternion(inverse);
      distance = Math.max(distance, corner.z + Math.max(1.22*Math.abs(corner.x)/camera.aspect,1.42*Math.abs(corner.y))/tan);
    }
    orbit.target.copy(center);
    camera.position.copy(center).addScaledVector(direction,distance);
    orbit.update();
    camera.updateMatrixWorld();
    this.frame = {box,center,position:camera.position.clone(),aspect:camera.aspect};
  }
}

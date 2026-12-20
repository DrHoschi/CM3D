import { installPivotDrag } from './pivot-drag.js';
import { Box3, Euler, MathUtils, Matrix4, Object3D, Quaternion, Vector3 } from 'three';

const axes = ['x', 'y', 'z'];
const vector = ({x,y,z}) => ({x,y,z});
const offset = (point, scale, rotation) => point.clone().multiply(scale).applyQuaternion(rotation);

// Bounds in the selected node's own axes, including nested groups.
function bounds(node) {
  const box = new Box3();
  function visit(child, matrix) {
    if (child.userData.cm3dSketchPlane || child.userData.cm3dSketchPreview) return;
    if (child.geometry) {
      if (!child.geometry.boundingBox) child.geometry.computeBoundingBox();
      if (child.geometry.boundingBox) box.union(child.geometry.boundingBox.clone().applyMatrix4(matrix));
    }
    for (const sub of child.children) {
      if (sub.matrixAutoUpdate) sub.updateMatrix();
      visit(sub, matrix.clone().multiply(sub.matrix));
    }
  }
  visit(node, new Matrix4());
  return box;
}

export function installPartEditor(store, runtime, ui, imported) {
  // A virtual handle in the same parent space keeps GLTF node paths and exports intact.
  const handle = new Object3D();
  const fields = ui.fields;
  const reset = ui.q('#part-origin');
  const whole = ui.q('#part-whole');
  const current = () => {
    const s = store.selection.importedElement;
    if (!s || s.rootObjectId !== store.selection.activeObjectId) return null;
    const root = store.getObject(s.rootObjectId);
    const node = imported.runtimeNode(s.rootObjectId, s.sourceKey);
    if (!root || !node) return null;
    const saved = root.data?.importedOverrides?.pivots?.[s.sourceKey];
    const point = new Vector3();
    if (saved && axes.every(k => Number.isFinite(saved[k]))) point.copy(saved);
    return {root, node, key:s.sourceKey, point, locked:store.isObjectLocked(s.rootObjectId)};
  };

  function target(node) {
    const part = current();
    if (!part || part.node !== node || part.locked) return null;
    if (!part.point.lengthSq()) return node;
    handle.parent = node.parent;
    handle.userData.cm3dObjectId = part.root.objectId;
    handle.position.copy(node.position).add(offset(part.point, node.scale, node.quaternion));
    handle.quaternion.copy(node.quaternion);
    handle.scale.copy(node.scale);
    handle.updateWorldMatrix(true, false);
    return handle;
  }

  function applyHandle(node) {
    const part = current();
    if (!part || part.node !== node || part.locked || runtime.transform.object !== handle) return false;
    node.quaternion.copy(handle.quaternion);
    node.scale.copy(handle.scale);
    node.position.copy(handle.position).sub(offset(part.point, node.scale, node.quaternion));
    node.updateMatrix();
    node.updateWorldMatrix(true, true);
    return true;
  }

  // Imported subnodes use a virtual handle. On a native object the node
  // itself is the handle, so bounds start at the current pivot, not at zero.
  function supportsPivot(root) {
    return !!root && (root.type.startsWith('primitive.') ||
      ['group','assembly','external.gltf','external.interchange'].includes(root.type));
  }
  function frame() {
    const part = current();
    if (part) return part.locked ? null : {...part, base:new Vector3()};
    const id = store.selection.activeObjectId;
    const root = store.getObject(id), node = runtime.objectMap.get(id);
    if (!node || !supportsPivot(root) || store.selection.importedElement || store.isObjectLocked(id)) return null;
    const point = new Vector3().copy(root.transform.pivot);
    return {root, node, key:null, point, base:point.clone()};
  }

  function setPoint(mode, axis, value) {
    const selected = frame();
    if (!selected) return;
    const {node, root, key, point, base} = selected;
    const next = point.clone();
    if (mode === 'drag') next.copy(value);
    else if (mode === 'custom') next[axis] = ui.toMeters(value);
    else if (mode === 'origin') next.set(0,0,0);
    else {
      const box = bounds(node);
      if (box.isEmpty()) return ui.setStatus('Die Auswahl enthält keine Geometrie.');
      box.getCenter(next);
      if (mode === 'bottom') next.y = box.min.y;
      next.add(base);
    }
    if (!axes.every(k=>Number.isFinite(next[k])) || point.distanceToSquared(next)<1e-24) return;
    if (!key) {
      store.setPivot(root.objectId,vector(next),{keepGeometry:true});
      ui.setStatus('Drehpunkt gesetzt');
      return;
    }
    const before = store.snapshot();
    const data = root.data;
    const overrides = data.importedOverrides ??= {};
    const pivots = overrides.pivots ??= {};
    if (next.lengthSq()) pivots[key] = vector(next);
    else delete pivots[key];
    if (!Object.keys(pivots).length) delete overrides.pivots;
    if (!Object.keys(overrides).length) delete data.importedOverrides;
    store.touch();
    store.pushHistory(before, 'Drehpunkt am Bauteil ändern');
    runtime.syncSelection();
    ui.render();
    ui.setStatus('Drehpunkt geändert · Bauteil bleibt an seinem Platz');
  }

  function pose(node, point) {
    node.updateWorldMatrix(true,false);
    const world = store.coordinateSpace === 'world';
    const position = node.position.clone().add(offset(point,node.scale,node.quaternion));
    if (world) node.parent.localToWorld(position);
    const parentQ = world ? node.parent.getWorldQuaternion(new Quaternion()) : new Quaternion();
    const rotation = new Euler().setFromQuaternion(parentQ.clone().multiply(node.quaternion),'XYZ');
    return {position, rotation, parentQ, world};
  }

  function edit(group, axis, value, proportional = false) {
    const part = current();
    if (!part || part.locked) return;
    if (!Number.isFinite(value) || (group === 's' && Math.abs(value) < 1e-9)) {
      ui.renderInspector();
      return ui.setStatus('Gültigen Wert eingeben · Skalierung darf nicht null sein');
    }
    if (group === 'pv') return setPoint('custom', axis, value);
    const {node, point, root, key} = part;
    const {position, rotation, parentQ, world} = pose(node, point);
    const before = store.snapshot();
    if (group === 'p') position[axis] = ui.toMeters(value);
    if (group === 'r') {
      rotation[axis] = MathUtils.degToRad(value);
      node.quaternion.setFromEuler(rotation).premultiply(parentQ.invert()).normalize();
    }
    if (group === 's') {
      if (proportional) node.scale.multiplyScalar(value / node.scale[axis]);
      else node.scale[axis] = value;
    }
    if (world) node.parent.worldToLocal(position);
    node.position.copy(position).sub(offset(point,node.scale,node.quaternion));
    node.updateMatrix();
    node.updateWorldMatrix(true,true);
    const overrides = root.data.importedOverrides ??= {};
    (overrides.transform ??= {})[key] = imported.localTransform(node);
    store.touch();
    store.pushHistory(before, 'Bauteil transformieren');
    runtime.syncSelection();
    store.emit('importedTransformChanged',{rootObjectId:root.objectId,sourceKey:key,transform:overrides.transform[key]});
    ui.render();
  }

  for (const group of ['pv','p','r','s']) for (const axis of axes) {
    const field = fields[group+axis];
    field.addEventListener('change', event => {
      if (group==='pv' && supportsPivot(store.getObject(store.selection.activeObjectId))) {
        event.stopImmediatePropagation();
        return setPoint('custom',axis,field.valueAsNumber);
      }
      if (!store.selection.importedElement) return;
      event.stopImmediatePropagation();
      edit(group, axis, field.valueAsNumber);
    },true);
  }
  for (const mode of ['center','bottom']) {
    ui.q('#pivot-'+mode).addEventListener('click', event => {
      if (!supportsPivot(store.getObject(store.selection.activeObjectId))) return;
      event.stopImmediatePropagation();
      setPoint(mode);
    },true);
  }
  reset.onclick = () => setPoint('origin');
  whole.onclick = () => store.select(store.selection.activeObjectId);

  const baseRender = ui.renderInspector.bind(ui);
  ui.renderInspector = () => {
    baseRender();
    const part = current();
    whole.hidden = !part;
    reset.hidden = !supportsPivot(store.getObject(store.selection.activeObjectId));
    ui.q('#pivot-drag-options').hidden = reset.hidden;
    if (!part) return;
    const {node,point,locked} = part;
    const {position,rotation,world} = pose(node,point);
    const space = world ? 'Welt' : 'Lokal';
    ui.q('#position-legend').textContent = 'Drehpunkt · '+space+' ('+ui.unit()+')';
    ui.q('#rotation-legend').textContent = 'Drehung · '+space+' (°)';
    ui.q('#pivot-legend').textContent = 'Drehpunkt am Bauteil · lokal ('+ui.unit()+')';
    for (const axis of axes) {
      fields['pv'+axis].value = ui.fromMeters(point[axis]);
      fields['p'+axis].value = ui.fromMeters(position[axis]);
      fields['r'+axis].value = Number(MathUtils.radToDeg(rotation[axis]).toFixed(8));
      fields['s'+axis].value = Number(node.scale[axis].toPrecision(12));
    }
    fields.name.disabled = ui.parentSelect.disabled = ui.q('#apply-parent').disabled = true;
    whole.disabled = false;
    if (!locked) imported.renderImportedMaterial(store.selection.importedElement);
  };
  const sync = runtime.syncSelection.bind(runtime);
  runtime.syncSelection = () => {
    sync();
    if (store.selection.importedElement && !runtime.sketchInput.enabled) imported.syncImportedTransformSelection();
  };
  const drag = installPivotDrag(runtime,ui,{frame,bounds,setPoint});
  ui.partEditor = {target,applyHandle,edit,setPoint,supportsPivot,drag};
}

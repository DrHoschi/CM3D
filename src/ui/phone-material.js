import { createPbrPanel } from './pbr-panel.js?v=3.4.4';
import { createAlignmentEditor } from './texture-alignment.js?v=3.4.4';
import { createLocalMaterialVariant, materialBindingForObject, textureAssetForMaterial } from '../application/material.js';

const control = id => document.getElementById('material-' + id);

// Embedded GLB textures may be ImageBitmaps with no usable file URL.
// Copy only a thumbnail, keeping the source texture and its UV settings intact.
function drawPreview(canvas, image, fallbackColor) {
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = fallbackColor;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (!image?.width || !image?.height || image.data) return;
  const side = Math.min(image.width, image.height);
  ctx.drawImage(image, (image.width-side)/2, (image.height-side)/2, side, side, 0, 0, canvas.width, canvas.height);
}

function textureRow(parent, slot, label, invoke) {
  const row = document.createElement('div');
  row.className = 'pm-row';
  row.innerHTML = `
    <button type="button" class="pm-change" aria-label="${label} ändern">
      <canvas width="96" height="96" aria-hidden="true"></canvas>
      <img alt="" hidden>
      <span>${label}<small></small></span><b>Ändern</b>
    </button>
    <button type="button" class="pm-reset" title="${label} zurücksetzen" aria-label="${label} zurücksetzen">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M4 10a8.3 8.3 0 1 1 1 7M4 4v6h6"/>
      </svg>
    </button>`;
  parent.append(row);
  const canvas = row.querySelector('canvas');
  const img = row.querySelector('img');
  const caption = row.querySelector('small');
  const reset = row.querySelector('.pm-reset');
  row.querySelector('.pm-change').onclick = () => invoke(slot + '-file');
  reset.onclick = () => invoke(slot + '-remove');
  img.onerror = () => { caption.textContent = 'Bild nicht lesbar'; };

  return (asset, original, color, replaced) => {
    row.hidden = !color;
    reset.hidden = !replaced;
    const url = asset?.dataUrl;
    img.hidden = !url;
    canvas.hidden = !!url;
    if (url) {
      if (img.getAttribute('src') !== url) img.src = url;
      caption.textContent = asset.name || 'Eigene Textur';
    } else {
      img.removeAttribute('src');
      drawPreview(canvas, original?.image, color || '#202a39');
      caption.textContent = replaced ? 'Bild fehlt' : original ? 'Original im Modell' : 'Keine Textur';
    }
  };
}

export function createPhoneMaterial(container, store, _runtime, importedStructureUI, ui) {
  container.classList.add('phone-material');
  container.innerHTML = `
    <div class="pm-feedback" role="status"></div>
    <button type="button" data-phone-panel="tree">Teile anzeigen</button>
    <div class="pm-tabs" role="group" aria-label="Material bearbeiten" hidden>
      <button type="button" data-maps-tab="images">Bilder</button>
      <button type="button" data-maps-tab="pbr" title="Rauheit, Metall und Umgebungsschatten">PBR</button>
      <button type="button" data-maps-tab="align">Ausrichten</button>
      <button type="button" data-maps-tab="tiles">Kacheln</button>
    </div>
    <div class="pm-maps"></div>
    <button type="button" class="pm-local">Eigenes Material für dieses Teil</button>
    <button type="button" data-phone-panel="inspector" data-phone-material-detail>Weitere Materialeinstellungen</button>`;
  const message = container.querySelector('.pm-feedback');
  const tree = container.querySelector('[data-phone-panel="tree"]');
  const maps = container.querySelector('.pm-maps');
  const local = container.querySelector('.pm-local');
  const inspector = container.querySelector('[data-phone-material-detail]');
  const tabs=container.querySelector('.pm-tabs');
  const editor=createAlignmentEditor(store,importedStructureUI,text=>ui.setStatus(text));
  const surface=createPbrPanel(store,importedStructureUI,text=>ui.setStatus(text));
  const pbrTab=tabs.querySelector('[data-maps-tab=pbr]');
  const desktop=document.querySelector('#material-fields');
  let tab='images';
  for (const button of tabs.children) button.onclick=()=>{
    tab=button.dataset.mapsTab;
    refresh(true);
    container.parentElement.scrollTop=0;
  };
  function invoke(action) {
    const selection = store.selection;
    if (selection.selectedObjectIds.some(item => store.isObjectLocked(item))) return;
    if (!selection.importedElement) {
      // The inspector can preview an unassigned material. Target the one on the object.
      const id = materialBindingForObject(store, selection.activeObjectId)?.materialId;
      const select = control('select');
      if (!id) return;
      if (select.value !== id) {
        select.value = id;
        select.dispatchEvent(new Event('change'));
      }
    }
    // Keep the file picker in the original tap to preserve iOS user activation.
    control(action)?.click();
  }
  const base = textureRow(maps, 'texture', 'Basisfarbe', invoke);
  const normal = textureRow(maps, 'normal-map', 'Normal Map', invoke);

  local.onclick = () => {
    const result = createLocalMaterialVariant(store, store.selection.activeObjectId);
    if (!result.ok) alert(result.message);
  };

  function refresh(visible) {
    if (!document.body.classList.contains('cm-phone')) {
      if (editor.panel.parentNode!==desktop) desktop.append(surface.panel,editor.panel);
      surface.refresh(true);
      editor.refresh(true);
      return;
    }
    if (editor.panel.parentNode!==container) {
      container.insertBefore(surface.panel,maps);
      container.insertBefore(editor.panel,maps);
    }
    if (!visible) {editor.refresh(false);surface.refresh(false);return;}
    const { activeObjectId: id, selectedObjectIds, importedElement: part } = store.selection;
    const object = store.getObject(id);
    const locked = selectedObjectIds.some(item => store.isObjectLocked(item));
    const gltf = object?.type === 'external.gltf';
    const node = part && part.rootObjectId === id && importedStructureUI.runtimeNode(id, part.sourceKey);
    const editablePart = node?.isMesh && node.material && !Array.isArray(node.material);
    const needsPart = gltf && !editablePart;
    const needSelection = !object || ['group', 'assembly', 'sketch'].includes(object.type) || needsPart;
    const native = !gltf && !needSelection && selectedObjectIds.length === 1;
    const materialId = native && materialBindingForObject(store, id)?.materialId;
    const material = store.project.materials[materialId];

    tabs.hidden=!editablePart || locked;
    pbrTab.hidden=!importedStructureUI.pbr.supported(node);
    if (!tabs.hidden && pbrTab.hidden && tab==='pbr') tab='images';
    const editing=tab!=='images' && !tabs.hidden;
    for (const button of tabs.children) {
      button.setAttribute('aria-pressed',String(button.dataset.mapsTab===tab));
    }
    surface.refresh(editing && tab==='pbr');
    const reason=editor.refresh(editing && tab!=='pbr',tab);
    tree.hidden = !needSelection;
    inspector.hidden = needSelection || locked;
    maps.hidden = needSelection || locked || (!gltf && !material);
    local.hidden = true;
    message.textContent = '';
    if (editing) {
      maps.hidden=inspector.hidden=true;
      message.textContent=reason || '';
      return;
    }
    if (locked) message.textContent = 'Die Auswahl ist gesperrt.';
    else if (needsPart) message.textContent = 'Wähle ein Einzelteil mit genau einem Material.';
    else if (needSelection) message.textContent = 'Wähle ein Objekt mit einer Oberfläche.';
    else if (!gltf && !native) message.textContent = 'Für einzelne Texturen wähle nur ein Objekt.';
    else if (!gltf && !material) message.textContent = 'Weise zuerst ein Material zu.';
    if (maps.hidden) return;

    if (gltf) {
      const refs = object.data.importedOverrides?.texture?.[part.sourceKey] || {};
      const asset = key => store.project.assets.find(item => item.assetId === refs[key] && item.kind === 'image.texture');
      base(asset('baseColor'), node.material.map, control('color').value, !!refs.baseColor);
      normal(asset('normalMap'), node.material.normalMap, '#8080ff', !!refs.normalMap);
    } else {
      const asset = textureAssetForMaterial(store, materialId);
      base(asset, null, material.properties?.baseColor || '#b8bcc2', !!asset);
      normal(null, null, null, false);
      const shared = Object.keys(store.project.scene.objects).some(other =>
        other !== id && materialBindingForObject(store, other)?.materialId === materialId);
      if (shared) {
        message.textContent = 'Dieses Material wird auch von anderen Objekten verwendet.';
        local.hidden = false;
      }
    }
  }
  return refresh;
}

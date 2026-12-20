// Run in a fresh phone or tablet editor with await import('./tests/v3-highlight.browser.js').
import { Box3, Vector3 } from 'three';

const { runtime, store, gltfInterchange, importedStructureUI } = window.cm3d;
const { camera, renderer, phone, modelRoot } = runtime;
const check = (v, message) => { if (!v) throw Error(message); };
const frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
const asset = await (await fetch('./test-assets/wd-11b/cm3d-test-triangle.gltf')).json();
asset.nodes = [
  { name:'Pair', children:[1,2] },
  { name:'Left', mesh:0, translation:[-1,0,0] },
  { name:'Right', mesh:0, translation:[1,0,0] }
];
const { objectId } = await gltfInterchange.importFiles([new File([JSON.stringify(asset)],'pair.gltf')]);
await gltfInterchange.waitForHydration();
runtime.setFixedView('front');
runtime.focusScene();
await frame();

const { outline } = phone;
const node = name => runtime.objectMap.get(objectId).getObjectByName(name);
const key = name => node(name).userData.cm3dImportedElement.sourceKey;
const select = async name => {
  importedStructureUI.select(objectId, key(name));
  await frame();
  check(outline.node === node(name) && outline.visible, 'Selection follows '+name);
};
// Read the actual GPU mask, not just the tracked node or its bounding box.
function marked(x,y=0.4) {
  const { mask } = outline;
  const p = new Vector3(x,y,0).project(camera);
  const pixel = new Uint8Array(4);
  renderer.readRenderTargetPixels(mask, Math.floor((1+p.x)*mask.width/2),
    Math.floor((1+p.y)*mask.height/2), 1, 1, pixel);
  return pixel[0]>128;
}
const bounds = new Box3().setFromObject(modelRoot);
const material = node('Left').material;
await select('Left');
check(marked(-1) && !marked(1), 'Only selected mesh is marked');
check(!marked(-1.6,1), 'Empty corner inside the bounds stays unmarked');
camera.position.x -= 0.4;
runtime.orbit.target.x -= 0.4;
await frame();
check(marked(-1,0.8) && !marked(-1.4,0.8), 'Mask tracks a pan without a selection change');
camera.position.x += 0.4;
runtime.orbit.target.x += 0.4;
await select('Pair');
check(marked(-1) && marked(1) && !marked(0), 'Both parts of assembly, without filling gap');
check(node('Left').material === material && node('Left').parent === node('Pair'), 'No material or hierarchy edits');
check(bounds.equals(new Box3().setFromObject(modelRoot)), 'Model bounds unchanged');
check(outline.parent === runtime.scene && !runtime.pickables.includes(outline), 'Editor-only helper');
store.setImportedElementVisible(objectId,key('Right'),false);
await frame();
check(marked(-1) && !marked(1), 'Hidden child excluded');
store.setImportedElementVisible(objectId,key('Right'),true);
await select('Right');
const pos = document.getElementById('pos-x');
pos.value = 0;
pos.dispatchEvent(new Event('change', {bubbles:true}));
await frame();
check(marked(0) && !marked(1) && !marked(-1), 'Contour follows motion');
store.undo();
await gltfInterchange.waitForHydration();
await frame();
check(!outline.visible || outline.node === phone.selectedNode(), 'No stale outline after undo');
await select('Right');
check(marked(1) && !marked(0), 'Undo restored geometry');
store.setObjectVisible(objectId,false);
await frame();
check(!outline.visible, 'Hidden parent clears outline');
store.setObjectVisible(objectId,true);
await frame();
check(outline.visible, 'Restoring visibility restores outline');
store.clearSelection();
await frame();
check(!outline.visible && !outline.node, 'Deselect clears outline');
console.log('PASS selection mask, assembly, visibility, move and undo');

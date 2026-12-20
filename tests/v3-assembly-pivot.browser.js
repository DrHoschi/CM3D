// Start with an empty editor at either phone or tablet size.
import { Box3, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
const {store,runtime,gltfInterchange:io,importedStructureUI:parts}=window.cm3d;
const check=(condition,message)=>{if(!condition)throw Error(message);};
const near=(a,b)=>a.distanceTo(b)<1e-6;
const v=(x,y,z)=>new Vector3(x,y,z);
const q=selector=>document.querySelector(selector);
const ready=async()=>{await io.waitForHydration();await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));};
const model=await (await fetch('./test-assets/wd-11b/cm3d-test-triangle.gltf')).json();
model.nodes=[
  {name:'Geschoss',children:[1,2],translation:[1,2,0]},
  {name:'Tuer',mesh:0,translation:[2,0,0]},
  {name:'Fenster',mesh:0,translation:[-2,0,0]}
];
model.scenes[0].nodes=[0];
const {objectId:id}=await io.importFiles([new File([JSON.stringify(model)],'Haus.gltf')]);
await ready();
const root=()=>runtime.objectMap.get(id);
const child=name=>root().getObjectByName(name);
const handle=()=>runtime.transform.object.getWorldPosition(new Vector3());
const bounds=node=>new Box3().setFromObject(node,true);
function snapshot() {
  runtime.modelRoot.updateWorldMatrix(true,true);
  const values=[];
  runtime.modelRoot.traverse(node=>{if(node.isMesh)values.push(...node.matrixWorld.elements);});
  return values;
}
function stable(previous,label) {
  const values=snapshot();
  check(previous.length===values.length && values.every((n,i)=>Math.abs(n-previous[i])<1e-7),label);
}
function input(id,n) {
  const field=q('#'+id);
  field.value=n;
  field.dispatchEvent(new Event('change',{bubbles:true}));
}
const preset=name=>q('#pivot-'+name).click();
const select=name=>parts.select(id,child(name).userData.cm3dImportedElement.sourceKey);
store.setTransformFromEuler(id,{position:v(1,0,-1),rotationDeg:{y:33},scale:v(1.4,1.8,1.1)});
runtime.focusSelection();
if(runtime.phone.active)q('[data-ph="pivot"]').click();
else q('#edit-pivot').click();
await ready();
check(runtime.phone.marker.visible,'Whole model has a draggable marker');
let before=snapshot();
const start=handle();
input('pivot-x',1000);
await ready();
check(!runtime.phone.marker.visible,'Off-screen origin is not a hidden interaction target');
check(runtime.phone.active ? q('.ph-pivot-guide span').textContent.includes('Zentrum') : !q('#pivot-offscreen').hidden,'Offer the center preset');
preset('center');
await ready();
check(runtime.phone.marker.visible,'Recover an off-screen origin at the visible center');
q('#part-origin').click();
const center=root().localToWorld(v(1,2.625,0));
preset('center');
stable(before,'Center does not move GLB');
check(near(handle(),center),'Center respects initial scale and rotation');
const count=store.undoStack.length;
preset('center');
check(store.undoStack.length===count,'No duplicate history entry');
q('#part-origin').click();
check(near(handle(),start),'Original model origin');
preset('bottom');
input('pivot-x',2.5);
stable(before,'Presets and numeric pivot preserve positions');
const pivot=handle();
input('rot-y',75);
await ready();
check(near(handle(),pivot),'Whole house turns about the new origin');
before=snapshot();
select('Geschoss');
preset('center');
input('pivot-x',-.5);
stable(before,'Imported group pivot does not move meshes');
const groupPivot=handle();
input('rot-z',20);
check(near(handle(),groupPivot),'Imported group rotates about its own pivot');
select('Tuer');
before=snapshot();
input('pivot-x',.25);
stable(before,'Nested part stays still');
const partPivot=handle();
store.replaceProject(JSON.parse(JSON.stringify(store.project)));
await ready();
stable(before,'Nested transforms after save/reload');
store.select(id);
check(near(handle(),pivot),'Whole building pivot reloaded');
select('Geschoss');
check(near(handle(),groupPivot),'Imported group pivot reloaded');
select('Tuer');
check(near(handle(),partPivot),'Nested part pivot reloaded');

// Capture the generated binary without downloading a file during the test.
const original=HTMLAnchorElement.prototype.click;
let binary;
try {
  HTMLAnchorElement.prototype.click=function(){binary=fetch(this.href).then(r=>r.arrayBuffer());};
  await io.exportWithDescriptor({format:'glb',scope:'scene'});
} finally {HTMLAnchorElement.prototype.click=original;}
const exported=(await new GLTFLoader().parseAsync(await binary,'')).scene;
exported.updateMatrixWorld(true);
const expected=bounds(root()),actual=bounds(exported);
check(near(expected.min,actual.min) && near(expected.max,actual.max),'Static GLB export preserves world geometry');

const box=store.addBox();
store.setTransformFromEuler(box,{position:v(2,2,3)});
store.select(id,true,true);
const assembly=store.assemblySelected();
await ready();
check(root().parent===runtime.objectMap.get(assembly),'GLB is nested in native assembly');
store.setTransformFromEuler(assembly,{position:v(-2,1,1),rotationDeg:{x:14,y:25},scale:v(2,1,1.4)});
before=snapshot();
input('pivot-z',1.25);
preset('center');
stable(before,'Native assembly pivot maintains child world matrices');
const origin=handle();
store.undo();
await ready();
stable(before,'Undo preserves the assembled meshes');
store.redo();
await ready();
store.select(assembly);
check(near(handle(),origin),'Redo restores the native pivot');
input('rot-y',90);
await ready();
check(near(handle(),origin),'Assembly rotates at fixed pivot');
before=snapshot();
store.replaceProject(JSON.parse(JSON.stringify(store.project)));
await ready();
stable(before,'Nested native assembly after save/reload');
store.select(assembly);
check(near(handle(),origin),'Reloaded native pivot');
store.setObjectLocked(assembly,true);
const history=store.undoStack.length;
input('pivot-x',15);
check(store.undoStack.length===history,'Locked assembly cannot be changed');
console.log('PASS model, imported and native assemblies, pivot stability, undo, redo, reload and GLB export');

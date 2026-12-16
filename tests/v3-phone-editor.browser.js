// Run from a new empty phone-width editor with await import('./tests/v3-phone-editor.browser.js').
const {store,runtime,gltfInterchange:io}=window.cm3d;
const check=(condition,message)=>{if(!condition) throw Error(message);};
const q=s=>document.querySelector(s);
const tap=action=>q('[data-ph="'+action+'"]').click();
const settle=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
const number=(axis,value)=>{
  const input=q('[data-axis="'+axis+'"]');
  input.focus();
  input.value=value;
  input.blur();
};
check(runtime.phone.active && !store.project.scene.rootObjectIds.length,'Start empty at phone width');
const selected=new Promise(resolve=>{
  const off=store.subscribe(e=>{if(e.importedElement){off();resolve();}});
});
tap('sample');
await selected;
await settle();
const {rootObjectId:id,sourceKey:key}=store.selection.importedElement;
const node=name=>runtime.objectMap.get(id).getObjectByName(name);
check(document.body.dataset.phonePanel==='pivot','Sample opens pivot controls');
check(q('#viewport').getBoundingClientRect().bottom<=q('.ph-sheet').getBoundingClientRect().top || document.body.classList.contains('ph-wide'),'Sheet leaves a separate canvas');
tap('prev');
check(runtime.transform.object===node('Links'),'Previous part');
tap('next');
q('[data-preset="center"]').click();
check(Math.abs(runtime.transform.object.position.y-.33)<1e-6,'Local center');
q('[data-preset="bottom"]').click();
number('x','0,35');
tap('rotate');
q('[data-rotate="z"]').click();
q('[data-turn="90"]').click();
tap('scale');
number('x','150');
check(Math.abs(node('Rechts').position.y+.525)<1e-6,'Scale around offset origin');
check(node('Links').position.x===-.5 && node('Links').scale.y===1,'Sibling unaffected');
for(const [action,value] of [['undo',1],['redo',1.5]]) {
  tap(action);
  await io.waitForHydration();
  await settle();
  check(store.selection.importedElement?.sourceKey===key,'Restore selected GLB part');
  check(node('Rechts').scale.y===value,'One history step for all axes');
}
// A rebuilt model has new material instances even though its persistent IDs match.
tap('material');
const original=node('Links').material;
const base=original.map, normal=original.normalMap;
const canvas=document.createElement('canvas');
canvas.width=canvas.height=2;
const image={name:'tiny.png',mimeType:'image/png',dataUrl:canvas.toDataURL()};
store.setImportedBaseColorTexture(id,key,image);
store.setImportedNormalMapTexture(id,key,image);
await io.waitForHydration();
await settle();
check(node('Rechts').material!==original && node('Rechts').material.map!==base,'Local texture override after redo');
check(node('Links').material.map===base && node('Links').material.normalMap===normal,'Shared originals unchanged');
check(q('.pm-reset:not([hidden])'),'Replacement can be reset');
tap('prev');
await settle();
check(!q('.pm-reset:not([hidden])'),'No override on left');
console.log('PASS phone editor selection, pivot, scale, history and texture isolation');

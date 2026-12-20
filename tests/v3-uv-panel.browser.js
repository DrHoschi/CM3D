// Run from a fresh page in both phone and tablet layouts.
import { createSampleFile } from '../src/ui/phone-sample.js';

const {store,runtime,gltfInterchange:io,importedStructureUI:parts}=window.cm3d;
const check=(ok,message)=>{if(!ok) throw Error(message);};
const q=selector=>document.querySelector(selector);
const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
const phone=document.body.classList.contains('cm-phone');
const {objectId:id}=await io.importFiles([await createSampleFile()]);
await io.waitForHydration();
const node=name=>runtime.objectMap.get(id).getObjectByName(name);
const key=name=>node(name).userData.cm3dImportedElement.sourceKey;
const get=()=>parts.linked.get(id,key('Rechts'));
parts.select(id,key('Rechts'));
await frame();
if (phone) {
  q('[data-ph="material"]').click();
  check(!q('.pm-maps').hidden,'Images first');
  q('[data-maps-tab="align"]').click();
  check(q('.pm-maps').hidden,'Make space for the controls');
}
const editor=q('.uv-editor');
check(editor.getBoundingClientRect().width>0 && editor.scrollWidth<=editor.clientWidth+1,'Editor fits panel');
check(editor.querySelector('.uv-heading').textContent==='Basisfarbe + Normal Map','Both slots linked');
const count=store.undoStack.length;
const scale=q('#uv-range-scale');
for (const value of [135,180,200]) {
  scale.value=value;
  scale.dispatchEvent(new Event('input',{bubbles:true}));
  const {map,normalMap}=node('Rechts').material;
  check(map.repeat.x===100/value && normalMap.repeat.x===100/value,'Preview both maps');
  check(get().scale===100 && store.undoStack.length===count,'No history or project change during preview');
}
scale.dispatchEvent(new Event('change',{bubbles:true}));
check(get().scale===200 && store.undoStack.length===count+1,'Single commit');
q('[data-uv-turn="90"]').click();
check(get().rotation===90,'Quarter turn');
const field=key=>q('[data-uv="'+key+'"] input[type=text]');
const input=field('offsetU');
input.focus();
input.value='12,5';
q('.uv-pad button:first-child').click();
q('.uv-pad button:last-child').click();
check(get().offsetU===-12.5,'Comma decimal with sign button');
const vertical=field('offsetV');
vertical.focus();
vertical.value='18';
vertical.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter'}));
check(get().offsetV===18,'Vertical value committed');
vertical.focus();
vertical.value='29';
vertical.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));
check(get().offsetV===18 && vertical.value==='18','Cancel input');
parts.select(id,key('Links'));
await frame();
check(field('scale').value==='100' && field('offsetV').value==='0','Other part untouched');
parts.select(id,key('Rechts'));
await frame();
check(field('scale').value==='200' && input.value==='-12,5','Reselect edited part');
store.setObjectLocked(id,true);
await frame();
check(editor.hidden,'No editing on locked model');
store.setObjectLocked(id,false);
parts.select(id,key('Rechts'));
await frame();
check(!editor.hidden,'Unlocked model');
q('[data-uv-reset]').click();
await frame();
check(get().scale===100 && get().rotation===0 && get().offsetU===0 && get().offsetV===0,'Restore alignment');
check(q('[data-uv-reset]').disabled,'Reset disabled at defaults');
if (phone) {
  q('[data-maps-tab="images"]').click();
  check(editor.hidden && !q('.pm-maps').hidden,'Switch back to image replacement');
}
console.log('PASS linked texture panel, preview, steps, typed values, isolation, lock, reset');

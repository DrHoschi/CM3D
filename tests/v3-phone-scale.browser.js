// Start with an empty phone editor, then await import('./tests/v3-phone-scale.browser.js').
import {Vector3} from 'three';
const {runtime,store,gltfInterchange:io}=window.cm3d;
const {camera,transform}=runtime;
const check=(condition,message)=>{if(!condition) throw Error(message);};
const near=(a,b)=>Math.abs(a-b)<1e-6;
const tap=action=>document.querySelector('[data-ph="'+action+'"]').click();
const settle=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
const lock=document.querySelector('.ph-scale input');

// Raycast the actual gizmo, then send a multi-step pointer drag through
// TransformControls so this also exercises its original scaling and snapping.
async function drag(axis) {
  runtime.setFixedView('front');
  runtime.focusSelection();
  await settle();
  check(transform.enabled && transform.mode==='scale','Scale tool is interactive');
  const {width,height}=runtime.renderer.domElement.getBoundingClientRect();
  const pivot=transform.object.getWorldPosition(new Vector3()).project(camera);
  const point=(x,y)=>({x:pivot.x+2*x/width,y:pivot.y+2*y/height,button:0});
  let down;
  for(let px=axis==='XYZ'?0:55;px>=0;px--) {
    down=point(axis.includes('X')?px:0,axis.includes('Y')?px:0);
    transform.pointerHover(down);
    if(transform.axis===axis) break;
  }
  check(transform.axis===axis,'Found '+axis+' grip');
  const before=store.undoStack.length;
  transform.pointerDown(down);
  check(transform.dragging,'Gesture started');
  for(const amount of [12,22,32]) {
    transform.pointerMove({...down,button:-1,x:down.x+2*amount/width,y:down.y+amount/height});
    await settle();
  }
  transform.pointerUp({button:0});
  await settle();
  check(store.undoStack.length===before+1,'One history entry per drag');
}
check(runtime.phone.active && lock.checked && !store.project.scene.rootObjectIds.length,'Start empty at phone width');
const selected=new Promise(resolve=>{
  const off=store.subscribe(e=>{if(e.importedElement){off();resolve();}});
});
tap('sample');
await selected;
await settle();
const {rootObjectId:id,sourceKey:key}=store.selection.importedElement;
const root=()=>runtime.objectMap.get(id);
const part=()=>root().getObjectByName('Rechts');
document.querySelector('[data-preset="center"]').click();
tap('scale');
await settle();
const pivot=transform.object.getWorldPosition(new Vector3());
await drag('X');
const factor=part().scale.x;
check(factor>1 && near(part().scale.y,factor) && near(part().scale.z,factor),'All axes follow selected axis');
check(part().localToWorld(new Vector3(0,.33,0)).distanceTo(pivot)<1e-6,'Part scales around custom pivot');
check(root().getObjectByName('Links').scale.x===1 && root().scale.x===1,'Root and sibling unchanged');
tap('undo');
await io.waitForHydration();
await settle();
check(store.selection.importedElement?.sourceKey===key && part().scale.equals(new Vector3(1,1,1)),'Undo restores part');

store.select(id);
lock.click();
await drag('X');
const initial=root().scale.clone();
check(initial.x>1 && initial.y===1 && initial.z===1,'Unlocked axis stays independent');
lock.click();
store.setSnapEnabled(true);
await drag('XY');
const ratio=root().scale.clone().divide(initial);
check(ratio.y>1 && near(ratio.x,ratio.y) && near(ratio.y,ratio.z),'Plane grip preserves non-uniform initial proportions');
check(near(ratio.y/store.snap.scale,Math.round(ratio.y/store.snap.scale)),'Snap applied once');
check(near(store.getObject(id).transform.scale.z,ratio.z),'Root scale persisted');
const box=store.addBox();
await drag('Y');
const scale=store.getObject(box).transform.scale;
check(scale.y>1 && near(scale.x,scale.y) && near(scale.y,scale.z),'Primitive retains proportions');
store.setSnapEnabled(false);
await drag('XYZ');
const center=store.getObject(box).transform.scale;
check(center.x>scale.x && center.x<scale.x*2 && near(center.x,center.y) && near(center.y,center.z),'Starting exactly at the pivot remains controllable');
console.log('PASS phone grip scaling, proportional toggle, plane snap, custom pivot, GLB part and root, primitive, undo');

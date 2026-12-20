// Run in a fresh phone or tablet scene via await import('./tests/v3-uv-tile.browser.js').
import { MirroredRepeatWrapping, RepeatWrapping, Vector2 } from 'three';
import { createSampleFile } from '../src/ui/phone-sample.js';

const {store,runtime,gltfInterchange:io,importedStructureUI:parts}=window.cm3d;
const check=(ok,message)=>{if (!ok) throw Error(message);};
const near=(x,y)=>Math.abs(x-y)<1e-6;
const ready=async()=>{
  await io.waitForHydration();
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
};
const {objectId:id}=await io.importFiles([await createSampleFile()]);
await ready();
const mesh=(name,root=id)=>runtime.objectMap.get(root).getObjectByName(name);
const key=mesh('Rechts').userData.cm3dImportedElement.sourceKey;
const maps=(root=id,name='Rechts')=>{
  const {map,normalMap}=mesh(name,root).material;
  return [map,normalMap];
};
const set=value=>store.setImportedTextureTransform(id,key,value);
const original={scale:100,rotation:0,offsetU:0,offsetV:0};
const reset={...original,tilesU:1,tilesV:1,mirrorU:false,mirrorV:false,alternateU:false,alternateV:false};
const grid={...reset,tilesU:2,tilesV:3};
const striped={...grid,alternateU:true,alternateV:true};
const wraps=maps().map(t=>[t.wrapS,t.wrapT]);
const identity=(textures,message)=>textures.forEach((tex,i)=>{
  check(tex.wrapS===wraps[i][0] && tex.wrapT===wraps[i][1],message+' wrap');
  check(tex.matrix.equals(tex.matrix.clone().identity()),message+' coordinates');
});
function pair(x,y,s,t,root=id) {
  const [base,normal]=maps(root);
  check(base.matrix.equals(normal.matrix),'Color and relief use the same transform');
  for (const texture of [base,normal]) {
    check(near(texture.repeat.x,x) && near(texture.repeat.y,y),'Signed repeats '+x+' / '+y);
    check(texture.wrapS===s && texture.wrapT===t,'Independent U and V wrapping');
  }
  identity(maps(root,'Links'),'Neighbor keeps its original material');
}
// Sample inside each tile, including the first one on axes with an even count.
// Checking just the repeat vector would miss a half-tile offset or wrong parity.
function tileInteriors(horizontal,vertical) {
  for (const tex of maps()) for (let u=0;u<2;u++) for (let v=0;v<3;v++) {
    const uv=tex.transformUv(new Vector2((u+.25)/2,(v+.25)/3));
    check(near(uv.x,horizontal[u]) && near(uv.y,vertical[v]),'Unexpected coordinates in tile '+u+','+v+' / '+uv.toArray());
  }
}
check(mesh('Rechts').material===mesh('Links').material,'Fixture starts with one shared material');
parts.select(id,key);
const count=store.undoStack.length;
for (const invalid of [{tilesU:0},{tilesV:101},{tilesU:1.5},{mirrorV:'false'},{alternateU:1}]) {
  check(!set({...grid,...invalid}).ok,'Reject invalid tiling '+JSON.stringify(invalid));
}
check(store.undoStack.length===count,'No undo item for invalid input');
identity(maps(),'Invalid settings leave authored texture intact');
check(set(grid).ok,'Apply 2 × 3 tiling');
await ready();
pair(2,3,RepeatWrapping,RepeatWrapping);
tileInteriors([.25,.25],[.25,.25,.25]);
check(store.undoStack.length===count+1,'One undo for both maps');
const samplers=maps().map(tex=>({tex,version:tex.version}));
check(set(striped).ok,'Repeat with alternating reflections');
await ready();
pair(2,3,MirroredRepeatWrapping,MirroredRepeatWrapping);
tileInteriors([.25,.75],[.25,.75,.25]);
maps().forEach((tex,i)=>check(tex!==samplers[i].tex || tex.version>samplers[i].version,'Update GPU sampler on wrap change'));
store.undo();
await ready();
pair(2,3,RepeatWrapping,RepeatWrapping);
store.redo();
await ready();
pair(2,3,MirroredRepeatWrapping,MirroredRepeatWrapping);
parts.select(id,key);
check(set({...grid,mirrorU:true,mirrorV:true}).ok,'Reflect on both axes');
await ready();
pair(-2,-3,RepeatWrapping,RepeatWrapping);
tileInteriors([.75,.75],[.75,.75,.75]);
check(set({...striped,mirrorU:true,mirrorV:true}).ok,'Reverse starting tile under mirrored repeat');
await ready();
pair(-2,-3,MirroredRepeatWrapping,MirroredRepeatWrapping);
tileInteriors([.75,.25],[.75,.25,.75]);

const mixed={...grid,mirrorV:true,alternateU:true,rotation:90,scale:125,offsetU:8,offsetV:-14};
const inspect=root=>pair(1.6,-2.4,MirroredRepeatWrapping,RepeatWrapping,root);
check(set(mixed).ok,'Combine alignment, tiling and reflection');
await ready();
inspect();
const matrix=maps()[0].matrix.clone();
const center=new Vector2(.58,.36).applyMatrix3(matrix);
const alongU=new Vector2(.68,.36).applyMatrix3(matrix).sub(center);
check(near(center.x,1) && near(center.y,-.5),'Offsets move the complete grid');
check(near(alongU.x,0) && near(alongU.y,.24),'Quarter turn and size apply to the reflected grid');
const samePlacement=root=>{
  inspect(root);
  for (const tex of maps(root)) {
    check(tex.matrix.elements.every((n,i)=>near(n,matrix.elements[i])),'Keep rotation and offsets');
  }
};
const canvas=document.createElement('canvas');
canvas.width=canvas.height=8;
const ctx=canvas.getContext('2d');
ctx.fillStyle='#8080ff';
ctx.fillRect(0,0,8,8);
check(store.setImportedNormalMapTexture(id,key,{name:'relief.png',mimeType:'image/png',dataUrl:canvas.toDataURL()}).ok,'Replace relief');
await ready();
samePlacement();
store.replaceProject(JSON.parse(JSON.stringify(store.project)));
await ready();
samePlacement();
check(maps()[1].image.width===8 && maps()[0].image.width===256,'Replacement persisted separately');

const click=HTMLAnchorElement.prototype.click;
let binary;
try {
  HTMLAnchorElement.prototype.click=function(){binary=fetch(this.href).then(r=>r.arrayBuffer());};
  await io.exportWithDescriptor({format:'glb',scope:'scene'});
} finally {HTMLAnchorElement.prototype.click=click;}
const {objectId:copy}=await io.importFiles([new File([await binary],'tiles.glb',{type:'model/gltf-binary'})]);
await ready();
samePlacement(copy);
parts.select(id,key);
check(set(reset).ok,'Restore authored alignment and wrapping');
await ready();
identity(maps(),'Original sampler restored');
check(maps()[1].image.width===8,'Reset keeps replacement relief');
check(!store.getObject(id).data.importedOverrides.uv?.[key],'Drop redundant UV override');
samePlacement(copy);

// Load a saved V3.4.2 override verbatim. Defaults for the new fields must
// preserve the old center, signed offsets and sampler before any interaction.
const legacy=JSON.parse(JSON.stringify(store.project));
const alignment={scale:200,rotation:90,offsetU:15,offsetV:-10};
legacy.scene.objects[id].data.importedOverrides.uv={[key]:alignment};
store.replaceProject(legacy);
await ready();
for (const tex of maps()) {
  const center=new Vector2(.65,.4).applyMatrix3(tex.matrix);
  check(near(center.x,.5) && near(center.y,.5),'V3.4.2 offsets');
  check(near(tex.repeat.x,.5) && near(tex.repeat.y,.5) && near(tex.rotation,Math.PI/2),'V3.4.2 scale and rotation');
}
console.log('PASS linked tile interiors, flips, alternating wrap, undo, isolation, replacement, project and GLB round trip');

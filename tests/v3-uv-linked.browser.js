// Run in an empty phone or tablet editor via await import('./tests/v3-uv-linked.browser.js').
import { NoColorSpace, SRGBColorSpace, Vector2 } from 'three';
import { createSampleFile } from '../src/ui/phone-sample.js';

const {store,runtime,gltfInterchange:io,importedStructureUI:parts}=window.cm3d;
const check=(ok,message)=>{if(!ok) throw Error(message);};
const near=(a,b)=>Math.abs(a-b)<1e-6;
const ready=async()=>{
  await io.waitForHydration();
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
};
const original={scale:100,rotation:0,offsetU:0,offsetV:0};
const turned={scale:200,rotation:90,offsetU:0,offsetV:0};
const shifted={...turned,offsetU:15,offsetV:-10};
const {objectId:id}=await io.importFiles([await createSampleFile()]);
await ready();
const mesh=(name,root=id)=>runtime.objectMap.get(root).getObjectByName(name);
const key=mesh('Rechts').userData.cm3dImportedElement.sourceKey;
const other=mesh('Links').userData.cm3dImportedElement.sourceKey;
const set=values=>store.setImportedTextureTransform(id,key,values);
const saved=()=>store.getObject(id).data.importedOverrides?.uv?.[key];
const center=new Vector2(.5,.5);
const sample=(matrix,u,v)=>new Vector2(u,v).applyMatrix3(matrix);

// Inspect the matrices used by the renderer after drawing. Calling updateMatrix
// here would mask stale uniforms or a missed texture refresh.
function inspect(name,values,root=id) {
  const {map,normalMap}=mesh(name,root).material;
  check(map.colorSpace===SRGBColorSpace && normalMap.colorSpace===NoColorSpace,'Preserve color and linear data spaces');
  check(map.flipY===false && normalMap.flipY===false,'Both slots retain GLTF image orientation');
  check(map.matrix.elements.every((n,i)=>near(n,normalMap.matrix.elements[i])),'Color and relief use the same UV matrix');
  const {scale,rotation,offsetU,offsetV}=values;
  const u=.5+offsetU/100, v=.5+offsetV/100;
  check(sample(map.matrix,u,v).distanceTo(center)<1e-6,name+' center and translation');
  const alongU=sample(map.matrix,u+.1,v).sub(center);
  check(near(alongU.length(),10/scale),name+' inverse sampling scale');
  const radians=rotation*Math.PI/180;
  check(near(alongU.x,Math.cos(radians)*10/scale) && near(alongU.y,-Math.sin(radians)*10/scale),name+' rotation');
}
function pair(values,root=id) {
  inspect('Rechts',values,root);
  inspect('Links',original,root);
}
const shared=mesh('Links').material;
check(shared===mesh('Rechts').material,'Start with a shared embedded material');
parts.select(id,key);
const count=store.undoStack.length;
check(set(turned).ok,'Apply both embedded maps in one operation');
await ready();
pair(turned);
const edited=mesh('Rechts').material;
check(edited.map!==shared.map && edited.normalMap!==shared.normalMap,'Texture instances isolated');
check(store.undoStack.length===count+1,'One undo for both maps');
set(turned);
check(store.undoStack.length===count+1,'No duplicate history');
check(set(shifted).ok,'Move both maps');
await ready();
pair(shifted);
store.undo();
await ready();
pair(turned);
store.redo();
await ready();
pair(shifted);
parts.select(id,other);
parts.select(id,key);
check(saved().offsetU===15 && saved().offsetV===-10,'Selection change retains offsets');

function image(size,color) {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=size;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle=color;
  ctx.fillRect(0,0,size,size);
  return {name:'map-'+size+'.png',mimeType:'image/png',dataUrl:canvas.toDataURL()};
}
const sizes=(base,normal)=>{
  const {map,normalMap}=mesh('Rechts').material;
  check(map.image.width===base && normalMap.image.width===normal,'Expected texture sources '+base+'/'+normal);
};
check(store.setImportedBaseColorTexture(id,key,image(8,'#894533')).ok,'Replace only base color');
await ready();
pair(shifted);
sizes(8,256);
check(store.setImportedNormalMapTexture(id,key,image(4,'#8080ff')).ok,'Replace relief');
check(set(turned).ok,'Edit both slots while a new image is still decoding');
await ready();
pair(turned);
check(set(shifted).ok,'Reapply from the source values without accumulating edits');
await ready();
pair(shifted);
sizes(8,4);
store.replaceProject(JSON.parse(JSON.stringify(store.project)));
await ready();
parts.select(id,key);
pair(shifted);
sizes(8,4);
store.setObjectLocked(id,true);
const history=store.undoStack.length;
check(!set(original).ok && store.undoStack.length===history,'Locked object rejects changes');
store.setObjectLocked(id,false);
await ready();
pair(shifted);

// Verify the actual GLB extension and use the application's importer again.
const click=HTMLAnchorElement.prototype.click;
let binary;
try {
  HTMLAnchorElement.prototype.click=function(){binary=fetch(this.href).then(r=>r.arrayBuffer());};
  await io.exportWithDescriptor({format:'glb',scope:'scene'});
} finally {HTMLAnchorElement.prototype.click=click;}
const bytes=await binary;
const jsonLength=new DataView(bytes).getUint32(12,true);
const gltf=JSON.parse(new TextDecoder().decode(new Uint8Array(bytes,20,jsonLength)));
const node=gltf.nodes.find(n=>n.name==='Rechts');
const material=gltf.materials[gltf.meshes[node.mesh].primitives[0].material];
check(gltf.extensionsUsed.includes('KHR_texture_transform'),'GLB declares texture transforms');
for (const info of [material.pbrMetallicRoughness.baseColorTexture,material.normalTexture]) {
  const transform=info.extensions?.KHR_texture_transform;
  check(near(transform?.rotation,Math.PI/2) && transform.scale.every(n=>near(n,.5)),'Both GLB slots carry scale and angle');
  check(transform.offset.length===2,'Both GLB slots have an offset');
}
const {objectId:copy}=await io.importFiles([new File([bytes],'linked.glb',{type:'model/gltf-binary'})]);
await ready();
pair(shifted,copy);
parts.select(id,key);
check(set(original).ok,'Reset alignment');
await ready();
pair(original);
check(!saved(),'Reset removes the UV override');
sizes(8,4);
store.removeImportedBaseColorTexture(id,key);
await ready();
sizes(256,4);
check(set(turned).ok,'Edit original color and replacement relief');
await ready();
pair(turned);
store.removeImportedNormalMapTexture(id,key);
await ready();
sizes(256,256);
pair(turned);
pair(shifted,copy);

// The reimport now has a non-default source mapping. A relative turn must
// keep the source's center mapping and scale, and reset must restore both.
const reimport=mesh('Rechts',copy);
const partKey=reimport.userData.cm3dImportedElement.sourceKey;
const source=reimport.material.map.matrix.clone();
parts.select(copy,partKey);
check(store.setImportedTextureTransform(copy,partKey,{...original,rotation:-90}).ok,'Rotate a pre-transformed map');
await ready();
for (const texture of [reimport.material.map,reimport.material.normalMap]) {
  const matrix=texture.matrix;
  check(sample(matrix,.5,.5).distanceTo(sample(source,.5,.5))<1e-6,'Preserve the authored midpoint');
  check(sample(matrix,.6,.5).distanceTo(sample(source,.5,.6))<1e-6,'Compose with the authored orientation and scale');
}
check(store.setImportedTextureTransform(copy,partKey,original).ok,'Restore authored alignment');
await ready();
pair(shifted,copy);
pair(turned);
console.log('PASS linked UV transforms, texture replacement and isolation, undo/redo, save/reload, lock, reset and GLB round trip');

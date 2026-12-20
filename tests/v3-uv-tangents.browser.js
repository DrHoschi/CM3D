// Run from an empty editor via await import('./tests/v3-uv-tangents.browser.js').
import { BoxGeometry, CanvasTexture, Mesh, MeshStandardMaterial, NoColorSpace,
  RepeatWrapping, Scene, SRGBColorSpace, Vector2 } from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
const {store,runtime,gltfInterchange:io,importedStructureUI:parts}=window.cm3d;
const check=(condition,message)=>{if(!condition)throw Error(message);};
const ready=async()=>{
  await io.waitForHydration();
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
};
const image=document.createElement('canvas');
image.width=image.height=8;
const ctx=image.getContext('2d');
ctx.fillStyle='#956845';
ctx.fillRect(0,0,8,8);
const base=new CanvasTexture(image);
base.colorSpace=SRGBColorSpace;
base.wrapS=base.wrapT=RepeatWrapping;
base.channel=1;
base.repeat.set(2,3);
base.offset.set(.125,-.25);
base.updateMatrix();
const material=new MeshStandardMaterial({map:base});
const geometry=new BoxGeometry();
geometry.computeTangents();
geometry.setAttribute('uv1',geometry.attributes.uv.clone());
const scene=new Scene();
for (const x of [-.6,.6]) {
  const box=new Mesh(geometry,material);
  box.position.x=x;
  box.name=x<0?'Left':'Right';
  scene.add(box);
}
const data=await new GLTFExporter().parseAsync(scene,{binary:true});
const {objectId:id}=await io.importFiles([new File([data],'tangents.glb',{type:'model/gltf-binary'})]);
await ready();
const right=()=>runtime.objectMap.get(id).getObjectByName('Right');
const left=()=>runtime.objectMap.get(id).getObjectByName('Left');
const key=right().userData.cm3dImportedElement.sourceKey;
const original={scale:100,rotation:0,offsetU:0,offsetV:0};
const turn={scale:200,rotation:90,offsetU:10,offsetV:-20};
const set=value=>store.setImportedTextureTransform(id,key,value);
const sample=(matrix,u,v)=>new Vector2(u,v).applyMatrix3(matrix);
const match=(a,b)=>a.distanceTo(b)<1e-6;
const sourceY=right().material.normalScale.y;
function inspect(rotated,relief) {
  const node=right();
  const {map,normalMap,normalScale}=node.material;
  check(!left().material.normalMap && !!left().geometry.attributes.tangent,'Neighbor keeps its own tangent frame');
  check(left().material.normalScale.y===sourceY && left().material.map.matrix.equals(base.matrix),'Neighbor keeps authored mapping');
  check(map.channel===1 && !!normalMap===relief,'Use the authored UV set without inventing a missing map');
  if (rotated) {
    check(match(sample(map.matrix,.6,.3),sample(base.matrix,.5,.5)),'Center composes with source scale and translation');
    check(match(sample(map.matrix,.8,.3),sample(base.matrix,.5,.4)),'Relative quarter turn over nonuniform mapping');
  } else check(map.matrix.equals(base.matrix),'Restore authored UV mapping');
  if (relief) {
    check(normalMap.channel===1 && normalMap.matrix.equals(map.matrix),'Added relief inherits UV channel and transform');
    check(normalMap.wrapS===map.wrapS && normalMap.wrapT===map.wrapT,'Matching wrap modes');
    check(normalMap.colorSpace===NoColorSpace && map.colorSpace===SRGBColorSpace,'Independent color spaces');
  }
  const derivative=rotated && relief;
  check(!!node.geometry.attributes.tangent===!derivative,'Use UV-derived tangents only for rotated relief');
  check(normalScale.y===(derivative?-sourceY:sourceY),'Normal Y sign changes exactly once');
}
check(right().geometry===left().geometry && !!right().geometry.attributes.tangent,'Imported GLB shares authored tangents');
parts.select(id,key);
inspect(false,false);
check(set(turn).ok,'Apply UV correction without a normal map');
await ready();
inspect(true,false);
ctx.fillStyle='#8080ff';
ctx.fillRect(0,0,8,8);
check(store.setImportedNormalMapTexture(id,key,{mimeType:'image/png',name:'relief.png',dataUrl:image.toDataURL()}).ok,'Add a normal map later');
await ready();
inspect(true,true);
const count=store.undoStack.length;
parts.linked.preview(id,key,original);
await ready();
inspect(false,true);
parts.select(id,left().userData.cm3dImportedElement.sourceKey);
await ready();
inspect(true,true);
check(store.undoStack.length===count,'Canceling the preview adds no history');
store.replaceProject(JSON.parse(JSON.stringify(store.project)));
await ready();
inspect(true,true);
parts.select(id,key);
check(set(original).ok,'Reset alignment, keeping the added normal map');
await ready();
inspect(false,true);
set(turn);
store.removeImportedNormalMapTexture(id,key);
await ready();
inspect(true,false);
check(right().geometry===left().geometry,'Original shared geometry restored');
console.log('PASS missing normal map, authored UV1, tangent restoration, selection cancellation and reload');

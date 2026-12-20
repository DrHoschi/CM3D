// Verify the exported pixels, including glTF's neutral missing channels.
// Run from an empty scene with await import('./tests/v3-pbr-export.browser.js').
import { BoxGeometry, CanvasTexture, Mesh, MeshStandardMaterial, MirroredRepeatWrapping,
  NoColorSpace, RepeatWrapping, Scene } from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const {store,runtime,gltfInterchange:io}=window.cm3d;
const check=(ok,message)=>{if (!ok) throw Error(message);};
function image(size,top,bottom=top) {
  const img=document.createElement('canvas');
  img.width=img.height=size;
  const ctx=img.getContext('2d',{willReadFrequently:true});
  ctx.fillStyle=top;
  ctx.fillRect(0,0,size,size/2);
  ctx.fillStyle=bottom;
  ctx.fillRect(0,size/2,size,size/2);
  return img;
}
function pixels(t,channel) {
  const {width:w,height:h}=t.image;
  const img=image(w,'#000');
  const ctx=img.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(t.image,0,0);
  return [0,h-1].map(y=>ctx.getImageData(1,y,1,1).data[channel]);
}
function expectPixels(t,channel,values,label) {
  const result=pixels(t,channel);
  check(result.every((n,i)=>n===values[i]),label+' expected '+values+', got '+result);
}
const scene=new Scene(), geo=new BoxGeometry();
geo.setAttribute('uv1',geo.attributes.uv.clone());
const packed=new CanvasTexture(image(8,'#21436e'));
packed.userData.mimeType='image/jpeg';
packed.flipY=false;
packed.channel=1;
packed.repeat.set(2,1.5);
packed.offset.set(.125,-.35);
packed.rotation=.17;
packed.wrapS=MirroredRepeatWrapping;
packed.wrapT=RepeatWrapping;
const authored=new MeshStandardMaterial({roughnessMap:packed,metalnessMap:packed,
  aoMap:packed,roughness:.7,metalness:.8,aoMapIntensity:.35});
for (const [i,name] of ['Source','Edited','New'].entries()) {
  const mesh=new Mesh(geo,i===2?new MeshStandardMaterial():authored);
  mesh.name=name;
  mesh.position.x=i-1;
  scene.add(mesh);
}
const glb=await new GLTFExporter().parseAsync(scene,{binary:true});
const {objectId:id}=await io.importFiles([new File([glb],'pbr.glb',{type:'model/gltf-binary'})]);
await io.waitForHydration();
const node=name=>runtime.objectMap.get(id).getObjectByName(name);
const key=name=>node(name).userData.cm3dImportedElement.sourceKey;
const source=node('Source').material;
const set=(name,slot,img)=>check(store.setImportedTexture(id,key(name),slot,
  {name:slot+'.png',mimeType:'image/png',dataUrl:img.toDataURL()}).ok,'Assign '+slot);

async function roundtrip(format) {
  const click=HTMLAnchorElement.prototype.click;
  let content;
  try {
    HTMLAnchorElement.prototype.click=function(){content=fetch(this.href).then(r=>r.arrayBuffer());};
    await io.exportWithDescriptor({format,scope:'scene'});
  } finally {HTMLAnchorElement.prototype.click=click;}
  const bytes=await content;
  const {scene}=await new GLTFLoader().parseAsync(bytes,'');
  return name=>scene.getObjectByName(name).material;
}
function placement(t,ref,label) {
  check(t.colorSpace===NoColorSpace && !t.flipY,label+' must stay linear and GLB oriented');
  check(t.channel===ref.channel && t.wrapS===ref.wrapS && t.wrapT===ref.wrapT,label+' sampler or UV channel');
  t.updateMatrix();
  check(t.matrix.elements.every((n,i)=>Math.abs(n-ref.matrix.elements[i])<1e-6),label+' transform');
}
const alignment={scale:160,rotation:90,offsetU:20,offsetV:-7,tilesU:3,tilesV:2,alternateV:true,mirrorU:true};
check(store.setImportedTextureTransform(id,key('Source'),alignment).ok,'Transform original packed map');
set('Edited','roughness',image(16,'#011e99','#efc92c'));
set('Edited','ao',image(4,'#28294a','#a40108'));
set('New','metalness',image(4,'#523d38','#3c44ad'));
await io.waitForHydration();
check(store.setImportedTextureTransform(id,key('Edited'),alignment).ok,'Transform separate maps');
const edited=node('Edited').material;
const originalMetal=edited.metalnessMap, originalRough=edited.roughnessMap;
check(originalMetal!==originalRough && originalMetal.channel===1 && originalRough.channel===1,'Separate UV1 inputs');
const first=await roundtrip('glb');
const merged=first('Edited');
check(merged.roughnessMap.userData.mimeType==='image/png','JPEG source must not cause lossy re-encoding of a replacement');
expectPixels(merged.roughnessMap,1,[30,201],'Roughness G');
expectPixels(merged.metalnessMap,2,pixels(source.metalnessMap,2),'Original metalness B');
expectPixels(merged.aoMap,0,[40,164],'AO R');
check(merged.aoMapIntensity===edited.aoMapIntensity && merged.metalness===edited.metalness && merged.roughness===edited.roughness,'Material factors');
for (const slot of ['roughnessMap','metalnessMap','aoMap']) placement(merged[slot],edited[slot],slot);
check(first('Source').roughnessMap.image===first('Source').aoMap.image,'Resolve a linked ORM image only once');
check(edited.metalnessMap===originalMetal && edited.roughnessMap===originalRough &&
  originalMetal.userData.mimeType==='image/jpeg','Keep live material and source metadata unchanged');
expectPixels(first('New').metalnessMap,2,[56,173],'Metalness only');
expectPixels(first('New').roughnessMap,1,[255,255],'Neutral roughness');

set('Edited','metalness',image(8,'#ff1117','#5031b3'));
check(store.removeImportedTexture(id,key('New'),'metalness').ok,'Remove metalness');
set('New','roughness',image(8,'#816c32','#6e4342'));
const second=await roundtrip('gltf');
expectPixels(second('Edited').metalnessMap,2,[23,179],'Updated B');
expectPixels(second('Edited').roughnessMap,1,[30,201],'Preserved G');
expectPixels(second('Edited').aoMap,0,[40,164],'Preserved AO');
expectPixels(second('New').roughnessMap,1,[108,67],'Roughness only');
expectPixels(second('New').metalnessMap,2,[255,255],'Neutral metalness');
console.log('PASS GLB and glTF PBR channels, missing maps, AO, UV1, signed repeats and lossless JPEG replacement');

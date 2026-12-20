// Run in a fresh phone or tablet scene via await import('./tests/v3-pbr-maps.browser.js').
import { BoxGeometry, CanvasTexture, Mesh, MeshStandardMaterial, MirroredRepeatWrapping,
  NoColorSpace, RepeatWrapping, Scene, SRGBColorSpace } from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { createSampleFile } from '../src/ui/phone-sample.js';

const {store,runtime,gltfInterchange:io,importedStructureUI:parts}=window.cm3d;
const check=(ok,message)=>{if (!ok) throw Error(message);};
const ready=async()=>{
  await io.waitForHydration();
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
};
function pixels(size,color) {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=size;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle=color;
  ctx.fillRect(0,0,size,size);
  return canvas;
}
const image=(size,color)=>({name:'pbr-'+size+'.png',mimeType:'image/png',dataUrl:pixels(size,color).toDataURL()});
const original={scale:100,rotation:0,offsetU:0,offsetV:0};
const grid={scale:150,rotation:90,offsetU:20,offsetV:-10,tilesU:3,tilesV:2,alternateU:true,mirrorV:true};
const {objectId:id}=await io.importFiles([await createSampleFile()]);
await ready();
const mesh=name=>runtime.objectMap.get(id).getObjectByName(name);
const key=mesh('Rechts').userData.cm3dImportedElement.sourceKey;
const right=()=>mesh('Rechts').material;
const left=()=>mesh('Links').material;
const set=(slot,size)=>store.setImportedTexture(id,key,slot,image(size,'#808080'));
const remove=slot=>store.removeImportedTexture(id,key,slot);
const slots=['roughnessMap','metalnessMap','aoMap'];
check(right()===left(),'Two parts initially share a material');
parts.select(id,key);

function inspect(rough,metal,ao,tiled=true) {
  const current=right(),other=left();
  const maps=[current.map,current.normalMap,...slots.map(slot=>current[slot])];
  check(current!==other && slots.every(slot=>!other[slot]),'PBR edits stay local to the selected part');
  check(other.map.matrix.equals(other.normalMap.matrix) && other.map.repeat.x===1,'Neighbor UVs stay unchanged');
  const expected=[256,256,rough,metal,ao];
  maps.forEach((tex,i)=>{
    const label=['map','normalMap',...slots][i];
    if (!expected[i]) return check(!tex,label+' removed independently');
    check(tex?.image.width===expected[i],label+' correct source');
    check(tex.flipY===false && tex.colorSpace===(i===0?SRGBColorSpace:NoColorSpace),label+' orientation and color space');
    check(tex.matrix.equals(current.map.matrix) && tex.channel===current.map.channel,label+' linked coordinates');
    if (tiled) {
      check(tex.wrapS===MirroredRepeatWrapping && tex.wrapT===RepeatWrapping,label+' sampler');
      check(Math.abs(tex.repeat.x-2)<1e-6 && Math.abs(tex.repeat.y+4/3)<1e-6,label+' signed repeat');
    }
  });
}

const count=store.undoStack.length;
check(set('roughness',8).ok,'Assign roughness');
await ready();
inspect(8,0,0,false);
check(store.undoStack.length===count+1,'One history entry for the map');
check(store.setImportedTextureTransform(id,key,grid).ok,'Tile before adding the other channels');
check(set('metalness',16).ok && set('ao',32).ok,'Add metalness and occlusion');
await ready();
inspect(8,16,32);
check(right().metalness===1 && left().metalness===0,'Metalness texture contributes on the originally nonmetallic part');
check(right().roughness===1 && left().roughness===.82,'Uploaded roughness uses full image range');
check(set('roughness',4).ok,'Replace roughness only');
await ready();
inspect(4,16,32);
check(remove('ao').ok,'Remove AO only');
await ready();
inspect(4,16,0);
store.undo();
await ready();
inspect(4,16,32);
store.redo();
await ready();
inspect(4,16,0);
parts.select(id,key);
check(set('ao',64).ok && remove('ao').ok,'Remove while decoding');
await ready();
inspect(4,16,0);
check(set('ao',8).ok,'Reassign AO');
await ready();
store.replaceProject(JSON.parse(JSON.stringify(store.project)));
await ready();
parts.select(id,key);
inspect(4,16,8);
store.setObjectLocked(id,true);
const lockedCount=store.undoStack.length;
check(!set('ao',2).ok && !remove('roughness').ok,'Lock rejects replacement and removal');
check(store.undoStack.length===lockedCount,'Rejected edits do not create history');
store.setObjectLocked(id,false);
await ready();
inspect(4,16,8);
check(remove('metalness').ok,'Remove metalness only');
await ready();
inspect(4,0,8);
check(right().metalness===left().metalness,'Restore authored metalness');
check(store.setImportedTextureTransform(id,key,original).ok,'Reset alignment, keep PBR maps');
await ready();
inspect(4,0,8,false);
check(store.setImportedMaterialProperty(id,key,'roughness',.35).ok,'Set explicit roughness factor');
check(remove('roughness').ok,'Remove roughness image');
await ready();
inspect(0,0,8,false);
check(right().roughness===.35,'Removing an image preserves the explicit factor');

// A source with no color or normal map must retain its authored PBR UV set.
// Deliberately use one packed image so altering a single slot can expose leaks.
const orm=new CanvasTexture(pixels(16,'#80552a'));
orm.channel=1;
orm.wrapS=orm.wrapT=RepeatWrapping;
orm.repeat.set(2,3);
orm.offset.set(.125,-.25);
orm.updateMatrix();
const geometry=new BoxGeometry();
geometry.setAttribute('uv1',geometry.attributes.uv.clone());
const scene=new Scene();
const box=new Mesh(geometry,new MeshStandardMaterial({
  roughnessMap:orm,metalnessMap:orm,aoMap:orm,roughness:.65,metalness:.4,aoMapIntensity:.5
}));
box.name='Packed';
scene.add(box);
const binary=await new GLTFExporter().parseAsync(scene,{binary:true});
const {objectId:packed}=await io.importFiles([new File([binary],'packed.glb',{type:'model/gltf-binary'})]);
await ready();
const source=runtime.objectMap.get(packed).getObjectByName('Packed');
const partKey=source.userData.cm3dImportedElement.sourceKey;
parts.select(packed,partKey);
const authored=source.material.aoMap;
check(authored.channel===1 && authored.matrix.equals(orm.matrix),'Fixture includes authored UV1 transform');
check(store.setImportedTextureTransform(packed,partKey,grid).ok,'PBR-only material can be tiled');
check(store.setImportedTexture(packed,partKey,'ao',image(4,'#aaa')).ok,'Replace embedded AO');
await ready();
const edited=source.material;
check(edited.aoMapIntensity===1 && edited.roughness===.65 && edited.metalness===.4,'Full AO effect without changing source factors');
check(!edited.map && !edited.normalMap && edited.aoMap.image.width===4,'No invented color or relief');
check(edited.roughnessMap.image.width===16 && edited.metalnessMap.image.width===16,'Packed companions unchanged');
for (const slot of slots) {
  const tex=edited[slot];
  check(tex.channel===1 && tex.matrix.equals(edited.aoMap.matrix),'Linked UV1 retained for '+slot);
  check(tex.repeat.x===4 && tex.repeat.y===-4,'Tiling multiplies authored scale for '+slot);
}
check(store.removeImportedTexture(packed,partKey,'ao').ok,'Revert AO to packed source');
check(store.setImportedTextureTransform(packed,partKey,original).ok,'Restore authored UV mapping');
await ready();
check(source.material.aoMapIntensity===.5,'Restore authored occlusion strength');
check(source.material.aoMap.image.width===16 && source.material.aoMap.matrix.equals(orm.matrix),'Embedded AO restored');
console.log('PASS independent PBR slots, UV1, tiling, isolation, undo, removal, lock and project reload');

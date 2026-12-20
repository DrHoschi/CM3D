import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { OBJExporter } from 'three/addons/exporters/OBJExporter.js';
import { STLExporter } from 'three/addons/exporters/STLExporter.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { createExternalGltfObject, createExternalInterchangeObject } from '../model/project.js';
import { describeImportedStructure } from './imported-structure.js';

const EXTERNAL_GLTF_TYPE = 'external.gltf';
const EXTERNAL_INTERCHANGE_TYPE = 'external.interchange';
const GLTF_ASSET_KIND = 'model.gltf.bundle';
const INTERCHANGE_ASSET_KIND = 'model.interchange.source';
const extensionOf = name => String(name || '').split('.').pop()?.toLowerCase() || '';
const stripExtension = name => String(name || 'Importiertes Modell').replace(/\.(glb|gltf|obj|stl)$/i, '') || 'Importiertes Modell';
const normalizePath = value => decodeURIComponent(String(value || '')).replace(/\\/g, '/').replace(/[?#].*$/, '').replace(/^\.\//, '').replace(/^\/+/, '');
const basename = value => normalizePath(value).split('/').pop() || '';
const isEmbeddedUrl = value => /^(data:|blob:)/i.test(String(value || ''));
function mimeForName(name, fallback = '') { if (fallback) return fallback; return ({glb:'model/gltf-binary',gltf:'model/gltf+json',bin:'application/octet-stream',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',ktx2:'image/ktx2',obj:'text/plain',stl:'model/stl'})[extensionOf(name)] || 'application/octet-stream'; }
function fileToDataUrl(file) { return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onerror=()=>reject(reader.error||new Error(`Datei konnte nicht gelesen werden: ${file?.name||'unbekannt'}`));reader.onload=()=>resolve(String(reader.result||''));reader.readAsDataURL(file);}); }
function dataUrlToArrayBuffer(dataUrl) { const comma=String(dataUrl||'').indexOf(',');if(comma<0)throw new Error('Ungültige eingebettete Asset-Daten.');const header=dataUrl.slice(0,comma),payload=dataUrl.slice(comma+1);if(/;base64/i.test(header)){const raw=atob(payload),bytes=new Uint8Array(raw.length);for(let i=0;i<raw.length;i+=1)bytes[i]=raw.charCodeAt(i);return bytes.buffer;}return new TextEncoder().encode(decodeURIComponent(payload)).buffer; }
const dataUrlToText = dataUrl => new TextDecoder().decode(dataUrlToArrayBuffer(dataUrl));
function bundleLookup(files){const byPath=new Map(),byBase=new Map(),duplicateBase=new Set();for(const file of files){for(const path of [file.path,file.name].filter(Boolean).map(normalizePath))if(path)byPath.set(path,file);const base=basename(file.name||file.path);if(!base)continue;if(byBase.has(base)&&byBase.get(base)!==file)duplicateBase.add(base);else byBase.set(base,file);}for(const base of duplicateBase)byBase.delete(base);return uri=>byPath.get(normalizePath(uri))||byBase.get(basename(uri))||null;}
function externalUrisFromGltfText(text){let json;try{json=JSON.parse(text);}catch{throw new Error('Die ausgewählte GLTF-Datei enthält kein gültiges JSON.');}const uris=[];for(const buffer of json.buffers||[])if(buffer?.uri&&!isEmbeddedUrl(buffer.uri))uris.push(buffer.uri);for(const image of json.images||[])if(image?.uri&&!isEmbeddedUrl(image.uri))uris.push(image.uri);return [...new Set(uris)];}
function safeFileBase(value){const clean=String(value||'cm3d-export').replace(/\.(glb|gltf|obj|stl)$/i,'').replace(/[\\/:*?"<>|]+/g,'_').replace(/\s+/g,' ').trim();return clean||'cm3d-export';}
function downloadBlob(blob,fileName){const url=URL.createObjectURL(blob),anchor=document.createElement('a');anchor.href=url;anchor.download=fileName;anchor.style.display='none';document.body.appendChild(anchor);anchor.click();anchor.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}

// Work only on the export hierarchy. SkeletonUtils.clone keeps live material
// references, so copy changed materials before substituting sampler views.
function preparePbrMaps(root) {
  const materials=new WeakMap(), views=new WeakMap();
  function lossless(texture) {
    // The exporter inherits the encoding of the metallic input when packing G/B.
    // A JPEG here would blend independent data channels through chroma subsampling.
    if (texture?.userData.mimeType!=='image/jpeg') return texture;
    if (!views.has(texture)) {
      const copy=texture.clone();
      copy.userData.mimeType='image/png';
      views.set(texture,copy);
    }
    return views.get(texture);
  }
  function prepare(material) {
    if (!material?.isMeshStandardMaterial) return material;
    if (materials.has(material)) return materials.get(material);
    const metal=lossless(material.metalnessMap), ao=lossless(material.aoMap);
    let rough=lossless(material.roughnessMap);
    // UV1 and KHR_texture_transform can create multiple views of one packed
    // image. Reuse it instead of discarding its red AO channel and repacking.
    if (metal && rough && metal.image===rough.image && metal.channel===rough.channel &&
        metal.flipY===rough.flipY && metal.matrix.equals(rough.matrix)) rough=metal;
    let result=material;
    if (metal!==material.metalnessMap || rough!==material.roughnessMap || ao!==material.aoMap) {
      result=material.clone();
      result.metalnessMap=metal;
      result.roughnessMap=rough;
      result.aoMap=ao;
    }
    materials.set(material,result);
    return result;
  }
  root.traverse(node=>{
    if (node.material) node.material=Array.isArray(node.material)?node.material.map(prepare):prepare(node.material);
  });
}

export function installGltfInterchange(runtime,store){
 const pendingHydrations=new Set(),baseCreateNode=runtime.createNode.bind(runtime);const findAsset=assetId=>(store.project.assets||[]).find(asset=>asset?.assetId===assetId)||null;
 async function parseGltfAsset(asset){if(!asset||asset.kind!==GLTF_ASSET_KIND)throw new Error('GLB/GLTF-Asset fehlt oder besitzt einen unbekannten Typ.');const files=Array.isArray(asset.files)?asset.files:[],entry=files.find(file=>normalizePath(file.path||file.name)===normalizePath(asset.entryFile))||files.find(file=>basename(file.name)===basename(asset.entryFile));if(!entry)throw new Error(`GLB/GLTF-Einstiegsdatei fehlt: ${asset.entryFile||'unbekannt'}`);const resolveBundleFile=bundleLookup(files),manager=new THREE.LoadingManager();manager.setURLModifier(url=>{if(isEmbeddedUrl(url))return url;const file=resolveBundleFile(url);if(!file)throw new Error(`Zusatzdatei fehlt: ${normalizePath(url)}. Bitte GLTF und alle referenzierten BIN-/Texturdateien gemeinsam auswählen.`);return file.dataUrl;});const loader=new GLTFLoader(manager);if(asset.format==='glb')return loader.parseAsync(dataUrlToArrayBuffer(entry.dataUrl),'');if(asset.format!=='gltf')throw new Error(`Nicht unterstütztes GLB/GLTF-Format: ${asset.format||'unbekannt'}`);const text=dataUrlToText(entry.dataUrl),missing=externalUrisFromGltfText(text).filter(uri=>!resolveBundleFile(uri));if(missing.length)throw new Error(`GLTF benötigt zusätzliche Datei(en): ${missing.join(', ')}. Bitte gemeinsam mit der GLTF-Datei auswählen.`);return loader.parseAsync(text,'');}
 function parseInterchangeAsset(asset){if(!asset||asset.kind!==INTERCHANGE_ASSET_KIND||!['obj','stl'].includes(asset.format))throw new Error('OBJ/STL-Asset fehlt oder besitzt einen unbekannten Typ.');if(asset.format==='obj'){const root=new OBJLoader().parse(dataUrlToText(asset.dataUrl));return root;}const geometry=new STLLoader().parse(dataUrlToArrayBuffer(asset.dataUrl));geometry.computeVertexNormals();const material=new THREE.MeshStandardMaterial({color:0xb8bcc2,metalness:0,roughness:0.6});const mesh=new THREE.Mesh(geometry,material);mesh.name=stripExtension(asset.originalName);return mesh;}
 function registerPickables(root,objectId){root.traverse(child=>{if(child.isMesh||child.isLine||child.isPoints){child.userData.cm3dObjectId=objectId;runtime.pickables.push(child);}});}
 function scheduleHydration(node,object,content){const asset=findAsset(object.data?.assetId);if(!asset){node.userData.cm3dExternalError='Asset fehlt';return;}let task;task=Promise.resolve().then(async()=>{const imported=object.type===EXTERNAL_GLTF_TYPE?SkeletonUtils.clone((await parseGltfAsset(asset)).scene):parseInterchangeAsset(asset);if(runtime.objectMap.get(object.objectId)!==node)return;imported.name=imported.name||object.name;imported.userData.cm3dImportedRoot=true;content.add(imported);let descriptors=[];if(object.type===EXTERNAL_GLTF_TYPE)descriptors=describeImportedStructure(imported,object.objectId);registerPickables(imported,object.objectId);runtime.syncSelection();runtime.updateCameraRange();if(descriptors.length)store.emit('externalImportedStructure',{objectId:object.objectId,assetId:asset.assetId,descriptors});store.emit('externalAssetReady',{objectId:object.objectId,assetId:asset.assetId,format:object.data?.sourceFormat});}).catch(error=>{node.userData.cm3dExternalError=error?.message||String(error);console.error('CM3D externes 3D-Asset konnte nicht geladen werden.',error);store.emit('externalAssetError',{objectId:object.objectId,assetId:asset.assetId,error});}).finally(()=>pendingHydrations.delete(task));pendingHydrations.add(task);}
 runtime.createNode=object=>{
   const node=baseCreateNode(object);
   if([EXTERNAL_GLTF_TYPE,EXTERNAL_INTERCHANGE_TYPE].includes(object.type)){
     // Keep the offset outside the imported hierarchy so all source paths,
     // part transforms and shared GLB data remain independent of this pivot.
     const content=new THREE.Group();
     content.userData.cm3dAssetSpace=true;
     content.position.copy(object.transform.pivot).negate();
     node.add(content);
     scheduleHydration(node,object,content);
   }
   return node;
 };
 async function importFiles(fileList){const files=[...(fileList||[])].filter(Boolean),entries=files.filter(file=>['glb','gltf'].includes(extensionOf(file.name)));if(!entries.length)throw new Error('Bitte eine .glb- oder .gltf-Datei auswählen.');if(entries.length!==1)throw new Error('Bitte pro Import genau ein GLB- oder GLTF-Hauptmodell auswählen.');const entryFile=entries[0],records=await Promise.all(files.map(async file=>({name:file.name,path:file.webkitRelativePath||file.name,mimeType:mimeForName(file.name,file.type),size:Number(file.size||0),dataUrl:await fileToDataUrl(file)}))),assetId=`asset_${crypto.randomUUID()}`,format=extensionOf(entryFile.name),asset={assetId,kind:GLTF_ASSET_KIND,format,entryFile:entryFile.webkitRelativePath||entryFile.name,originalName:entryFile.name,importedAt:new Date().toISOString(),files:records,extensions:{}};const parsed=await parseGltfAsset(asset);if(!parsed?.scene)throw new Error('Das GLB/GLTF-Modell enthält keine ladbare Szene.');const before=store.snapshot(),object=createExternalGltfObject(store.project,assetId,stripExtension(entryFile.name));object.data.sourceFormat=format;store.project.assets??=[];store.project.assets.push(asset);store.project.scene.objects[object.objectId]=object;store.project.scene.rootObjectIds.push(object.objectId);store.touch();store.select(object.objectId,false);store.pushHistory(before,'GLB/GLTF importieren');store.emit('projectChanged');store.emit('selectionChanged');return{objectId:object.objectId,assetId,format,fileName:entryFile.name,fileCount:records.length};}
 async function importInterchangeFile(file){const format=extensionOf(file?.name);if(!['obj','stl'].includes(format))throw new Error('Bitte eine .obj- oder .stl-Datei auswählen.');const dataUrl=await fileToDataUrl(file),assetId=`asset_${crypto.randomUUID()}`,asset={assetId,kind:INTERCHANGE_ASSET_KIND,format,originalName:file.name,mimeType:mimeForName(file.name,file.type),size:Number(file.size||0),dataUrl,importedAt:new Date().toISOString(),extensions:{}};parseInterchangeAsset(asset);const before=store.snapshot(),object=createExternalInterchangeObject(store.project,assetId,format,stripExtension(file.name));store.project.assets??=[];store.project.assets.push(asset);store.project.scene.objects[object.objectId]=object;store.project.scene.rootObjectIds.push(object.objectId);store.touch();store.select(object.objectId,false);store.pushHistory(before,`${format.toUpperCase()} importieren`);store.emit('projectChanged');store.emit('selectionChanged');return{objectId:object.objectId,assetId,format,fileName:file.name};}
 async function waitForHydration(){if(pendingHydrations.size)await Promise.all([...pendingHydrations]);await runtime.waitForImportedTextures?.();}
 function selectionRootIds(){const selected=[...new Set(store.selection.selectedObjectIds)].filter(id=>store.getObject(id)),selectedSet=new Set(selected);return selected.filter(id=>{let parent=store.getObject(id)?.parentId??null;while(parent){if(selectedSet.has(parent))return false;parent=store.getObject(parent)?.parentId??null;}return true;});}
 function cloneAtWorldTransform(node){node.updateWorldMatrix(true,true);const clone=SkeletonUtils.clone(node),p=new THREE.Vector3(),q=new THREE.Quaternion(),s=new THREE.Vector3();node.matrixWorld.decompose(p,q,s);clone.position.copy(p);clone.quaternion.copy(q);clone.scale.copy(s);clone.updateMatrix();return clone;}
 // GLTF uses the node origin as its pivot. Rebase only the export copy,
 // compensating both its geometry and its direct children in local space.
 function bakeStaticOrigin(node) {
   const ref=node.userData?.cm3dImportedElement;
   if(!ref) return;
   const point=store.getObject(ref.rootObjectId)?.data?.importedOverrides?.pivots?.[ref.sourceKey];
   if(!point || ![point.x,point.y,point.z].every(Number.isFinite)) return;
   if(node.isBone || node.isSkinnedMesh || node.isInstancedMesh || node.morphTargetInfluences?.length) return;
   const shift=new THREE.Vector3().copy(point);
   if(node.geometry) node.geometry=node.geometry.clone().translate(-shift.x,-shift.y,-shift.z);
   node.position.add(shift.clone().multiply(node.scale).applyQuaternion(node.quaternion));
   node.updateMatrix();
   for(const child of node.children) {
     child.position.sub(shift);
     child.updateMatrix();
   }
 }
 function exportClone(scope='scene'){const root=new THREE.Group();root.name=scope==='selection'?'CM3D_Selection_Export':'CM3D_Export';runtime.modelRoot.updateWorldMatrix(true,true);if(scope==='selection'){const ids=selectionRootIds();if(!ids.length)throw new Error('Bitte mindestens ein Objekt für den Auswahl-Export auswählen.');for(const id of ids){const node=runtime.objectMap.get(id);if(node)root.add(cloneAtWorldTransform(node));}}else for(const child of runtime.modelRoot.children)root.add(SkeletonUtils.clone(child));const remove=new Set();root.traverse(node=>{const objectId=node.userData?.cm3dObjectId;if(node.userData?.cm3dSketchPlane||node.userData?.cm3dSketchPreview)remove.add(node);if(objectId&&store.getObject(objectId)?.type==='sketch')remove.add(node);});for(const node of remove)if(node.parent&&!remove.has(node.parent))node.parent.remove(node);root.traverse(node=>{bakeStaticOrigin(node);for(const key of Object.keys(node.userData||{}))if(key.startsWith('cm3d'))delete node.userData[key];});return root;}
 function normalizeExportDescriptor(descriptor={}){const format=String(descriptor.format||'glb').toLowerCase();if(!['glb','gltf','obj','stl'].includes(format))throw new Error(`Unbekanntes Exportformat: ${format}`);const scope=descriptor.scope==='selection'?'selection':'scene',units=descriptor.units||'m',scale=Number(descriptor.scale??1);if(units!=='m'||scale!==1)throw new Error('RB-08 unterstützt aktuell ausschließlich Meter mit Maßstab 1.');return{scope,format,fileName:safeFileBase(descriptor.fileName||store.project.project?.name||'cm3d-export'),units,scale,transformPolicy:descriptor.transformPolicy||'preserve-world-root-transform',hierarchyPolicy:descriptor.hierarchyPolicy||'preserve-descendants',materialPolicy:format==='stl'?'geometry-only':descriptor.materialPolicy||'adapter-supported'};}
 async function exportWithDescriptor(descriptor={}){await waitForHydration();const normalized=normalizeExportDescriptor(descriptor),root=exportClone(normalized.scope);let renderableCount=0;root.traverse(node=>{if(node.isMesh||node.isLine||node.isPoints)renderableCount+=1;});if(!renderableCount)throw new Error('Der Export enthält keine exportierbare 3D-Geometrie.');let blob;if(['glb','gltf'].includes(normalized.format)){preparePbrMaps(root);const result=await new GLTFExporter().parseAsync(root,{binary:normalized.format==='glb',onlyVisible:true,trs:false,includeCustomExtensions:false});blob=normalized.format==='glb'?new Blob([result],{type:'model/gltf-binary'}):new Blob([typeof result==='string'?result:JSON.stringify(result,null,2)],{type:'model/gltf+json'});}else if(normalized.format==='obj'){const text=new OBJExporter().parse(root);blob=new Blob([text],{type:'text/plain'});}else{const binary=new STLExporter().parse(root,{binary:true});blob=new Blob([binary],{type:'model/stl'});}const fileName=`${normalized.fileName}.${normalized.format}`;downloadBlob(blob,fileName);return{...normalized,fileName,bytes:blob.size,renderableCount};}
 const exportScene=options=>exportWithDescriptor(options);
 return{importFiles,importInterchangeFile,exportScene,exportWithDescriptor,normalizeExportDescriptor,waitForHydration,objectType:EXTERNAL_GLTF_TYPE,assetKind:GLTF_ASSET_KIND,interchangeObjectType:EXTERNAL_INTERCHANGE_TYPE,interchangeAssetKind:INTERCHANGE_ASSET_KIND};
}

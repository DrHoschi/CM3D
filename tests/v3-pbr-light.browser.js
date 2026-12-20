// A packed ORM strip makes each channel distinguishable in the rendered image.
// The four patches are matte, occluded, glossy and metallic respectively.
import { AmbientLight, DirectionalLight, Mesh, OrthographicCamera, PlaneGeometry, Scene, WebGLRenderTarget } from 'three';
import { createSampleFile } from '../src/ui/phone-sample.js';

const {store,runtime,gltfInterchange:io,importedStructureUI:parts}=window.cm3d;
const check=(ok,message)=>{if (!ok) throw Error(message);};
const {objectId:id}=await io.importFiles([await createSampleFile()]);
await io.waitForHydration();
const node=runtime.objectMap.get(id).getObjectByName('Rechts');
const key=node.userData.cm3dImportedElement.sourceKey;
parts.select(id,key);
function strip(name,...colors) {
  const img=document.createElement('canvas');
  img.width=32;
  img.height=8;
  const ctx=img.getContext('2d');
  colors.forEach((color,i)=>{
    ctx.fillStyle=color;
    ctx.fillRect(i*32/colors.length,0,32/colors.length,8);
  });
  return {mimeType:'image/png',dataUrl:img.toDataURL(),name:name+'.png'};
}
store.setImportedBaseColorTexture(id,key,strip('white','#ffffff'));
store.setImportedNormalMapTexture(id,key,strip('flat','#8080ff'));
const orm=strip('orm','#ffff00','#40ff00','#ff5000','#ffffff');
for (const slot of ['ao','roughness','metalness']) {
  check(store.setImportedTexture(id,key,slot,orm).ok,'Apply '+slot);
}
await io.waitForHydration();

const {renderer}=runtime;
const scene=new Scene(), camera=new OrthographicCamera(-1,1,1,-1,.1,4);
camera.position.z=2;
const quad=new Mesh(new PlaneGeometry(2,2),node.material);
const light=new DirectionalLight(0xffffff,1);
light.position.set(0,0,1);
const ambient=new AmbientLight(0xffffff,2);
scene.add(quad,ambient,light);
const target=new WebGLRenderTarget(32,8);
const initial=renderer.getRenderTarget();
const data=new Uint8Array(32*8*4);
function sample(direct) {
  ambient.visible=!direct;
  light.visible=direct;
  renderer.setRenderTarget(target);
  renderer.render(scene,camera);
  renderer.readRenderTargetPixels(target,0,0,32,8,data);
  return [4,12,20,28].map(x=>data[4*(32*4+x)]);
}
try {
  const [matte,shadow,gloss,metal]=sample(false);
  check(matte>50 && Math.abs(shadow/matte-.25)<.04,'R controls ambient occlusion in linear space '+[matte,shadow]);
  check(Math.abs(matte-gloss)<4 && metal<matte*.1,'B removes diffuse light from metal '+[matte,gloss,metal]);
  const [base,occluded,highlight,reflection]=sample(true);
  check(base>30 && Math.abs(base-occluded)<4,'AO preserves direct light '+[base,occluded]);
  check(highlight>base+20,'G controls highlight sharpness '+[base,highlight]);
  check(reflection>0 && reflection<base*.6,'B changes direct reflection '+[base,reflection]);
} finally {
  renderer.setRenderTarget(initial);
  target.dispose();
  quad.geometry.dispose();
}
console.log('PASS rendered PBR channels under ambient and directional light');

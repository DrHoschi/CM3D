// Measure actual shaded pixels. Matching UV matrices alone cannot prove that
// the tangent-space normal reverses on every other tile.
import { DirectionalLight, Mesh, OrthographicCamera, PlaneGeometry, Scene, WebGLRenderTarget } from 'three';
import { createSampleFile } from '../src/ui/phone-sample.js';

const {store,runtime,gltfInterchange:io,importedStructureUI:parts}=window.cm3d;
const check=(ok,message)=>{if (!ok) throw Error(message);};
const {objectId:id}=await io.importFiles([await createSampleFile()]);
await io.waitForHydration();
const node=runtime.objectMap.get(id).getObjectByName('Rechts');
const key=node.userData.cm3dImportedElement.sourceKey;
parts.select(id,key);
function flat(color) {
  const img=document.createElement('canvas');
  img.width=img.height=8;
  const ctx=img.getContext('2d');
  ctx.fillStyle=color;
  ctx.fillRect(0,0,8,8);
  return {mimeType:'image/png',dataUrl:img.toDataURL(),name:'test.png'};
}
store.setImportedBaseColorTexture(id,key,flat('#ffffff'));
store.setImportedNormalMapTexture(id,key,flat('#c7c7cf'));
await io.waitForHydration();
const renderer=runtime.renderer;
const scene=new Scene(), camera=new OrthographicCamera(-1,1,1,-1,.1,4);
camera.position.z=2;
const quad=new Mesh(new PlaneGeometry(2,2),node.material);
const light=new DirectionalLight(0xffffff,1);
scene.add(quad,light);
const target=new WebGLRenderTarget(32,32);
const initial=renderer.getRenderTarget();
const data=new Uint8Array(32*32*4);
function sample(axis) {
  light.position.set(axis==='U'?1:0,axis==='V'?-1:0,0.5);
  renderer.setRenderTarget(target);
  renderer.render(scene,camera);
  renderer.readRenderTargetPixels(target,0,0,32,32,data);
  const at=(x,y)=>data[4*(32*y+x)];
  return [at(8,8),axis==='U'?at(24,8):at(8,24)];
}
try {
  const grid={scale:100,rotation:0,offsetU:0,offsetV:0,tilesU:2,tilesV:2};
  for (const axis of ['U','V']) {
    const mirror='mirror'+axis, alternate='alternate'+axis;
    const set=options=>check(store.setImportedTextureTransform(id,key,{...grid,...options}).ok,'Apply sampling mode');
    set({});
    const [a,b]=sample(axis);
    check(a>20 && Math.abs(a-b)<3,axis+' uniform light on a repeated slope '+[a,b]);
    set({[alternate]:true});
    const [first,second]=sample(axis);
    check(Math.abs(first-a)<3 && first>second+15,axis+' odd tile must face away from light '+[first,second]);
    set({[alternate]:true,[mirror]:true});
    const [flipped,restored]=sample(axis);
    check(Math.abs(flipped-second)<3 && Math.abs(restored-first)<3,axis+' flipped starting direction');
    set({[mirror]:true});
    const [c,d]=sample(axis);
    check(Math.abs(c-d)<3 && a>c+15,axis+' flip the entire slope '+[c,d]);
  }
} finally {
  renderer.setRenderTarget(initial);
  target.dispose();
  quad.geometry.dispose();
}
console.log('PASS rendered normal directions for regular, alternating and globally reflected U and V tiles');

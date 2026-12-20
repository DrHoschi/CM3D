// Run from the editor with await import('./tests/v3-pivot-snap.browser.js').
import { Box3, BufferGeometry, Group, Mesh, PerspectiveCamera, Vector3 } from 'three';
import { createPivotSnap } from '../src/runtime-three/pivot-snap.js';

const check=(condition,message)=>{ if (!condition) throw Error(message); };
const width=900, height=800;
const v=(x,y,z)=>new Vector3(x,y,z);
const camera=new PerspectiveCamera(43,width/height,.1,80);
const parent=new Group(), group=new Group();
parent.position.set(-.2,.3,.5);
parent.rotation.y=.27;
parent.scale.set(1.3,1,.8);
parent.add(group);
group.rotation.x=.11;
const box=new Box3(v(-1,-1,-1),v(1,1,1));
const project=p=>{
  const ndc=p.clone().applyMatrix4(group.matrixWorld).project(camera);
  return [(1+ndc.x)*width/2,(1-ndc.y)*height/2];
};
const snap=()=>createPivotSnap(group,box,camera,width,height);
function test(tool,p,kind) {
  const match=tool.pick(...project(p));
  check(match?.kind===kind && match.point.distanceTo(p)<1e-6,'Missing '+kind+' at '+p.toArray());
}

camera.position.set(5,3.8,4);
camera.lookAt(parent.position);
const guides=snap();
check(guides.points.length===27,'All box targets visible');
test(guides,v(1,-1,1),'Ecke');
test(guides,v(1,0,1),'Kantenmitte');
test(guides,v(1,0,0),'Flächenmitte');
test(guides,v(0,0,0),'Zentrum');
test(guides,v(.53,-1,1),'Kante');
check(!guides.pick(10,10),'Free motion outside tolerance');
const [x,y]=project(v(1,-1,1));
check(guides.pick(x+8,y-5)?.kind==='Ecke','Finger tolerance in CSS pixels');
const roof=new Mesh(new BufferGeometry().setFromPoints([v(-1,-1,0),v(1,-1,0),v(0,1,0)]));
roof.position.z=.42;
group.add(roof);
const ridge=snap();
test(ridge,v(0,1,.42),'Ecke');
test(ridge,v(-.5,0,.42),'Kantenmitte');
test(ridge,v(-.23,.54,.42),'Kante');
for (let i=0;i<270;i++) group.add(roof.clone());
const large=snap();
check(large.points.length===27,'Large assembly uses bounded guide set');
test(large,v(1,-1,1),'Ecke');

group.clear();
parent.rotation.y=group.rotation.x=0;
parent.position.setScalar(0);
camera.position.set(0,0,6);
camera.lookAt(0,0,0);
test(snap(),v(0,0,1),'Flächenmitte');
const flat=createPivotSnap(group,new Box3(v(-1,-1,0),v(1,1,0)),camera,width,height);
check(flat.points.length===9,'Single layer of guides on a planar part');
test(flat,v(0,0,0),'Zentrum');
test(flat,v(-1,.35,0),'Kante');
camera.position.set(0,0,0);
camera.lookAt(0,0,-1);
const inside=snap();
check(inside.points.every(p=>Number.isFinite(p.x+p.y)),'No invalid projected targets behind camera');
check(!createPivotSnap(group,new Box3(),camera,width,height).pick(0,0),'No empty bounds target');
roof.geometry.dispose();
roof.material.dispose();
console.log('PASS local pivot targets, perspective edges, nested meshes and 271-part fallback');

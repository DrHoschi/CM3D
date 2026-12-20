import { EdgesGeometry, Matrix4, Vector3, Vector4 } from 'three';

const pointRadius = 15, edgeRadius = 11;
const labels = ['Ecke', 'Kantenmitte', 'Flächenmitte', 'Zentrum'];

// Sharp edges add e.g. roof slopes to the box guides. Do not spend a drag
// building or scanning an edge list for a whole, highly detailed building.
function geometryEdges(node) {
  const meshes = [], edges = [];
  let triangles = 0;
  node.traverseVisible(child => {
    if (!child.isMesh || child.isSkinnedMesh || child.isInstancedMesh || child.morphTargetInfluences?.length) return;
    const geometry = child.geometry;
    if (!geometry?.attributes?.position) return;
    triangles += (geometry.index ?? geometry.attributes.position).count / 3;
    if (meshes.length <= 16) meshes.push(child);
  });
  if (triangles > 1600 || meshes.length > 16) return edges;
  const inverse = node.matrixWorld.clone().invert();
  for (const mesh of meshes) {
    const local = new Matrix4().multiplyMatrices(inverse, mesh.matrixWorld);
    const geometry = new EdgesGeometry(mesh.geometry, 25);
    const positions = geometry.attributes.position;
    if (edges.length + positions.count / 2 > 256) {
      geometry.dispose();
      return [];
    }
    const vertex = i => new Vector3().fromBufferAttribute(positions,i).applyMatrix4(local);
    for (let i=0; i<positions.count; i+=2) edges.push([vertex(i),vertex(i+1)]);
    geometry.dispose();
  }
  return edges;
}

// Coordinates are in the selected node's local axes. Freeze the projection
// once per drag. Pointer coordinates and tolerances use CSS pixels, not DPR.
export function createPivotSnap(node, box, camera, width, height) {
  const points = [], anchors = [], edges = [];
  if (!node || !box || box.isEmpty() || width <= 0 || height <= 0) return {points, pick:()=>null};
  camera.updateWorldMatrix(true,false);
  node.updateWorldMatrix(true,true);
  const clip = new Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    .multiply(node.matrixWorld);
  const project = p => new Vector4(p.x,p.y,p.z,1).applyMatrix4(clip);
  const screen = v => ({
    x:(1+v.x/v.w)*width/2, y:(1-v.y/v.w)*height/2,
    w:v.w, depth:camera.isOrthographicCamera ? v.z/v.w : v.w
  });

  function anchor(point, kind, guide) {
    const v = project(point);
    if (v.w<=0 || Math.abs(v.z)>v.w) return;
    const p = screen(v);
    if (p.x<0 || p.x>width || p.y<0 || p.y>height) return;
    if (guide) points.push({x:p.x,y:p.y,kind});
    anchors.push({...p,point,kind,radius:guide ? pointRadius : 9});
  }

  function edge(start,end,guide) {
    const av = project(start), bv = project(end);
    // Clip in homogeneous coordinates before dividing by w. This also handles
    // a camera inside the model, with the back half of a segment out of view.
    let low=0, high=1;
    for (const sign of [-1,1]) {
      const a=av.w+sign*av.z, b=bv.w+sign*bv.z;
      if (a<0 && b<0) return;
      if (a<0) low=a/(a-b);
      if (b<0) high=a/(a-b);
    }
    const from = start.clone().lerp(end, low), to = start.clone().lerp(end, high);
    const a=screen(project(from)), b=screen(project(to));
    const dx=b.x-a.x, dy=b.y-a.y, lengthSq=dx*dx+dy*dy;
    if (!(lengthSq>1 && Number.isFinite(lengthSq))) return;
    edges.push({from,to,a,b,dx,dy,lengthSq,radius:guide ? edgeRadius : 8});
    if (!guide) {
      anchor(start,'Ecke',false);
      anchor(end,'Ecke',false);
      if (lengthSq>36*36) anchor(start.clone().lerp(end,.5),'Kantenmitte',false);
    }
  }

  const middle=box.getCenter(new Vector3());
  // Flat parts have only one layer of guides. A coincident face center
  // should still be identified as the center of the selected object.
  const steps=axis=>box.min[axis]===box.max[axis] ? [box.min[axis]] : [box.min[axis],middle[axis],box.max[axis]];
  const xs=steps('x'), ys=steps('y'), zs=steps('z');
  for (const x of xs) for (const y of ys) for (const z of zs) {
    const p = new Vector3(x,y,z);
    const n = Number(x===xs[1])+Number(y===ys[1])+Number(z===zs[1]);
    anchor(p,p.equals(middle) ? 'Zentrum' : labels[n],true);
    if (n) continue;
    // Each corner only generates the edges leading towards the maximum.
    for (const axis of ['x','y','z']) if (p[axis] < box.max[axis]) {
      const end = p.clone();
      end[axis] = box.max[axis];
      edge(p,end,true);
    }
  }
  for (const [start,end] of geometryEdges(node)) edge(start,end,false);

  function pick(x,y) {
    let best=null, distanceSq=Infinity, depth=Infinity;
    function consider(d,z,point,kind) {
      // Prefer the front target on coincident projections. Identical depths
      // retain the explicit guide ahead of a duplicate mesh feature.
      if (d<distanceSq-1e-6 || (Math.abs(d-distanceSq)<1e-6 && z<depth-1e-9)) {
        best={point,kind};
        distanceSq=d;
        depth=z;
      }
    }
    for (const p of anchors) {
      const d=(x-p.x)**2+(y-p.y)**2;
      if (d<=p.radius**2) consider(d,p.depth,p.point,p.kind);
    }
    if (best) return {point:best.point.clone(),kind:best.kind};
    for (const {from,to,a,b,dx,dy,lengthSq,radius} of edges) {
      const u=Math.max(0,Math.min(1,((x-a.x)*dx+(y-a.y)*dy)/lengthSq));
      const d=(x-a.x-u*dx)**2+(y-a.y-u*dy)**2;
      if (d>radius**2) continue;
      // Convert the parameter on the projected line back to the original
      // segment. Simple 3D interpolation at u drifts on foreshortened edges.
      const t=u*a.w/((1-u)*b.w+u*a.w);
      consider(d,a.depth+(b.depth-a.depth)*t,from.clone().lerp(to,t),'Kante');
    }
    return best;
  }
  return {points,pick};
}

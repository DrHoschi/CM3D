import { BoxGeometry, CanvasTexture, Mesh, MeshStandardMaterial, Scene, SRGBColorSpace } from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';

function crateTexture(normal) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const strip = (color, x, y, w, h) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  for (let y = 0; y < 256; y += 64) {
    strip(normal ? '#8080ff' : ['#985e39','#905532','#a16842','#945c38'][y / 64], 0,y,256,64);
    for (let i = y + 3; i < y + 62; i++) {
      ctx.strokeStyle = normal ? (i % 2 ? '#808aff' : '#8076ff') :
        (Math.sin(i * 8) > 0 ? '#3d1c0c23' : '#ffc58124');
      ctx.beginPath();
      ctx.moveTo(0,i);
      ctx.bezierCurveTo(85,i + 4*Math.sin(i/5),160,i + 5*Math.cos(i/6),256,i);
      ctx.stroke();
    }
    strip(normal ? '#80cde5' : '#46291c', 0,y,256,2);
    strip(normal ? '#8044f0' : '#c28758', 0,y+2,256,1);
  }
  for (const x of [6, 236]) {
    strip(normal ? '#8080ff' : '#302d2b', x,0,14,256);
    strip(normal ? '#28a0dc' : '#645f59', x,0,2,256);
    strip(normal ? '#d480de' : '#171516', x+12,0,2,256);
    for (let y = 12; y < 256; y += 58) {
      strip(normal ? '#80cced' : '#837971', x+4,y,6,6);
      strip(normal ? '#8054f6' : '#131416', x+4,y+2,6,5);
    }
  }
  const texture = new CanvasTexture(canvas);
  if (!normal) texture.colorSpace = SRGBColorSpace;
  return texture;
}

// Use the regular GLB importer and deliberately share the material until a part is edited.
export async function createSampleFile() {
  const scene = new Scene();
  const geometry = new BoxGeometry(0.68, 0.66, 0.56);
  // Match the position buffer's precision so the bottom is exactly at local Y = 0.
  geometry.translate(0, Math.fround(0.33), 0);
  const material = new MeshStandardMaterial({
    name: 'Holz mit Eisenbeschlägen', map: crateTexture(false), normalMap: crateTexture(true), roughness: 0.82
  });
  for (const x of [-0.5, 0.5]) {
    const crate = new Mesh(geometry, material);
    crate.name = x < 0 ? 'Links' : 'Rechts';
    crate.position.x = x;
    scene.add(crate);
  }
  const data = await new GLTFExporter().parseAsync(scene, { binary: true });
  return new File([data], 'Zwei Kisten.glb', { type: 'model/gltf-binary' });
}

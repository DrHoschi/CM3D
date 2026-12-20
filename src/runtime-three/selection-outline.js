import {
  Box3, Color, DoubleSide, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry,
  Scene, ShaderMaterial, Vector2, WebGLRenderTarget
} from 'three';

// Draw a two-tone rim around the actual silhouette, including cut-outs.
// The interior stays untouched so material edits remain color-accurate.
const fragmentShader = `
  uniform sampler2D mask;
  uniform vec2 pixel;
  varying vec2 coord;

  float contrast(float center, float radius) {
    vec2 d = radius * pixel;
    vec4 neighbors = vec4(
      texture2D(mask, coord + vec2(d.x, 0.)).r,
      texture2D(mask, coord - vec2(d.x, 0.)).r,
      texture2D(mask, coord + vec2(0., d.y)).r,
      texture2D(mask, coord - vec2(0., d.y)).r
    );
    vec2 high = max(neighbors.xy, neighbors.zw);
    vec2 low = min(neighbors.xy, neighbors.zw);
    return max(center,max(high.x,high.y)) - min(center,min(low.x,low.y));
  }

  void main() {
    float center = texture2D(mask, coord).r;
    float rim = smoothstep(0.06, 0.80, contrast(center, 1.3));
    float shadow = smoothstep(0.06, 0.88, contrast(center, 2.55));
    gl_FragColor = vec4(mix(vec3(0.025,0.10,0.16), vec3(0.24,0.90,1.), rim), max(rim, shadow * 0.84));
  }
`;

export class SelectionOutline extends Mesh {
  constructor() {
    const mask = new WebGLRenderTarget(1, 1, {depthBuffer:false, samples:4});
    super(new PlaneGeometry(2, 2), new ShaderMaterial({
      uniforms: { mask:{value:mask.texture}, pixel:{value:new Vector2()} },
      vertexShader: `
        varying vec2 coord;
        void main() {
          coord = uv;
          gl_Position = vec4(position.xy, 0., 1.);
        }
      `,
      fragmentShader, transparent:true, depthTest:false, depthWrite:false
    }));
    this.visible = false;
    this.raycast = () => {};
    this.renderOrder = 1000;
    this.frustumCulled = false;
    this.box = new Box3();
    this.mask = mask;
    this.view = new Matrix4();
    this.projection = new Matrix4();
    this.pass = new Scene();
    this.pass.matrixWorldAutoUpdate = false;
    this.pass.background = new Color(0);
    this.pass.overrideMaterial = new MeshBasicMaterial({side:DoubleSide, depthTest:false, depthWrite:false});
  }

  update({renderer,camera,width,height}, dirty) {
    if (!this.visible) return;
    camera.updateMatrixWorld();
    // Reuse the mask while idle. Its resolution follows CSS pixels, not
    // devicePixelRatio, to limit the cost of orbiting around large assemblies.
    const factor = Math.min(1, 1536 / Math.max(width,height));
    const w = Math.max(1, Math.round(width * factor));
    const h = Math.max(1, Math.round(height * factor));
    if (!dirty && this.mask.width === w && this.mask.height === h &&
        this.view.equals(camera.matrixWorldInverse) && this.projection.equals(camera.projectionMatrix)) return;
    this.mask.setSize(w,h);
    this.material.uniforms.pixel.value.set(1/width, 1/height);
    this.view.copy(camera.matrixWorldInverse);
    this.projection.copy(camera.projectionMatrix);
    const previous = renderer.getRenderTarget();
    // Borrow the selected subtree with its world matrices intact. Never
    // reparent it, replace its materials, or attach helpers to the model.
    this.pass.children.push(this.node);
    try {
      renderer.setRenderTarget(this.mask);
      renderer.render(this.pass,camera);
    } finally {
      this.pass.children.length = 0;
      renderer.setRenderTarget(previous);
    }
  }
}

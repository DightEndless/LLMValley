import * as THREE from "../vendor/three.module.min.js";

// One scene render, including the character outline stencil. Reuse its depth
// for contact shading and its colour mip chain for a small highlight halo.
export class ValleyLight {
  private readonly target: THREE.WebGLRenderTarget;
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly quad: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;

  static supported(renderer: THREE.WebGLRenderer): boolean {
    return renderer.extensions.has("EXT_color_buffer_float");
  }

  constructor(renderer: THREE.WebGLRenderer) {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    const samples: Int32Array = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES);
    const depth = new THREE.DepthTexture(1, 1, THREE.UnsignedInt248Type);
    depth.format = THREE.DepthStencilFormat;
    this.target = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType, depthTexture: depth, stencilBuffer: true,
      samples: Math.min(4, samples[0] ?? 0),
      generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false,
      uniforms: {
        source: { value: this.target.texture }, depths: { value: depth },
        clip: { value: new THREE.Vector2() }, pixel: { value: new THREE.Vector2() },
        pixelSlope: { value: 0 }, daylight: { value: 1 }, room: { value: false },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() { vUv=uv; gl_Position=vec4(position.xy,0.,1.); }
      `,
      fragmentShader: `
        uniform sampler2D source, depths;
        uniform vec2 clip, pixel;
        uniform float pixelSlope, daylight;
        uniform bool room;
        varying vec2 vUv;
        float distanceAt(vec2 uv) {
          return clip.x*clip.y/mix(clip.y,clip.x,texture2D(depths,uv).r);
        }
        // Choose the neighbour on the same face at voxel silhouettes.
        float slope(vec2 stride, float z) {
          float left=z-distanceAt(vUv-stride);
          float right=distanceAt(vUv+stride)-z;
          return abs(left)<abs(right)?left:right;
        }
        float contact(float z) {
          float unit=z*pixelSlope;
          vec3 n=normalize(vec3(slope(vec2(pixel.x,0.),z),slope(vec2(0.,pixel.y),z),unit));
          float radius=clamp(z*.021,.38,1.1);
          float strength=0.;
          vec2 dir=vec2(.924,.383);
          // Fixed taps, no time-dependent noise on the block edges.
          for(int i=0;i<16;i++){
            vec2 offset=round(dir*(.08+float(i)*.047)*radius/unit);
            vec3 delta=vec3(offset*unit,z-distanceAt(vUv+offset*pixel));
            float d=length(delta);
            strength+=max(0.,(dot(delta,n)-.009)/max(.01,d)-.055)*(1.-smoothstep(.15,1.,d/radius));
            dir=mat2(-.7374,.6755,-.6755,-.7374)*dir;
          }
          return min(strength*.16,.62);
        }
        float luma(vec3 c){return dot(c,vec3(.213,.715,.072));}
        void main(){
          float z=distanceAt(vUv);
          gl_FragColor=textureLod(source,vUv,0.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          vec3 c=gl_FragColor.rgb;
          float y=luma(c);
          vec3 lift=room?vec3(.49,.49,.59):vec3(.30,.31,.34);
          lift+=.13*(1.-smoothstep(14.,32.,z))*smoothstep(.14,.49,y);
          c+=lift*c*(1.-c)*mix(.16,1.,daylight);
          c=mix(vec3(luma(c)),c,1.+.06*daylight);
          c*=1.-contact(z)*vec3(.48,.46,.36)*mix(.6,1.,daylight);
          vec3 glow=textureLod(source,vUv,3.6).rgb;
          c+=vec3(1.,.94,.8)*smoothstep(.45,1.45,luma(glow))*.13*(1.-c)*smoothstep(.05,.65,y);
          gl_FragColor.rgb=c;
        }
      `,
    }));
    this.quad.frustumCulled = false;
  }

  draw(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, room: boolean, night: number): void {
    const { width, height } = renderer.domElement;
    if (!width || !height) return;
    const u = this.quad.material.uniforms;
    u.pixel.value.set(1 / width, 1 / height);
    u.clip.value.set(camera.near, camera.far);
    u.pixelSlope.value = 2 / (height * camera.projectionMatrix.elements[5]!);
    u.daylight.value = 1 - night;
    u.room.value = room;
    this.target.setSize(width, height);
    renderer.setRenderTarget(this.target);
    try {
      renderer.render(scene, camera);
    } finally {
      renderer.setRenderTarget(null);
    }
    renderer.render(this.quad, this.camera);
  }

  dispose(): void {
    this.target.dispose();
    this.quad.geometry.dispose();
    this.quad.material.dispose();
  }
}

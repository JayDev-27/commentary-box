// The last pass over the picture: a glow round bright things, a little contrast, soft corners.
import * as T from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const GRADE = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float time; varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + time) * 43758.5453); }
    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      float l = dot(c, vec3(.299, .587, .114));
      c = mix(c, c * c * (3. - 2. * c), .3);                                  // contrast
      c = mix(vec3(l), c, 1.08);
      c += mix(vec3(-.006, -.004, .028), vec3(.018, .006, -.012), smoothstep(.1, .8, l)); // cool shade, warm light
      vec2 q = vUv - .5;
      c *= 1. - .3 * smoothstep(.35, .95, length(q) * 1.25);
      c += (hash(gl_FragCoord.xy) - .5) * .018;
      gl_FragColor = vec4(c, 1.);
    }`,
};

export function makeFinish(renderer, scene, camera) {
  const target = new T.WebGLRenderTarget(2, 2, { type: T.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, target);
  const bloom = new UnrealBloomPass(new T.Vector2(2, 2), 0.26, 0.6, 1.0), grade = new ShaderPass(GRADE);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  composer.addPass(grade);
  return {
    render(time) { grade.uniforms.time.value = time % 10; composer.render(); },
    resize(w, h, ratio) { composer.setPixelRatio(ratio); composer.setSize(w, h); },
  };
}

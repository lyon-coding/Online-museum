// Soft reflections on polished floors (computers only).
// The room is rendered a second time from below the floor into a small texture;
// the floor material adds a blurred, angle-dependent share of it to its own colour.
import * as THREE from 'three';

export class FloorMirror {
  constructor() {
    this.target = new THREE.WebGLRenderTarget(64, 64, {
      type: THREE.HalfFloatType,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      samples: 0
    });
    this.camera = new THREE.PerspectiveCamera();
    this.enabled = true;
    this.uniforms = {
      tMirror: { value: this.target.texture },
      mirrorMatrix: { value: new THREE.Matrix4() },
      mirrorOn: { value: 1 }
    };
    this._pos = new THREE.Vector3();
    this._dir = new THREE.Vector3();
    this._look = new THREE.Vector3();
  }

  setSize(w, h) {
    this.target.setSize(Math.max(64, Math.round(w)), Math.max(64, Math.round(h)));
  }

  setEnabled(on) {
    this.enabled = on;
    this.uniforms.mirrorOn.value = on ? 1 : 0;
  }

  /** Makes a floor material reflective. strength: 0..1, blur: mip level of the reflection. */
  apply(material, strength, blur) {
    const u = this.uniforms;
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, u, { mirrorStrength: { value: strength }, mirrorBlur: { value: blur } });
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform mat4 mirrorMatrix;\nvarying vec4 vMirror;\nvarying vec3 vFloorPos;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvec4 floorPos = modelMatrix * vec4(transformed, 1.0);\nvFloorPos = floorPos.xyz;\nvMirror = mirrorMatrix * floorPos;');
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform sampler2D tMirror; uniform float mirrorStrength; uniform float mirrorBlur; uniform float mirrorOn;
          varying vec4 vMirror; varying vec3 vFloorPos;`
        )
        .replace(
          '#include <opaque_fragment>',
          `if (mirrorOn > 0.5) {
            vec2 muv = vMirror.xy / vMirror.w;
            vec3 toEye = normalize(cameraPosition - vFloorPos);
            // glossy floors reflect more at grazing angles
            float fres = 0.12 + 0.88 * pow(1.0 - clamp(toEye.y, 0.0, 1.0), 2.5);
            // the wood grain or stone veins break the reflection up a little
            float grain = diffuseColor.g;
            muv += (grain - 0.4) * 0.006;
            vec2 px = exp2(mirrorBlur) * 0.8 / vec2(textureSize(tMirror, 0));
            vec3 sum = textureLod(tMirror, muv, mirrorBlur).rgb * 0.28;
            sum += textureLod(tMirror, muv + px * vec2(1.0, 0.6), mirrorBlur).rgb * 0.12;
            sum += textureLod(tMirror, muv + px * vec2(-1.0, 0.6), mirrorBlur).rgb * 0.12;
            sum += textureLod(tMirror, muv + px * vec2(1.0, -0.6), mirrorBlur).rgb * 0.12;
            sum += textureLod(tMirror, muv + px * vec2(-1.0, -0.6), mirrorBlur).rgb * 0.12;
            sum += textureLod(tMirror, muv + px * vec2(0.0, 1.9), mirrorBlur).rgb * 0.12;
            sum += textureLod(tMirror, muv + px * vec2(0.0, -1.9), mirrorBlur).rgb * 0.12;
            float k = mirrorStrength * fres;
            outgoingLight = outgoingLight * (1.0 - k * 0.55) + min(sum, vec3(1.6)) * k;
          }
          #include <opaque_fragment>`
        );
    };
    material.customProgramCacheKey = () => 'floor-mirror';
  }

  /** Renders the reflection for the current camera. `hide`: objects left out of it. */
  render(renderer, scene, camera, hide) {
    if (!this.enabled) return;
    const cam = this.camera;
    camera.updateMatrixWorld();
    this._pos.setFromMatrixPosition(camera.matrixWorld);
    camera.getWorldDirection(this._dir);
    // the same view, mirrored in the floor plane y = 0
    cam.position.set(this._pos.x, -this._pos.y, this._pos.z);
    this._look.set(this._pos.x + this._dir.x, -(this._pos.y + this._dir.y), this._pos.z + this._dir.z);
    cam.lookAt(this._look);
    cam.near = camera.near;
    cam.far = camera.far;
    cam.updateMatrixWorld();
    cam.projectionMatrix.copy(camera.projectionMatrix);
    cam.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    const m = this.uniforms.mirrorMatrix.value;
    m.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    m.multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    const was = hide.map((o) => o.visible);
    hide.forEach((o) => (o.visible = false));
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(scene, cam);
    renderer.setRenderTarget(null);
    hide.forEach((o, i) => (o.visible = was[i]));
  }
}

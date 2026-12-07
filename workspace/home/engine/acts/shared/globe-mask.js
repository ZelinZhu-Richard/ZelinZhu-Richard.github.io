// What of the instrument stands in front of its centre globe, for the iris (engine/post
// KIND 5). The iris opens a disc round the globe; drawn plain, it covers the rings that
// cross in front of the globe, so the portal reads as a flat disc laid over the instrument.
// With this mask the composer keeps those parts over the opening disc, so the camera reads
// as going in (or out) through the ring cage.
//
// The act that holds the globe calls render() during an iris, after its own draw and while
// it still holds the shared instrument. The instrument is drawn again, at the act's own
// resolution, into a target of its own: each part keeps its own vertex shader (the ribbons
// are instanced quads placed there, the arms ride bones, the outlines are extruded there),
// and its fragment shader runs as written, so what it discards stays discarded, but a
// fragment at or behind the globe's front (less a small margin) is dropped first and what is
// left writes its coverage (alpha) as white. The globe itself is never nearer than its front,
// so it needs no special case. THREE comes from the act (no three import here).

/**
 * How far along the view direction the globe's front is, less a margin: what is nearer than
 * this stands in front of every point of the globe.
 * @param {ArrayLike<number>} eye camera position (world)
 * @param {ArrayLike<number>} forward unit view direction (world, into the screen)
 * @param {ArrayLike<number>} centre the globe's centre (world)
 * @param {number} radius the globe's radius (world units)
 * @param {number} [margin] fraction of the radius kept clear in front of the globe
 * @returns {number} view depth (world units)
 */
export function globeFrontDepth(eye, forward, centre, radius, margin = 0.02) {
  const along = forward[0] * (centre[0] - eye[0]) + forward[1] * (centre[1] - eye[1]) + forward[2] * (centre[2] - eye[2]);
  return along - radius * (1 + margin);
}

/**
 * The window depth (gl_FragCoord.z with the default depth range) of a point `depth` in front
 * of the camera, from its projection matrix; -1 when that point is not in front of the camera
 * (then nothing is nearer, and the mask stays empty).
 * @param {ArrayLike<number>} p camera.projectionMatrix.elements (column-major)
 * @param {number} depth view depth (world units, positive in front)
 * @returns {number}
 */
export function windowDepth(p, depth) {
  const z = -depth; // view space looks down -z
  const w = p[11] * z + p[15];
  if (!(w > 0) || !(depth > 0)) return -1;
  return 0.5 * ((p[10] * z + p[14]) / w) + 0.5;
}

const MAIN = /\bvoid\s+main\s*\(\s*(?:void\s*)?\)/g;

const MASK_TAIL = /* glsl */ `
uniform float uMaskZ;
void main() {
  if (gl_FragCoord.z > uMaskZ) discard;
  globeMaskSource();
  gl_FragColor = vec4(vec3(clamp(gl_FragColor.a, 0.0, 1.0)), 1.0);
}
`;

const PLAIN_VERT = /* glsl */ `
void main() {
  vec4 p = vec4(position, 1.0);
#ifdef USE_INSTANCING
  p = instanceMatrix * p;
#endif
  gl_Position = projectionMatrix * modelViewMatrix * p;
}
`;

const PLAIN_FRAG = /* glsl */ `
uniform float uMaskZ;
void main() {
  if (gl_FragCoord.z > uMaskZ) discard;
  gl_FragColor = vec4(1.0);
}
`;

/**
 * A fragment shader whose main() is renamed so the mask's main() can wrap it, or null when
 * it cannot be (no main, or more than one match).
 * @param {string} source
 * @returns {string | null}
 */
export function wrapFragment(source) {
  if (typeof source !== 'string') return null;
  const found = source.match(MAIN);
  if (!found || found.length !== 1) return null;
  return source.replace(MAIN, 'void globeMaskSource()') + MASK_TAIL;
}

/**
 * @param {any} THREE
 * @param {any} renderer THREE.WebGLRenderer
 */
export function createGlobeMask(THREE, renderer) {
  const rt = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.UnsignedByteType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    generateMipmaps: false, depthBuffer: false, stencilBuffer: false,
  });
  rt.texture.name = 'globe-mask';
  const uMaskZ = { value: -1 };
  /** source material -> its mask variant */
  const variants = new Map();
  /** objects whose material is swapped during a draw, and their own materials */
  const swapped = [];
  const eye = new THREE.Vector3();
  const fwd = new THREE.Vector3();
  const prevColor = new THREE.Color();
  const black = new THREE.Color(0, 0, 0);
  const common = {
    blending: THREE.CustomBlending,
    blendEquation: THREE.MaxEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    transparent: false,
    depthTest: false,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  };

  function forget(src) {
    const v = variants.get(src);
    if (!v) return;
    variants.delete(src);
    src.removeEventListener('dispose', v.onDispose);
    v.material.dispose();
  }

  function variantOf(src) {
    const had = variants.get(src);
    if (had) return had.material;
    const frag = src.isShaderMaterial && !src.isRawShaderMaterial ? wrapFragment(src.fragmentShader) : null;
    const material = frag
      ? new THREE.ShaderMaterial({
        ...common,
        name: `${src.name || 'material'}:globe-mask`,
        vertexShader: src.vertexShader,
        fragmentShader: frag,
        uniforms: { ...src.uniforms, uMaskZ }, // the same uniform objects: live values
        defines: { ...src.defines },
        extensions: { ...src.extensions },
        glslVersion: src.glslVersion ?? null,
        lights: !!src.lights,
        side: src.side,
      })
      : new THREE.ShaderMaterial({
        ...common,
        name: `${src.name || 'material'}:globe-mask-plain`,
        vertexShader: PLAIN_VERT,
        fragmentShader: PLAIN_FRAG,
        uniforms: { uMaskZ },
        side: THREE.DoubleSide,
      });
    const onDispose = () => forget(src);
    src.addEventListener('dispose', onDispose);
    variants.set(src, { material, onDispose });
    return material;
  }

  function swap(object) {
    const m = object.material;
    if (!m) return;
    swapped.push(object, m);
    object.material = Array.isArray(m) ? m.map(variantOf) : variantOf(m);
  }

  return {
    texture: rt.texture,
    /**
     * Draws `root` where it is nearer `camera` than the globe's front surface (white, its
     * coverage) over black, into a target the size of the act's.
     * @param {any} root the instrument's object3D, posed in the act's scene
     * @param {any} camera the camera the act just drew with (matrices up to date)
     * @param {ArrayLike<number>} centre the globe's centre (world)
     * @param {number} radius the globe's radius (world units)
     * @param {number} width the act's target width in pixels
     * @param {number} height its height
     * @returns {any} the mask texture
     */
    render(root, camera, centre, radius, width, height) {
      const w = Math.max(1, Math.round(width));
      const h = Math.max(1, Math.round(height));
      if (rt.width !== w || rt.height !== h) rt.setSize(w, h);
      eye.setFromMatrixPosition(camera.matrixWorld);
      camera.getWorldDirection(fwd);
      const depth = globeFrontDepth([eye.x, eye.y, eye.z], [fwd.x, fwd.y, fwd.z], centre, radius);
      uMaskZ.value = windowDepth(camera.projectionMatrix.elements, depth);
      const prevTarget = renderer.getRenderTarget();
      const prevAuto = renderer.autoClear;
      renderer.getClearColor(prevColor);
      const prevAlpha = renderer.getClearAlpha();
      try {
        root.traverse(swap);
        renderer.autoClear = true;
        renderer.setClearColor(black, 1);
        renderer.setRenderTarget(rt);
        renderer.render(root, camera); // root stays in its own scene: its world matrices hold
      } finally {
        for (let i = 0; i < swapped.length; i += 2) swapped[i].material = swapped[i + 1];
        swapped.length = 0;
        renderer.autoClear = prevAuto;
        renderer.setClearColor(prevColor, prevAlpha);
        renderer.setRenderTarget(prevTarget);
      }
      return rt.texture;
    },
    dispose() {
      for (const src of [...variants.keys()]) forget(src);
      rt.dispose();
    },
  };
}

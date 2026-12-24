// Bundles the parts of three.js that library.js uses into vendor/three.js (three no longer ships minified files), and
// records the result's digest, which build.mjs checks. Run after changing the list: npm ci && npm run vendor, here.
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { copyFile, readFile, writeFile } from 'node:fs/promises';

const NAMES = ['ACESFilmicToneMapping', 'AdditiveBlending', 'BackSide', 'BoxGeometry', 'BufferAttribute', 'BufferGeometry', 'CanvasTexture', 'CatmullRomCurve3', 'CircleGeometry', 'Color', 'ConeGeometry', 'CubeCamera', 'CylinderGeometry', 'DataTexture', 'DirectionalLight', 'DoubleSide', 'Euler', 'ExtrudeGeometry', 'FogExp2', 'Group', 'HalfFloatType', 'HemisphereLight', 'InstancedMesh', 'LinearFilter', 'LinearMipmapLinearFilter', 'Matrix4', 'Mesh', 'MeshBasicMaterial', 'MeshStandardMaterial', 'Object3D', 'PCFShadowMap', 'PMREMGenerator', 'Path', 'PerspectiveCamera', 'PlaneGeometry', 'PointLight', 'Points', 'Quaternion', 'Raycaster', 'RepeatWrapping', 'SRGBColorSpace', 'Scene', 'ShaderMaterial', 'Shape', 'ShapeGeometry', 'SphereGeometry', 'TorusGeometry', 'TubeGeometry', 'Vector2', 'Vector3', 'WebGLCubeRenderTarget', 'WebGLRenderTarget', 'WebGLRenderer'];
const { version } = JSON.parse(await readFile('node_modules/three/package.json', 'utf8'));
await build({
  stdin: { contents: `export { ${NAMES.join(', ')} } from 'three';`, resolveDir: '.' },
  bundle: true, minify: true, format: 'esm', target: 'es2022', outfile: 'vendor/three.js', legalComments: 'none',
  banner: { js: `/* three.js ${version}, MIT, (c) 2010-2026 three.js authors. License: THREE-LICENSE.txt. Bundled by workspace/commonplace/vendor.mjs. */` },
});
await copyFile('node_modules/three/LICENSE', 'vendor/THREE-LICENSE.txt');
const bytes = await readFile('vendor/three.js');
await writeFile('vendor/manifest.json', `${JSON.stringify({ package: 'three', version, file: 'three.js', bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') }, null, 2)}\n`);
console.log(`vendor/three.js: ${(bytes.length / 1024).toFixed(0)} KB`);

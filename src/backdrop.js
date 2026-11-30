import {
  BackSide,
  BoxGeometry,
  BufferGeometry,
  CubeTextureLoader,
  DoubleSide,
  Float32BufferAttribute,
  LinearFilter,
  Mesh,
  NoColorSpace,
  ShaderMaterial,
  TextureLoader,
} from 'three';

const skyDirectory = `${import.meta.env.BASE_URL}sky/`;
const faceNames = ['px.png', 'nx.png', 'py.png', 'ny.png', 'pz.png', 'nz.png'];

function assetUrl(name) {
  return globalThis.fujiSkyAssets?.[name] ?? `${skyDirectory}${name}`;
}

const skyVertex = /* glsl */ `
  varying vec3 vDirection;

  void main() {
    vDirection = position;
    vec3 viewPosition = mat3(viewMatrix) * position;
    gl_Position = projectionMatrix * vec4(viewPosition, 1.0);
    gl_Position.z = gl_Position.w;
  }
`;

const skyFragment = /* glsl */ `
  uniform samplerCube cloudMap;
  uniform vec3 skyTop;
  uniform vec3 skyHorizon;
  uniform vec3 cloudLight;
  uniform vec3 cloudShade;
  uniform vec3 sunColor;
  uniform vec3 sunDir;
  varying vec3 vDirection;

  void main() {
    vec3 ray = normalize(vDirection);
    float height = max(0.0, ray.y);
    float skyGradient = pow(smoothstep(-0.02, 0.73, height), 0.43);
    vec3 clearSky = mix(skyHorizon, skyTop, skyGradient);

    float towardSun = max(0.0, dot(ray, normalize(sunDir)));
    float sunGlow = 0.16 * pow(towardSun, 8.0) + 0.19 * pow(towardSun, 38.0);
    clearSky = mix(clearSky, sunColor, sunGlow);

    vec3 mask = textureCube(cloudMap, ray).rgb;
    float index = floor(mask.g * 3.0 + 0.5);
    float cloudTone = 0.04;

    if (index >= 2.5) {
      cloudTone = 0.99;
    } else if (index >= 1.5) {
      cloudTone = 0.70;
    } else if (index >= 0.5) {
      cloudTone = 0.30;
    }

    float diffuse = mask.b / max(mask.r, 0.025);
    vec3 silverBlue = mix(cloudShade, skyHorizon, 0.28);
    vec3 cloudColor = mix(silverBlue, cloudLight, cloudTone);
    cloudColor = mix(cloudColor, sunColor, 0.09 * cloudTone * diffuse * pow(towardSun, 3.0));
    float horizonMist = 0.24 * (1.0 - smoothstep(0.02, 0.30, height));
    cloudColor = mix(cloudColor, skyHorizon, horizonMist);
    gl_FragColor = vec4(mix(clearSky, cloudColor, mask.r), 0.59);
  }
`;

function addSky(scene, clouds, uniforms) {
  const material = new ShaderMaterial({
    uniforms: {
      cloudMap: { value: clouds },
      skyTop: uniforms.skyTop,
      skyHorizon: uniforms.skyHorizon,
      cloudLight: uniforms.cloudLight,
      cloudShade: uniforms.cloudShade,
      sunColor: uniforms.sunColor,
      sunDir: uniforms.sunDir,
    },
    vertexShader: skyVertex,
    fragmentShader: skyFragment,
    side: BackSide,
    depthWrite: false,
    toneMapped: false,
  });
  const sky = new Mesh(new BoxGeometry(2, 2, 2), material);
  sky.name = 'Baked cumulus cubemap';
  sky.renderOrder = 100;
  sky.frustumCulled = false;
  scene.add(sky);
  return sky;
}

const mountainVertex = /* glsl */ `
  attribute vec4 faceMask;
  varying vec4 vMask;
  varying vec3 vRangePosition;
  varying vec2 vSurface;

  void main() {
    vMask = faceMask;
    vRangePosition = position;
    vSurface = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const mountainFragment = /* glsl */ `
  uniform sampler2D surfaceMap;
  uniform vec3 mountainLight;
  uniform vec3 mountainShade;
  uniform vec3 grassLight;
  uniform vec3 grassShade;
  uniform vec3 skyHorizon;
  uniform vec3 cloudLight;
  uniform vec3 cloudShade;
  uniform vec3 fogColor;
  uniform float fogDensity;
  uniform vec3 sunDir;
  uniform vec3 sunColor;
  uniform float rock;
  uniform float vegetation;
  varying vec4 vMask;
  varying vec3 vRangePosition;
  varying vec2 vSurface;

  void main() {
    vec3 surface = texture2D(surfaceMap, vSurface).rgb;
    vec4 mask = mix(vMask, vec4(surface.rg, vMask.b, surface.b), 0.91);
    vec2 inward = normalize(-vRangePosition.xz);
    vec2 across = vec2(inward.y, -inward.x);
    vec2 horizontal = inward * 0.77 + across * (mask.g * 2.0 - 1.0);
    vec3 facet = normalize(vec3(horizontal.x, 0.68, horizontal.y));
    float directional = max(0.0, dot(facet, normalize(sunDir)));
    float brightness = clamp(mask.r * 0.93 + 0.28 * directional - 0.025, 0.0, 1.0);
    vec3 firShade = mix(mountainShade, grassShade, vegetation);
    vec3 firLight = mix(mountainLight, grassLight, vegetation * 0.79);
    vec3 fir = mix(firShade, firLight, smoothstep(0.20, 0.79, brightness));
    vec3 stone = mix(mountainShade, skyHorizon, 0.12 + 0.22 * brightness);
    vec3 color = mix(fir, stone * (0.61 + 0.52 * brightness), rock);
    float snowCover = smoothstep(0.13, 0.88, mask.a);
    vec3 shadedSnow = mix(cloudShade, mountainShade, 0.25);
    vec3 brightSnow = mix(cloudLight, vec3(1.0), max(0.0, sunDir.y) * 0.22);
    brightSnow = mix(brightSnow, sunColor, directional * 0.065);
    vec3 snow = mix(shadedSnow, brightSnow, smoothstep(0.24, 0.73, brightness));
    color = mix(color, snow, snowCover);

    float proximity = rock * (1.0 - smoothstep(160.0, 410.0, distance(cameraPosition, vRangePosition)));
    float ravine = atan(vRangePosition.x + 199.0, max(8.0, 334.0 - vRangePosition.y));
    float warp = sin(vRangePosition.y * 0.087 + vRangePosition.x * 0.024) * 1.2;
    float streak = sin(ravine * 66.0 + warp + sin(vRangePosition.z * 0.092) * 0.4);
    float exposed = smoothstep(0.24, 0.83, streak) - 0.40;
    float ledge = sin(vRangePosition.y * 0.28 + sin(vRangePosition.x * 0.025) * 2.0);
    float mineral = (exposed * 0.24 + ledge * 0.048) * mix(1.0, 0.23, snowCover);
    color *= 1.0 + proximity * mineral;

    float mist = clamp(mask.b + fogDensity * 2.4 - snowCover * 0.12, 0.0, 0.86);
    vec3 air = mix(fogColor, skyHorizon, mix(0.16, 0.38, 1.0 - vegetation));
    color = mix(color, air, mist);
    float lightBand = floor(clamp(brightness * 4.0, 0.0, 3.99));
    gl_FragColor = vec4(color, 0.40 + 0.05 * lightBand);
  }
`;

function ridgeVertex(column, fraction, baseHeight, u) {
  const [x, y, z, bend] = column;
  const radius = Math.hypot(x, z);
  const lean = (1 - fraction) * bend;
  return [
    x - x / radius * lean,
    baseHeight + (y - baseHeight) * fraction,
    z - z / radius * lean,
    u,
    fraction,
  ];
}

function writeFacet(positions, coordinates, masks, triangle, encoded) {
  const mask = [
    (encoded >>> 24) / 255,
    ((encoded >>> 16) & 0xff) / 255,
    ((encoded >>> 8) & 0xff) / 255,
    (encoded & 0xff) / 255,
  ];

  for (const [x, y, z, u, v] of triangle) {
    positions.push(x, y, z);
    coordinates.push(u, v);
    masks.push(...mask);
  }
}

function mountainGeometry(layer, rows, baseHeight) {
  const positions = [];
  const coordinates = [];
  const masks = [];
  const sectionCount = layer.ridge.length - 1;
  let facet = 0;

  for (let column = 0; column < sectionCount; column++) {
    const left = layer.ridge[column];
    const right = layer.ridge[column + 1];
    const uStart = column / sectionCount;
    const uEnd = (column + 1) / sectionCount;

    for (let row = 0; row < rows.length - 1; row++) {
      const a = ridgeVertex(left, rows[row], baseHeight, uStart);
      const b = ridgeVertex(right, rows[row], baseHeight, uEnd);
      const c = ridgeVertex(left, rows[row + 1], baseHeight, uStart);
      const d = ridgeVertex(right, rows[row + 1], baseHeight, uEnd);
      const evenPatch = (column + row) % 2 === 0;
      const triangles = evenPatch ? [[a, b, c], [c, b, d]] : [[a, b, d], [a, d, c]];

      for (const triangle of triangles) {
        writeFacet(positions, coordinates, masks, triangle, layer.masks[facet]);
        facet++;
      }
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(coordinates, 2));
  geometry.setAttribute('faceMask', new Float32BufferAttribute(masks, 4));
  geometry.computeBoundingSphere();
  return geometry;
}

function addMountain(scene, data, layer, index, surface, uniforms) {
  const material = new ShaderMaterial({
    uniforms: {
      surfaceMap: { value: surface },
      mountainLight: uniforms.mountainLight,
      mountainShade: uniforms.mountainShade,
      grassLight: uniforms.grassLight,
      grassShade: uniforms.grassShade,
      skyHorizon: uniforms.skyHorizon,
      cloudLight: uniforms.cloudLight,
      cloudShade: uniforms.cloudShade,
      fogColor: uniforms.fogColor,
      fogDensity: uniforms.fogDensity,
      sunDir: uniforms.sunDir,
      sunColor: uniforms.sunColor,
      rock: { value: layer.rock },
      vegetation: { value: layer.vegetation },
    },
    vertexShader: mountainVertex,
    fragmentShader: mountainFragment,
    side: DoubleSide,
    toneMapped: false,
  });
  const mesh = new Mesh(mountainGeometry(layer, data.mountainRows, data.baseHeight), material);
  mesh.name = layer.name;
  mesh.renderOrder = 90 - index;
  if (index === 1) {
    // Put the baked ring outside the playable mountain so only real terrain can occlude the trail.
    mesh.scale.set(2.20, 1.9, 2.20);
  }
  scene.add(mesh);
  return mesh;
}

async function loadMountainData() {
  const response = await fetch(assetUrl('mountains.json'));

  if (!response.ok) {
    throw new Error(`Mountain elevation strips failed to load (${response.status})`);
  }

  return response.json();
}

async function loadClouds() {
  const urls = faceNames.map(assetUrl);
  const clouds = await new CubeTextureLoader().loadAsync(urls);
  clouds.colorSpace = NoColorSpace;
  clouds.minFilter = LinearFilter;
  clouds.magFilter = LinearFilter;
  clouds.generateMipmaps = false;
  return clouds;
}

export async function createBackdrop(scene, uniforms) {
  const [clouds, mountains] = await Promise.all([loadClouds(), loadMountainData()]);
  const loader = new TextureLoader();
  // The near ring is replaced by the terrain shared by walking and flying.
  const layers = mountains.layers.filter((layer) => layer.name !== 'Meadow foothills');
  const surfaces = await Promise.all(layers.map(async (layer) => {
    const surface = await loader.loadAsync(assetUrl(layer.surface));
    surface.colorSpace = NoColorSpace;
    return surface;
  }));
  const sky = addSky(scene, clouds, uniforms);
  const ranges = layers.map((layer, index) => addMountain(
    scene, mountains, layer, index, surfaces[index], uniforms,
  ));
  return { sky, ranges };
}

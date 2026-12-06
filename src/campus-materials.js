import * as THREE from 'three';

export const assetUrl = (path) => new URL(path, new URL(import.meta.env.BASE_URL, document.baseURI)).href;

const projection = /* glsl */`
  varying vec3 vCampusWorld;
  uniform sampler2D campusAerial;
  uniform vec4 campusBounds;
  uniform float campusPhoto;
  uniform float campusNight;

  vec2 aerialCoords() {
    vec2 uv = (vCampusWorld.xz - campusBounds.xy) / campusBounds.zw;
    return vec2(uv.x, 1.0 - uv.y);
  }

  vec3 aerialAlbedo() {
    return texture2D(campusAerial, aerialCoords()).rgb;
  }

  vec2 masonryCoords() {
    vec3 axis = abs(cross(dFdx(vCampusWorld), dFdy(vCampusWorld)));
    if (axis.y > max(axis.x, axis.z)) return vCampusWorld.xz;
    return vec2(axis.x > axis.z ? vCampusWorld.z : vCampusWorld.x, vCampusWorld.y);
  }

  float noiseCell(vec2 cell) {
    return fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453);
  }
`;

const detail = /* glsl */`
  uniform sampler2D campusDiffuse;
  uniform sampler2D campusNormal;
  uniform sampler2D campusRoughness;

  vec3 detailNormal(vec3 base, vec2 uv, float strength, vec3 detailSample) {
    vec3 dp1 = dFdx(-vViewPosition);
    vec3 dp2 = dFdy(-vViewPosition);
    vec2 duv1 = dFdx(uv);
    vec2 duv2 = dFdy(uv);
    vec3 x = cross(dp2, base) * duv1.x + cross(base, dp1) * duv2.x;
    vec3 y = cross(dp2, base) * duv1.y + cross(base, dp1) * duv2.y;
    float invScale = inversesqrt(max(max(dot(x, x), dot(y, y)), 1e-10));
    vec3 bump = detailSample * 2.0 - 1.0;
    return normalize(base * max(bump.z, 0.15) + (x * bump.x + y * bump.y) * invScale * strength);
  }
`;

const facade = /* glsl */`
  varying vec4 vFacade;
  float facadeWindow = 0.0;
  float facadeLight = 0.0;

  vec3 buildingAlbedo(vec3 color, vec3 photo) {
    float mlkStyle = 1.0 - step(0.1, abs(vFacade.w - 1.0));
    float eshlemanStyle = 1.0 - step(0.1, abs(vFacade.w - 8.0));
    float modern = max(mlkStyle, eshlemanStyle);
    float doeStyle = 1.0 - step(0.1, abs(vFacade.w - 4.0));
    float wheelerStyle = 1.0 - step(0.1, abs(vFacade.w - 5.0));
    float classical = max(max(doeStyle, wheelerStyle), 1.0 - step(0.1, abs(vFacade.w - 2.0)));
    float theater = 1.0 - step(0.1, abs(vFacade.w - 3.0));
    float dwinelleStyle = 1.0 - step(0.1, abs(vFacade.w - 6.0));
    float chavezStyle = 1.0 - step(0.1, abs(vFacade.w - 7.0));
    float bayWidth = mix(mix(3.8, 1.7 + eshlemanStyle * 0.33, modern), 4.9, doeStyle);
    bayWidth = mix(bayWidth, 2.9, dwinelleStyle);
    vec2 cell = vec2(vFacade.x / bayWidth, vFacade.y / (3.35 + modern * 0.39 + doeStyle * 0.85));
    vec2 panel = fract(cell);
    vec2 aa = clamp(fwidth(cell), vec2(0.006), vec2(0.18));
    vec2 edge = abs(panel - vec2(0.5, 0.58));
    float row = step(1.9, vFacade.y) * step(vFacade.y, vFacade.z - 0.8);
    float side = 1.0 - smoothstep(0.28, 0.66, abs(normalize(cross(dFdx(vCampusWorld), dFdy(vCampusWorld))).y));
    float distanceFade = 1.0 - smoothstep(140.0, 580.0, length(vViewPosition));
    float mask = row * side * distanceFade;
    vec2 trim = 1.0 - smoothstep(vec2(0.23, 0.30) - aa, vec2(0.23, 0.30) + aa, edge);
    vec2 glass = 1.0 - smoothstep(vec2(0.185, 0.245) - aa, vec2(0.185, 0.245) + aa, edge);
    float mullion = smoothstep(0.009, 0.009 + aa.x, edge.x);
    float transom = smoothstep(0.012, 0.012 + aa.y, abs(panel.y - 0.69));
    facadeWindow = glass.x * glass.y * mullion * transom * mask;
    facadeLight = step(0.91, noiseCell(floor(cell) + vec2(2.4, 15.7)));
    float glazing = (1.0 - smoothstep(0.465 - aa.x, 0.465 + aa.x, edge.x)) *
      (1.0 - smoothstep(0.37 - aa.y, 0.37 + aa.y, edge.y));
    facadeWindow = mix(facadeWindow, glazing * side * distanceFade, modern);
    float archX = edge.x / 0.217;
    float archY = max(0.0, panel.y - 0.61) / 0.22;
    float archPane = (1.0 - smoothstep(0.90, 1.0 + aa.x * 2.0, length(vec2(archX, archY)))) *
      smoothstep(0.22, 0.24 + aa.y, panel.y) * mullion * mask;
    facadeWindow = mix(facadeWindow, archPane, max(doeStyle, wheelerStyle) * 0.94);
    facadeWindow *= 1.0 - theater * 0.92;
    facadeWindow *= 1.0 - chavezStyle * (1.0 - step(0.45, noiseCell(vec2(floor(cell.x), 7.8)))) * 0.7;
    vec3 exterior = color * mix(vec3(0.66), photo * 1.28, 0.64);
    exterior *= mix(0.67, 1.0, smoothstep(0.0, 2.2, vFacade.y));
    float floorLine = 1.0 - smoothstep(0.025, 0.047 + aa.y, abs(panel.y - 0.12));
    exterior *= 1.0 - (0.11 + classical * 0.12 + modern * 0.07) * floorLine * side;
    exterior = mix(exterior, color * mix(0.30 + eshlemanStyle * 0.17, 0.82, floorLine), modern * side * 0.63);
    float pier = 1.0 - smoothstep(0.043, 0.059 + aa.x, min(panel.x, 1.0 - panel.x));
    exterior = mix(exterior, color * 0.82, max(theater, chavezStyle) * pier * 0.7 * side);
    float cornice = 1.0 - smoothstep(0.12, 0.80, abs(vFacade.y - vFacade.z + 0.75));
    exterior = mix(exterior, color * 0.88, classical * cornice * side);
    exterior = mix(exterior, color * 0.45, trim.x * trim.y * mask);
    vec3 panes = mix(vec3(0.026, 0.044, 0.055), vec3(0.105, 0.133, 0.146), panel.y);
    panes *= mix(0.78, 1.18, noiseCell(floor(cell)));
    panes = mix(panes, mix(vec3(0.032, 0.054, 0.062), vec3(0.17, 0.23, 0.24), panel.y), modern);
    panes *= mix(vec3(1.0), vec3(0.78, 1.02, 1.20), eshlemanStyle);
    return mix(exterior, panes, facadeWindow);
  }
`;

// Both the terrain mask and Telegraph's raised slabs use the same photographic concrete.
const sidewalkFinish = /* glsl */`
  vec2 sidewalkAxes(vec2 world) {
    return vec2(dot(world, vec2(0.9867, -0.1628)), dot(world, vec2(0.1628, 0.9867)));
  }
  vec3 sidewalkColor(vec2 meters, vec3 aggregate) {
    vec2 slabSize = vec2(2.15, 1.65);
    vec2 cell = meters / slabSize;
    vec2 edge = min(fract(cell), 1.0 - fract(cell)) * slabSize;
    vec2 aa = max(fwidth(meters) * 0.5, vec2(0.0001));
    // An 8 mm scored joint fades to its pixel coverage at a distance.
    vec2 seam = (1.0 - smoothstep(max(vec2(0.0), 0.004 - aa), 0.004 + aa, edge))
      * min(vec2(1.0), 0.004 / aa);
    float grain = dot(aggregate, vec3(0.2126, 0.7152, 0.0722));
    float variation = mix(0.97, 1.03, noiseCell(floor(cell)));
    return vec3(0.43, 0.421, 0.393) * (0.86 + 0.55 * grain) * variation
      * (1.0 - 0.26 * max(seam.x, seam.y));
  }
`;

const groundWays = {
  creek: ['#00f', 1.3],
  street: ['#f00', 7.0],
  service: ['#f00', 3.1],
  walk: ['#0ff', 2.0],
  sidewalk: ['#0ff', 1.8],
  crossing: ['#ff0', 3.0],
  crossing_unmarked: [null, 3.0],
};

function appendPath(context, path) {
  const [[x, z], ...rest] = path;
  context.moveTo(x, z);
  for (const [px, pz] of rest) context.lineTo(px, pz);
}

function strokePaths(context, paths, color, padding = 0) {
  const widths = new Map();
  for (const [path, width] of paths) {
    if (!widths.has(width)) widths.set(width, []);
    widths.get(width).push(path);
  }
  context.strokeStyle = color;
  for (const [width, pathsAtWidth] of widths) {
    context.lineWidth = width + padding;
    context.beginPath();
    for (const path of pathsAtWidth) appendPath(context, path);
    context.stroke();
  }
}

function appendCrosswalk(context, path, width) {
  const segments = [];
  let length = 0;
  for (let i = 1; i < path.length; i++) {
    const [x, z] = path[i - 1];
    const [endX, endZ] = path[i];
    const span = Math.hypot(endX - x, endZ - z);
    if (span <= 0.01) continue;
    segments.push({ x, z, offset: length, span, dx: (endX - x) / span, dz: (endZ - z) / span });
    length += span;
  }
  const half = width / 2;
  let station = 0.60;
  for (const { x, z, offset, span, dx, dz } of segments) {
    for (; station < Math.min(offset + span, length - 0.48); station += 0.91) {
      const px = x + dx * (station - offset);
      const pz = z + dz * (station - offset);
      context.moveTo(px - dz * half, pz + dx * half);
      context.lineTo(px + dz * half, pz - dx * half);
    }
  }
}

function makeGroundMask(data, sproul, maxTextureSize, anisotropy) {
  const [west, north, east, south] = data.bounds;
  const spanX = east - west;
  const spanZ = south - north;
  const scale = Math.min(1.65, Math.min(4096, maxTextureSize) / Math.max(spanX, spanZ));
  const width = Math.max(1, Math.round(spanX * scale));
  const height = Math.max(1, Math.round(spanZ * scale));
  const makeCanvas = () => Object.assign(document.createElement('canvas'), { width, height });
  const setupContext = (canvas) => {
    const context = canvas.getContext('2d');
    const scaleX = width / spanX;
    const scaleZ = height / spanZ;
    context.setTransform(scaleX, 0, 0, scaleZ, -west * scaleX, -north * scaleZ);
    context.lineJoin = context.lineCap = 'round';
    return context;
  };
  const canvas = makeCanvas();
  const context = setupContext(canvas);
  context.fillStyle = '#000';
  context.fillRect(west, north, spanX, spanZ);
  context.fillStyle = '#00f';
  for (const [kind, rings] of data.greens) {
    if (kind !== 'water') continue;
    context.beginPath();
    for (const ring of rings) {
      appendPath(context, ring);
      context.closePath();
    }
    context.fill('evenodd');
  }

  const pathsByKind = Object.fromEntries(Object.keys(groundWays).map((kind) => [kind, []]));
  for (const [kind, path, width] of data.paths) {
    if (!Object.hasOwn(pathsByKind, kind) || path.length < 2) continue;
    pathsByKind[kind].push([path, Number.isFinite(width) && width > 0 ? width : groundWays[kind][1]]);
  }

  for (const kind of ['creek', 'street', 'service', 'walk']) {
    strokePaths(context, pathsByKind[kind], groundWays[kind][0]);
  }

  const crossings = [...pathsByKind.crossing, ...pathsByKind.crossing_unmarked];
  const distance = ([ax, az], [bx, bz]) => Math.hypot(ax - bx, az - bz);
  const legacy = (sproul?.crossings ?? []).filter((path) => {
    const [start, end] = [path[0], path.at(-1)];
    // Use the curated Sproul crosswalks only when the snapshot has no matching crossing.
    return !crossings.some(([mapped]) => {
      const [a, b] = [mapped[0], mapped.at(-1)];
      return (distance(start, a) < 1.25 && distance(end, b) < 1.25) ||
        (distance(start, b) < 1.25 && distance(end, a) < 1.25);
    });
  }).map((path) => [path, 3.56]);

  if (pathsByKind.sidewalk.length) {
    const curbCanvas = makeCanvas();
    const curbContext = setupContext(curbCanvas);
    // Draw curb bands separately so each mapped crossing can open a curb cut.
    strokePaths(curbContext, pathsByKind.sidewalk, '#f0f', 0.68);
    curbContext.globalCompositeOperation = 'destination-out';
    strokePaths(curbContext, [...crossings, ...legacy], '#000', 0.26);
    context.save();
    context.resetTransform();
    context.drawImage(curbCanvas, 0, 0);
    context.restore();
    curbCanvas.width = curbCanvas.height = 1;
    strokePaths(context, pathsByKind.sidewalk, groundWays.sidewalk[0]);
  }

  if (sproul) {
    context.fillStyle = '#0f0';
    for (const plaza of [sproul.upperPlaza, sproul.lowerPlaza]) {
      context.beginPath();
      appendPath(context, plaza);
      context.closePath();
      context.fill();
    }
    strokePaths(context, sproul.ramps.map((path) => [path, 2.25]), groundWays.walk[0]);
    context.strokeStyle = '#ff0';
    context.lineWidth = 0.19;
    context.setLineDash([2.7, 4.1]);
    const telegraph = sproul.telegraph.filter(([, z]) => z >= 295);
    if (telegraph.length > 1) {
      context.beginPath();
      appendPath(context, telegraph);
      context.stroke();
    }
    context.setLineDash([]);
  }

  context.strokeStyle = '#ff0';
  context.lineWidth = 0.34;
  context.lineCap = 'butt';
  context.beginPath();
  for (const [path, width] of [...pathsByKind.crossing, ...legacy]) appendCrosswalk(context, path, width);
  context.stroke();

  const mask = new THREE.CanvasTexture(canvas);
  mask.generateMipmaps = true;
  mask.minFilter = THREE.LinearMipmapLinearFilter;
  mask.anisotropy = Math.min(4, anisotropy);
  return mask;
}

export async function loadCampusArt(renderer, data, sproul) {
  const { bounds } = data;
  const loader = new THREE.TextureLoader();
  const anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);

  async function texture(file, { srgb = false, repeat = false } = {}) {
    try {
      const map = await loader.loadAsync(assetUrl('textures/' + file));
      map.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      if (repeat) map.wrapS = map.wrapT = THREE.RepeatWrapping;
      map.anisotropy = anisotropy;
      map.needsUpdate = true;
      return map;
    } catch (error) {
      console.warn('Texture unavailable:', file, error);
      return null;
    }
  }

  async function surface(name, roughnessSource = 'separate') {
    const [diffuse, normal, roughness] = await Promise.all([
      texture(name + '-diff.webp', { srgb: true, repeat: true }),
      texture(name + (roughnessSource === 'packed' ? '-normal-rough.webp' : '-nor_gl.webp'), { repeat: true }),
      roughnessSource === 'separate' ? texture(name + '-rough.webp', { repeat: true }) : null,
    ]);
    return { diffuse, normal, roughness };
  }

  const [aerial, stone, asphalt, grass, soil, paving, leaves, bark, indoor] = await Promise.all([
    texture('berkeley-naip.jpg', { srgb: true }),
    surface('stone'), surface('asphalt', 'none'), surface('grass', 'none'), surface('ground', 'packed'), surface('paving', 'packed'),
    texture('leaves.webp', { srgb: true }), texture('bark.webp', { srgb: true, repeat: true }), surface('indoor'),
  ]);
  const pixel = (rgba, srgb = false) => {
    const map = new THREE.DataTexture(new Uint8Array(rgba), 1, 1);
    if (srgb) map.colorSpace = THREE.SRGBColorSpace;
    map.needsUpdate = true;
    return map;
  };
  const neutral = pixel([194, 194, 194, 255], true);
  const flat = pixel([128, 128, 255, 255]);
  const matte = pixel([225, 225, 225, 255]);

  const [west, north, east, south] = bounds;
  const night = { value: 0 };
  const common = {
    campusAerial: { value: aerial ?? neutral },
    campusBounds: { value: new THREE.Vector4(west, north, east - west, south - north) },
    campusPhoto: { value: Number(Boolean(aerial)) },
    campusNight: night,
  };

  const ground = {
    groundMask: { value: makeGroundMask(data, sproul, renderer.capabilities.maxTextureSize, anisotropy) },
    groundGrass: { value: grass.diffuse ?? neutral },
    groundAsphalt: { value: asphalt.diffuse ?? neutral },
    groundPaving: { value: paving.diffuse ?? neutral },
    groundConcrete: { value: stone.diffuse ?? neutral },
    grassNormal: { value: grass.normal ?? flat },
    asphaltNormal: { value: asphalt.normal ?? flat },
    pavingNormal: { value: paving.normal ?? flat },
  };

  function material(type, maps, options, code, normalStrength) {
    const terrain = type === 'terrain';
    const building = type === 'facade';
    const uv = terrain ? 'vCampusWorld.xz' : 'masonryCoords()';
    const tileMeters = { terrain: 2.6, stone: 3.6, facade: 4.4, brick: 1.2, concrete: 1.65, sidewalk: 1.0 }[type];
    const result = new THREE.MeshStandardMaterial(options);
    result.customProgramCacheKey = () => 'campus-' + type;
    result.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, common, terrain ? ground : {}, {
        campusDiffuse: { value: maps.diffuse ?? neutral },
        campusNormal: { value: maps.normal ?? flat },
        campusRoughness: { value: maps.roughness ?? matte },
      });
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vCampusWorld;' +
          (building ? '\nattribute vec4 facadeCoords;\nvarying vec4 vFacade;' : ''))
        .replace('#include <project_vertex>', '#include <project_vertex>\n' +
          'vCampusWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;' +
          (building ? '\nvFacade = facadeCoords;' : ''));
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\n' + projection + detail + (building ? facade : '') +
          (terrain || type === 'sidewalk' ? sidewalkFinish : '') + (terrain ?
          'uniform sampler2D groundMask, groundGrass, groundAsphalt, groundPaving, groundConcrete, grassNormal, asphaltNormal, pavingNormal;' : ''))
        .replace('#include <color_fragment>', '#include <color_fragment>\n' +
          'vec2 campusUv = ' + uv + ' / ' + tileMeters.toFixed(2) + ';\n' +
          'vec3 photoDetail = texture2D(campusDiffuse, campusUv).rgb;\n' + code)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' +
          'roughnessFactor *= mix(0.66, 1.02, ' +
          (terrain ? 'groundRough' : 'texture2D(campusRoughness, campusUv).g') + ');\n' +
          (building ? 'roughnessFactor = mix(roughnessFactor, 0.39, facadeWindow);' : ''))
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' +
          'normal = detailNormal(normal, campusUv, ' + normalStrength + ' * ' +
          (building ? '(1.0 - facadeWindow)' : terrain ? 'groundNear' : '1.0') + ', ' +
          (terrain ? 'groundBump' : 'texture2D(campusNormal, campusUv).rgb') + ');');
      if (terrain || type === 'sidewalk') {
        shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\n' +
          'totalEmissiveRadiance += diffuseColor.rgb * campusNight * 0.115;');
      }
      if (building) {
        shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\n' +
          'totalEmissiveRadiance += campusNight * facadeWindow * facadeLight * vec3(0.60, 0.29, 0.085);');
      }
    };
    return result;
  }

  const terrain = material('terrain', soil, { vertexColors: true, roughness: 0.99, transparent: false, depthWrite: true, side: THREE.DoubleSide }, /* glsl */`
    vec2 overheadUv = aerialCoords();
    vec3 overhead = aerialAlbedo();
    vec3 mask = texture2D(groundMask, overheadUv).rgb;
    float paint = min(mask.r, mask.g) * (1.0 - mask.b);
    float pathMask = min(mask.g, mask.b);
    float edgeAA = clamp(fwidth(pathMask), 0.055, 0.48);
    float sidewalk = smoothstep(0.50 - edgeAA, 0.50 + edgeAA, pathMask);
    float curb = min(mask.r, mask.b);
    float street = max(mask.r - mask.b, paint);
    float pavers = clamp(mask.g - mask.b - paint, 0.0, 1.0);
    float pavingCoverage = min(1.0, pavers + sidewalk + curb);
    float water = clamp(mask.b - mask.r - mask.g, 0.0, 1.0);
    float range = length(vViewPosition);
    float groundNear = mix(1.0 - smoothstep(12.0, 120.0, range),
      1.0 - smoothstep(37.0, 160.0, range), pavingCoverage);
    float green = smoothstep(-0.012, 0.034, overhead.g - overhead.r) *
      smoothstep(0.015, 0.064, overhead.g - overhead.b);
    vec2 turfUv = vCampusWorld.xz / 2.2;
    vec2 streetUv = vCampusWorld.xz / 4.6;
    vec2 pavingUv = vCampusWorld.xz / 5.8;

    vec3 earth = photoDetail * vec3(1.32, 1.24, 1.12) + vec3(0.085, 0.079, 0.066);
    vec3 turf = texture2D(groundGrass, turfUv).rgb * vec3(0.94, 1.16, 0.78) * 0.70;
    vec3 tarmac = texture2D(groundAsphalt, streetUv).rgb * 0.57 + vec3(0.035, 0.034, 0.032);
    vec3 paving = texture2D(groundPaving, pavingUv).rgb * 1.08 + vec3(0.065, 0.059, 0.048);
    vec2 tiles = vCampusWorld.xz / 7.32;
    vec2 joints = min(fract(tiles), 1.0 - fract(tiles));
    vec2 width = fwidth(tiles);
    float joint = 1.0 - min(smoothstep(0.006, 0.011 + width.x, joints.x),
      smoothstep(0.006, 0.011 + width.y, joints.y));
    paving *= 1.0 - joint * 0.19;
    vec2 concreteMeters = sidewalkAxes(vCampusWorld.xz);
    vec3 concrete = sidewalkColor(concreteMeters, texture2D(groundConcrete, concreteMeters).rgb);
    vec3 land = mix(earth, turf, green);
    land = mix(land, tarmac, street);
    land = mix(land, paving, pavers);
    land = mix(land, concrete, sidewalk);
    land = mix(land, concrete * 0.73, curb * (1.0 - sidewalk * 0.60));
    land = mix(land, vec3(0.026, 0.047, 0.048), water * 0.76);
    land = mix(land, vec3(0.72, 0.69, 0.60), paint * 0.88);

    vec3 farGround = mix(diffuseColor.rgb, overhead * 0.98, campusPhoto);
    farGround = mix(farGround, concrete, sidewalk * 0.84);
    float photoShadow = clamp(dot(overhead, vec3(0.21, 0.72, 0.07)) * 2.2, 0.60, 1.12);
    vec3 nearGround = mix(land * mix(1.0, photoShadow, campusPhoto), farGround, campusPhoto * 0.17);
    nearGround = mix(nearGround, land * (0.97 + 0.03 * photoShadow), pavingCoverage * 0.95);
    diffuseColor.rgb = mix(farGround, nearGround, groundNear);
    // Alpha holds the original roughness so sun and flashlight shadows fit 16-unit GPUs.
    vec4 soilDetail = texture2D(campusNormal, campusUv);
    vec4 paverDetail = texture2D(pavingNormal, pavingUv);
    vec3 groundBump = mix(soilDetail.rgb, texture2D(grassNormal, turfUv).rgb, green);
    groundBump = mix(groundBump, texture2D(asphaltNormal, streetUv).rgb, street);
    groundBump = mix(groundBump, paverDetail.rgb, pavers);
    groundBump = mix(groundBump, vec3(0.5, 0.5, 1.0), min(1.0, sidewalk + curb));
    float groundRough = mix(soilDetail.a, 0.99, green);
    groundRough = mix(groundRough, 0.94, street);
    groundRough = mix(groundRough, max(0.78, paverDetail.a), pavers);
    groundRough = mix(groundRough, 0.94, min(1.0, sidewalk + curb));
  `, 0.48);

  const sidewalk = material('sidewalk', stone, {
    side: THREE.DoubleSide, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -1,
  }, /* glsl */`
    vec2 slabMeters = sidewalkAxes(vCampusWorld.xz);
    diffuseColor.rgb = sidewalkColor(slabMeters, texture2D(campusDiffuse, slabMeters).rgb);
  `, 0.10);

  const building = material('facade', stone, { vertexColors: true, roughness: 0.91 }, /* glsl */`
    diffuseColor.rgb = buildingAlbedo(diffuseColor.rgb, photoDetail);
    float roof = smoothstep(0.64, 0.94, abs(normalize(cross(dFdx(vCampusWorld), dFdy(vCampusWorld))).y));
    diffuseColor.rgb = mix(diffuseColor.rgb, aerialAlbedo(), roof * campusPhoto * 0.37);
  `, 0.43);

  const makeMasonry = (color) => material('stone', stone, { color, roughness: 0.79 }, /* glsl */`
    vec2 block = masonryCoords() / vec2(1.75, 0.68);
    block.x += mod(floor(block.y), 2.0) * 0.5;
    vec2 joint = min(fract(block), 1.0 - fract(block));
    vec2 width = fwidth(block);
    float mortar = (1.0 - smoothstep(0.008, 0.018 + width.x, joint.x)) +
                   (1.0 - smoothstep(0.01, 0.026 + width.y, joint.y));
    mortar = min(1.0, mortar) * (1.0 - smoothstep(55.0, 210.0, length(vViewPosition)));
    float variation = noiseCell(floor(block));
    diffuseColor.rgb *= mix(vec3(0.70), photoDetail * 1.21, 0.66)
      * mix(0.89, 1.11, variation) * (1.0 - mortar * 0.21);
  `, 0.55);

  const masonry = { granite: makeMasonry(0xcac1b1), marble: makeMasonry(0xe4ded3) };
  masonry.entry_glass = new THREE.MeshPhysicalMaterial({
    color: 0xa2b7be, metalness: 0.38, roughness: 0.10,
    clearcoat: 1.0, clearcoatRoughness: 0.06, reflectivity: 0.95,
    transparent: true, opacity: 0.48, depthWrite: false,
  });
  masonry.arcade_concrete = material('concrete', stone, { color: 0xbcb8ab, roughness: 0.86 }, /* glsl */`
    vec2 shutter = masonryCoords() / vec2(2.44, 1.22);
    vec2 cell = fract(shutter);
    vec2 edge = min(cell, 1.0 - cell);
    vec2 joint = smoothstep(vec2(0.001), vec2(0.003) + fwidth(shutter), edge);
    float value = dot(photoDetail, vec3(0.21,0.72,0.07));
    diffuseColor.rgb *= (0.73 + value * 0.65) * mix(0.83,1.0,min(joint.x,joint.y));
    vec2 tie = (fract(shutter * 2.0) - 0.5) * vec2(1.22,0.61);
    diffuseColor.rgb *= 1.0 - 0.24 * (1.0 - smoothstep(0.011, 0.019 + length(fwidth(tie)), length(tie)));
  `, 0.22);
  masonry.mlk_brick = material('brick', stone, { color: 0x785449, roughness: 0.90 }, /* glsl */`
    vec2 course = masonryCoords() / vec2(0.238, 0.078);
    course.x += mod(floor(course.y), 2.0) * 0.5;
    vec2 joint = min(fract(course), 1.0 - fract(course));
    vec2 face = smoothstep(vec2(0.015, 0.038), vec2(0.025, 0.056) + fwidth(course), joint);
    vec3 clay = diffuseColor.rgb * (0.83 + 0.23 * noiseCell(floor(course))) * (0.78 + photoDetail * 0.8);
    diffuseColor.rgb = mix(vec3(0.160, 0.113, 0.095), clay, min(face.x, face.y));
  `, 0.32);
  let canopyAt = null;
  if (aerial) {
    const { width, height } = aerial.image;
    const canvas = Object.assign(document.createElement('canvas'), { width, height });
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (context) {
      context.drawImage(aerial.image, 0, 0);
      const { data } = context.getImageData(0, 0, width, height);
      canopyAt = (x, z) => {
        const ix = Math.round((x - west) / (east - west) * (width - 1));
        const iz = Math.round((z - north) / (south - north) * (height - 1));
        if (ix < 2 || iz < 2 || ix >= width - 2 || iz >= height - 2) return false;
        let hits = 0;
        for (const [dx, dz] of [[0, 0], [-2, 0], [0, -2], [2, 0], [0, 2]]) {
          const pixel = 4 * ((iz + dz) * width + ix + dx);
          const [r, g, b] = data.subarray(pixel, pixel + 3);
          if (g > r + 5 && g > b + 12 && g < 110) hits++;
        }
        return hits >= 4;
      };
    }
  }

  const terrainBacking = new THREE.MeshStandardMaterial({
    color: aerial ? 0xe6dccb : 0x938570,
    map: aerial,
    roughness: 1,
    emissive: 0x22262b,
    emissiveIntensity: 0.21,
    side: THREE.DoubleSide,
  });
  return { terrain, terrainBacking, sidewalk, building, masonry, leaves, bark, night, canopyAt, waterNormal: asphalt.normal,
    indoor: { wood: indoor.diffuse, woodNormal: indoor.normal, woodRoughness: indoor.roughness, tile: paving.diffuse, tileNormal: paving.normal } };
}

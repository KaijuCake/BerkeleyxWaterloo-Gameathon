import * as THREE from 'three';

export const assetUrl = (path) => new URL(path, document.baseURI).href;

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

function makeGroundMask(data, sproul) {
  const [west, north, east, south] = data.bounds;
  const width = 2048;
  const height = Math.round(width * (south - north) / (east - west));
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  const context = canvas.getContext('2d');
  const scaleX = width / (east - west);
  const scaleY = height / (south - north);
  context.fillStyle = '#000';
  context.fillRect(0, 0, width, height);
  context.lineJoin = context.lineCap = 'round';
  const points = (ring) => {
    const [x, z] = ring[0];
    context.moveTo((x - west) * scaleX, (z - north) * scaleY);
    for (const [px, pz] of ring.slice(1)) context.lineTo((px - west) * scaleX, (pz - north) * scaleY);
  };
  context.fillStyle = '#00f';
  for (const [kind, rings] of data.greens) {
    if (kind !== 'water') continue;
    context.beginPath();
    for (const ring of rings) {
      points(ring);
      context.closePath();
    }
    context.fill('evenodd');
  }

  const ways = [['creek', '#00f', 1.3], ['street', '#f00', 7.0], ['service', '#f00', 3.1], ['walk', '#0f0', 2.0]];
  for (const [kind, color, widthMeters] of ways) {
    context.beginPath();
    context.strokeStyle = color;
    context.lineWidth = scaleX * widthMeters;
    for (const [feature, path] of data.paths) {
      if (feature === kind && path.length > 1) points(path);
    }
    context.stroke();
  }

  if (sproul) {
    context.fillStyle = '#0f0';
    for (const plaza of [sproul.upperPlaza, sproul.lowerPlaza]) {
      context.beginPath();
      points(plaza);
      context.closePath();
      context.fill();
    }
    context.strokeStyle = '#0f0';
    context.lineWidth = scaleX * 2.25;
    context.beginPath();
    for (const path of sproul.ramps) points(path);
    context.stroke();
    context.strokeStyle = '#ff0';
    context.lineWidth = scaleX * 0.19;
    context.setLineDash([scaleX * 2.7, scaleX * 4.1]);
    context.beginPath();
    points(sproul.telegraph.filter(([, z]) => z >= 295));
    context.stroke();
    context.setLineDash([]);
    context.lineWidth = scaleX * 0.29;
    for (const path of sproul.crossings) {
      const [x, z] = path[0];
      const [endX, endZ] = path.at(-1);
      const length = Math.hypot(endX - x, endZ - z);
      const dx = (endX - x) / length;
      const dz = (endZ - z) / length;
      context.beginPath();
      for (let distance = 1; distance < length - 1; distance += 0.86) {
        const mx = x + dx * distance;
        const mz = z + dz * distance;
        points([[mx - dz * 1.78, mz + dx * 1.78], [mx + dz * 1.78, mz - dx * 1.78]]);
      }
      context.stroke();
    }
  }

  const mask = new THREE.CanvasTexture(canvas);
  mask.generateMipmaps = true;
  mask.minFilter = THREE.LinearMipmapLinearFilter;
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

  async function surface(name, rough = true) {
    const [diffuse, normal, roughness] = await Promise.all([
      texture(name + '-diff.webp', { srgb: true, repeat: true }),
      texture(name + '-nor_gl.webp', { repeat: true }),
      rough ? texture(name + '-rough.webp', { repeat: true }) : null,
    ]);
    return { diffuse, normal, roughness };
  }

  const [aerial, stone, asphalt, grass, soil, paving, leaves, bark, indoor] = await Promise.all([
    texture('berkeley-naip.jpg', { srgb: true }),
    surface('stone'), surface('asphalt', false), surface('grass', false), surface('ground'), surface('paving'),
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
    groundMask: { value: makeGroundMask(data, sproul) },
    groundGrass: { value: grass.diffuse ?? neutral },
    groundAsphalt: { value: asphalt.diffuse ?? neutral },
    groundPaving: { value: paving.diffuse ?? neutral },
    grassNormal: { value: grass.normal ?? flat },
    asphaltNormal: { value: asphalt.normal ?? flat },
    pavingNormal: { value: paving.normal ?? flat },
    pavingRoughness: { value: paving.roughness ?? matte },
  };

  function material(type, maps, options, code, normalStrength) {
    const terrain = type === 'terrain';
    const building = type === 'facade';
    const uv = type === 'stone' || building ? 'masonryCoords()' : 'vCampusWorld.xz';
    const tileMeters = { terrain: 2.6, stone: 3.6, facade: 4.4 }[type];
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
        .replace('#include <common>', '#include <common>\n' + projection + detail + (building ? facade : '') + (terrain ?
          'uniform sampler2D groundMask, groundGrass, groundAsphalt, groundPaving, grassNormal, asphaltNormal, pavingNormal, pavingRoughness;' : ''))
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
      if (terrain) {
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
    float range = length(vViewPosition);
    float groundNear = mix(1.0 - smoothstep(12.0, 120.0, range),
      1.0 - smoothstep(37.0, 160.0, range), mask.g);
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
    vec3 land = mix(earth, turf, green);
    land = mix(land, tarmac, mask.r);
    land = mix(land, paving, mask.g);
    land = mix(land, vec3(0.026, 0.047, 0.048), mask.b * 0.76);
    land = mix(land, vec3(0.66, 0.63, 0.55), min(mask.r, mask.g) * 0.85);

    vec3 farGround = mix(diffuseColor.rgb, overhead * 0.98, campusPhoto);
    float photoShadow = clamp(dot(overhead, vec3(0.21, 0.72, 0.07)) * 2.2, 0.60, 1.12);
    vec3 nearGround = mix(land * mix(1.0, photoShadow, campusPhoto), farGround, campusPhoto * 0.17);
    nearGround = mix(nearGround, land * (0.97 + 0.03 * photoShadow), mask.g * 0.95);
    diffuseColor.rgb = mix(farGround, nearGround, groundNear);
    vec3 groundBump = mix(texture2D(campusNormal, campusUv).rgb, texture2D(grassNormal, turfUv).rgb, green);
    groundBump = mix(groundBump, texture2D(asphaltNormal, streetUv).rgb, mask.r);
    groundBump = mix(groundBump, texture2D(pavingNormal, pavingUv).rgb, mask.g);
    float groundRough = mix(texture2D(campusRoughness, campusUv).g, 0.99, green);
    groundRough = mix(groundRough, 0.94, mask.r);
    groundRough = mix(groundRough, max(0.78, texture2D(pavingRoughness, pavingUv).g), mask.g);
  `, 0.48);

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
  return { terrain, terrainBacking, building, masonry, leaves, bark, night, canopyAt, waterNormal: asphalt.normal,
    indoor: { wood: indoor.diffuse, woodNormal: indoor.normal, woodRoughness: indoor.roughness, tile: paving.diffuse, tileNormal: paving.normal } };
}

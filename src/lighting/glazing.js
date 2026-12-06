import * as THREE from 'three';

// One draw for a bank of frosted, arched lights in the existing north wall.
export function readingWindows(room) {
  const width = room.spec.width * 0.63,
    height = room.spec.ceiling * 0.51;
  const mat = new THREE.ShaderMaterial({
    uniforms: { evening: { value: 0 } },
    vertexShader: `varying vec2 st;
      void main(){ st=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `varying vec2 st; uniform float evening;
      void main(){
        vec2 bay=vec2(fract(st.x*6.),st.y);
        float archTop=0.69+0.30*sqrt(max(0.,1.-pow((bay.x-.5)/.405,2.)));
        float inside=min(min(bay.x-.09,.91-bay.x),min(archTop-bay.y,bay.y-.025));
        if(inside<0.) discard;
        vec2 pane=vec2((bay.x-.09)/.82,bay.y);
        vec2 d=abs(fract(pane*vec2(4.,4.)+.5)-.5);
        float metal=min(min(d.x*.205,d.y*.25),inside);
        float glass=smoothstep(.008,.014,metal)*smoothstep(.01,.036,inside);
        vec3 daylight=mix(vec3(.60,.72,.75),vec3(1.35,1.28,1.05),bay.y);
        vec3 night=mix(vec3(.025,.043,.053),vec3(.068,.091,.105),bay.y);
        vec3 frame=mix(vec3(.19,.157,.109),vec3(.037,.033,.026),evening);
        gl_FragColor=vec4(mix(frame,mix(daylight,night,evening),glass),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const bank = new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat);
  bank.position.set(
    room.origin.x,
    room.origin.y + room.spec.ceiling * 0.53,
    room.origin.z - room.spec.depth / 2 + 0.24,
  );
  return bank;
}

export function nightSky(scene) {
  const panorama = scene.background?.isTexture ? scene.background : null;
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthTest: false,
    depthWrite: false,
    // Use the opaque render queue so the sky paints before walls and glass.
    blending: THREE.CustomBlending,
    blendSrc: THREE.SrcAlphaFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    defines: panorama ? { HAS_SKY: 1 } : {},
    uniforms: { pano: { value: panorama }, amount: { value: 0 } },
    vertexShader: `varying vec3 direction;void main(){
      direction=position;
      gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
      gl_Position.z=gl_Position.w;
    }`,
    fragmentShader: `varying vec3 direction;uniform sampler2D pano;uniform float amount;
      void main(){
        vec3 dir=normalize(direction);
        float h=smoothstep(-.05,.80,dir.y);
        vec3 sky=mix(vec3(.046,.065,.091),vec3(.007,.013,.023),h);
        #ifdef HAS_SKY
          vec2 uv=vec2(atan(dir.z,dir.x)*.15915494+.5,asin(clamp(dir.y,-1.,1.))*.31830989+.5);
          float l=dot(texture2D(pano,uv).rgb,vec3(.2126,.7152,.0722));
          sky+=vec3(.012,.014,.017)*smoothstep(.32,1.6,log2(1.+l));
        #endif
        gl_FragColor=vec4(sky,amount);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  scene.add(mesh);
  return mesh;
}

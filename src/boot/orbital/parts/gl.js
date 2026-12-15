/* eslint-disable */
// OrbitalScene methods: Three.js scene, shaders and GPU buffers.
import * as THREE from "three";

export const gl = {
  // ---------- GLSL ----------
  glslCommon(nSat) {
    return `
#define NSAT ${nSat}
uniform float uTime; uniform float uOrbT; uniform float uFocusMix; uniform float uExit;
uniform vec4 uOrbA[NSAT]; uniform vec4 uOrbB[NSAT]; uniform vec4 uOrbC[NSAT];
vec3 satPos(int i){ vec4 A=uOrbA[i]; float th=A.w+uOrbT*uOrbB[i].x; float x=cos(th), y0=sin(th); float y=y0*cos(A.y), z=y0*sin(A.y); float cn=cos(A.z), sn=sin(A.z); return vec3(x*cn-y*sn, x*sn+y*cn, z)*A.x; }
vec3 nodePos(vec4 s){ if (s.w < -0.5) return s.xyz; return satPos(int(s.w+0.5)) + s.xyz; }
vec3 curvePt(vec3 pa, vec3 pb, float s){
  float ra=length(pa), rb=length(pb);
  if (ra>1.05||rb>1.05){ vec3 c=mix(pa,pb,s); float L=length(c); return c/L*max(L,1.012); }
  vec3 na=pa/ra, nb=pb/rb;
  float om=acos(clamp(dot(na,nb),-1.,1.)); vec3 n;
  if (om<1e-3) n=normalize(mix(na,nb,s)); else n=(sin((1.-s)*om)*na+sin(s*om)*nb)/sin(om);
  return n*(mix(ra,rb,s)+0.16*om*sin(3.14159265*s));
}
uniform sampler2D uEdgeTex;
vec4 edgeData(float e){ int ei=int(e+0.5); return texelFetch(uEdgeTex, ivec2(ei%1024, ei/1024), 0); }
`;
  },

  initGL() {
    const T = THREE;
    this.renderer = new T.WebGLRenderer({
      canvas: this.canvas,
      antialias: false,
      alpha: false,
      preserveDrawingBuffer: true,
      powerPreference: "high-performance",
    });
    if (this.renderer.capabilities.isWebGL2 === false) throw new Error("WebGL2 required");
    this.renderer.setClearColor(0x000000, 1);
    this.scene = new T.Scene();
    this.camera = new T.PerspectiveCamera(18, 1, 0.1, 100);
    this.earth = new T.Group();
    this.earth.matrixAutoUpdate = false;
    this.scene.add(this.earth);
    const nSat = this.SV.length;
    const v4 = (f) => this.orb.map((o, i) => f(o, i));
    this.U = {
      uTime: { value: 0 },
      uOrbT: { value: 0 },
      uFocusMix: { value: 0 },
      uOrbA: { value: v4((o) => new T.Vector4(o.a, o.inc, o.node, o.phase)) },
      uOrbB: { value: v4((o) => new T.Vector4(o.w, o.spin0, o.spinRate, o.tx)) },
      uOrbC: { value: v4((o) => new T.Vector4(o.tz, 0, 0, 0)) },
      uSatS: { value: v4(() => new T.Vector4(0, 0, 0, 0)) },
      uSatF: { value: v4(() => new T.Vector4(0, 0, 0, 0)) },
      uEdgeTex: { value: null },
      uNodeTex: { value: null },
      uMask: { value: null },
      uHasMask: { value: 0 },
      uLandK: { value: 0 },
      uIntro: { value: 0 },
      uStep: { value: 6 },
      uMark: { value: 2 },
      uDim: { value: 1 },
      uGeoSel: { value: 0 },
      uFv: { value: Array.from({ length: 16 }, () => new T.Vector3()) },
      uFn: { value: 0 },
      uVox: { value: 0.01 },
      uPx: { value: 2 },
      uDist: { value: 9 },
      uPackets: { value: 1 },
      uReduced: { value: this.reduced ? 1 : 0 },
      uExit: { value: 0 },
      uOut: { value: 0 },
      uOutFocus: { value: -1 },
      uOutFocusA: { value: 0 },
    };
    this.maskTex = new T.DataTexture(new Uint8Array(720 * 360), 720, 360, T.RedFormat, T.UnsignedByteType);
    this.maskTex.minFilter = this.maskTex.magFilter = T.NearestFilter;
    this.maskTex.needsUpdate = true;
    this.U.uMask.value = this.maskTex;
    this.common = this.glslCommon(nSat);

    // Globe: the original screen-space pixel lattice, as a fragment shader on a sphere that also writes depth.
    const globe = new T.Mesh(
      new T.SphereGeometry(1, 160, 120),
      new T.ShaderMaterial({
        uniforms: this.U,
        vertexShader: `varying vec3 vE; varying vec3 vN; void main(){ vE=position; vN=normalize(normalMatrix*normal); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
        fragmentShader: `
uniform sampler2D uMask; uniform float uHasMask, uLandK, uIntro, uStep, uMark, uDim, uGeoSel; uniform vec3 uFv[16]; uniform int uFn;
varying vec3 vE; varying vec3 vN;
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
void main(){
  vec2 cell=floor(gl_FragCoord.xy/uStep); vec2 inC=gl_FragCoord.xy-cell*uStep;
  if (inC.x>=uMark||inC.y>=uMark){ gl_FragColor=vec4(0.,0.,0.,1.); return; }
  float n1=h21(cell), n2=h21(cell+71.3);
  if (n1>uIntro){ gl_FragColor=vec4(0.,0.,0.,1.); return; }
  vec3 e=normalize(vE);
  float lat=degrees(asin(clamp(e.z,-1.,1.))), lon=degrees(atan(e.y,e.x));
  float land=0.;
  if (uHasMask>0.5){ int c=int(floor((lon+180.)*2.)); c=((c%720)+720)%720; int r=clamp(int(floor((90.-lat)*2.)),0,359); land=texelFetch(uMask,ivec2(c,r),0).r>0.5?1.:0.; if (land>0.5&&n1>uLandK) land=0.; }
  vec3 n=normalize(vN); float lit=dot(n,normalize(vec3(-0.42,0.48,0.77)));
  float shade=sqrt(max(0.03,0.35*n.z+0.65*max(lit,0.)));
  float v;
  if (land>0.5) v=(92.+158.*shade+22.*n2)/255.;
  else { if (n2>0.42){ gl_FragColor=vec4(0.,0.,0.,1.); return; } v=(10.+22.*shade)/255.; }
  if (uDim<0.999){ float f=uDim; if (uFn>0){ float b=-1.; for(int k=0;k<16;k++){ if(k>=uFn) break; b=max(b,dot(e,uFv[k])); } float s=b<=0.955?0.:b>=0.993?1.:(b-0.955)/0.038; f=uDim+(1.-uDim)*s*s*(3.-2.*s); } v*=f; }
  vec3 col=vec3(min(v,1.));
  if (uGeoSel>0.5&&land>0.5) col=vec3(v)*vec3(0.44,0.84,0.65);
  gl_FragColor=vec4(col,1.);
}`,
      }),
    );
    globe.renderOrder = 0;
    this.earth.add(globe);

    // Satellites: every voxel of every subsystem in one point cloud; orbit, spin and state run in the shader.
    let nv = 0;
    this.orb.forEach((o) => {
      nv += o.vox.length;
    });
    const vv = new Float32Array(nv * 3),
      va = new Float32Array(nv * 4);
    let q = 0;
    this.orb.forEach((o, i) => {
      const r = this.rng(this.hashStr(this.SV[i].id) ^ 77);
      o.vox.forEach((v, k) => {
        vv.set(v, q * 3);
        va.set([i, r(), k === o.c0 ? 1 : 0, r()], q * 4);
        q++;
      });
    });
    const vg = new T.BufferGeometry();
    vg.setAttribute("position", new T.BufferAttribute(new Float32Array(nv * 3), 3));
    vg.setAttribute("aVox", new T.BufferAttribute(vv, 3));
    vg.setAttribute("aV", new T.BufferAttribute(va, 4));
    const vox = new T.Points(
      vg,
      new T.ShaderMaterial({
        uniforms: this.U,
        vertexShader:
          this.common +
          `
uniform vec4 uSatS[NSAT]; uniform vec4 uSatF[NSAT]; uniform float uVox, uPx, uDist, uReduced;
attribute vec3 aVox; attribute vec4 aV; varying vec3 vC;
float h11(float x){ return fract(sin(x*127.1)*43758.5453); }
void main(){
  int i=int(aV.x+0.5); vec4 st=uSatS[i]; vec4 fo=uSatF[i];
  float age=uTime-st.y, r=aV.y;
  float ang=uOrbB[i].y+uOrbT*uOrbB[i].z, ca=cos(ang), sa=sin(ang);
  vec3 p=vec3(aVox.x*ca+aVox.z*sa, aVox.y, -aVox.x*sa+aVox.z*ca);
  float tx=uOrbB[i].w, tz=uOrbC[i].x;
  p=vec3(p.x, p.y*cos(tx)-p.z*sin(tx), p.y*sin(tx)+p.z*cos(tx));
  p=vec3(p.x*cos(tz)-p.y*sin(tz), p.x*sin(tz)+p.y*cos(tz), p.z);
  float level=1., tone=0., show=1.; vec2 off=vec2(0.);
  if (st.x<0.5){ show=aV.z; level=0.35; }
  else if (st.x<1.5){ float k=uReduced>0.5?1.:(st.z>0.?clamp(age/st.z,0.,1.):min(0.85,age/0.9));
    if (r<=k){ if (k-r<0.08&&k<1.) tone=1.; }
    else if (r<=k+0.3){ float stp=floor(uTime/0.09); off=(vec2(h11(r*91.+stp),h11(r*37.+stp*1.7))-0.5)*12.; level=0.4; }
    else show=0.; }
  else if (st.x<2.5){ if (uReduced<0.5&&age<0.32&&mod(floor(r*97.)+floor(age/0.04),5.)<1.) tone=1.; if (st.w>0.5&&aV.z>0.5) tone=2.; }
  else if (st.x<3.5){ if (r<0.45) tone=2.; else { float qq=uReduced>0.5?1.:age/1.6; if (qq>=1.) show=0.; off=(vec2(h11(r*13.),h11(r*29.))-0.5)*18.*qq; level=0.5*(1.-qq); } }
  else { if (r>0.3) show=0.; level=0.3; }
  vec3 sp=satPos(i); vec4 c=modelViewMatrix*vec4(sp,1.);
  vec3 pv=c.xyz+(p+vec3(off,0.))*uVox;
  gl_Position=projectionMatrix*vec4(pv,1.);
  gl_PointSize=show>0.5?uPx:0.;
  float zc=clamp((c.z+uDist)/length(sp),-1.,1.), depthF=0.5+0.25*(zc+1.);
  float lp=length(p), light=0.68+0.32*(lp>0.?dot(p/lp,normalize(vec3(-0.42,0.48,0.77))):0.);
  float val=0.92*light*depthF*level*mix(1., fo.x>0.5?1.:0.38, uFocusMix);
  vec3 col=vec3(val);
  if (tone==1.) col=vec3(0.71,0.94,0.82)*level;
  else if (tone==2.) col=vec3(0.76,0.63,0.42)*(0.4+0.6*val/0.92);
  else if (fo.y>0.5) col=mix(col,vec3(0.44,0.84,0.65)*val/0.92,0.45);
  vC=col*(1.-0.85*uExit);
}`,
        fragmentShader: `varying vec3 vC; void main(){ gl_FragColor=vec4(vC,1.); }`,
      }),
    );
    vox.frustumCulled = false;
    vox.renderOrder = 1;
    this.earth.add(vox);
    this.resize();
  },

  buildNetworkGL() {
    const T = THREE,
      net = this.net,
      N = net.N,
      E = net.edges;
    const W = 1024;
    const mkTex = (n) => {
      const h = Math.max(1, Math.ceil(n / W)),
        d = new Float32Array(W * h * 4);
      const tx = new T.DataTexture(d, W, h, T.RGBAFormat, T.FloatType);
      tx.minFilter = tx.magFilter = T.NearestFilter;
      tx.needsUpdate = true;
      return tx;
    };
    this.edgeTexObj = mkTex(E.length);
    this.edgeTex = this.edgeTexObj.image.data;
    for (let k = 0; k < E.length; k++) {
      this.edgeTex[k * 4] = -1000;
      this.edgeTex[k * 4 + 1] = 0.1;
    }
    this.nodeTexObj = mkTex(N.length);
    this.nodeTex = this.nodeTexObj.image.data;
    for (let i = 0; i < N.length; i++) {
      this.nodeTex[i * 4] = -1000;
      this.nodeTex[i * 4 + 2] = -1;
    }
    this.U.uEdgeTex.value = this.edgeTexObj;
    this.U.uNodeTex.value = this.nodeTexObj;
    this.eEnd = new Float32Array(E.length);
    const spec = (x) => (x.sat !== undefined ? [0, 0, 0, x.sat] : N[x.node].spec);

    // Connections: GPU line segments, 14 per edge; endpoints, curvature and visibility all computed in the shader.
    const SEG = 14,
      nvx = E.length * SEG * 2;
    const la = new Float32Array(nvx * 4),
      lb = new Float32Array(nvx * 4),
      ls = new Float32Array(nvx * 2);
    let q = 0;
    E.forEach((ed) => {
      const A = spec(ed.a),
        B = spec(ed.b);
      for (let s = 0; s < SEG; s++)
        for (let h = 0; h < 2; h++) {
          la.set(A, q * 4);
          lb.set(B, q * 4);
          ls[q * 2] = (s + h) / SEG;
          ls[q * 2 + 1] = ed.k;
          q++;
        }
    });
    const lg = new T.BufferGeometry();
    lg.setAttribute("position", new T.BufferAttribute(new Float32Array(nvx * 3), 3));
    lg.setAttribute("aA", new T.BufferAttribute(la, 4));
    lg.setAttribute("aB", new T.BufferAttribute(lb, 4));
    lg.setAttribute("aSE", new T.BufferAttribute(ls, 2));
    // max blending: converging connections never sum past the brightest single one
    const lines = new T.LineSegments(
      lg,
      new T.ShaderMaterial({
        uniforms: this.U,
        transparent: true,
        depthWrite: false,
        blending: T.CustomBlending,
        blendEquation: T.MaxEquation,
        vertexShader:
          this.common +
          `
attribute vec4 aA; attribute vec4 aB; attribute vec2 aSE; varying float vA;
void main(){
  vec4 ed=edgeData(aSE.y);
  vec3 p=curvePt(nodePos(aA), nodePos(aB), aSE.x);
  float k=(uTime-ed.x)/max(ed.y,1e-3);
  float env=(k<0.||k>1.)?0.:smoothstep(0.,0.16,k)*(1.-smoothstep(0.5,1.,k));
  float inF=step(0.5,ed.w);
  float a=env*abs(ed.z);
  a=mix(a, min(0.55, a)+(ed.w>1.5?0.34:inF*0.1), uFocusMix*inF);
  a*=mix(1., 0.05, uFocusMix*(1.-inF));
  vA=a*(1.-uExit);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
}`,
        fragmentShader: `varying float vA; void main(){ if (vA<0.004) discard; gl_FragColor=vec4(vec3(0.86*vA),1.); }`,
      }),
    );
    lines.frustumCulled = false;
    lines.renderOrder = 2;
    this.earth.add(lines);

    // Packets: two square pixels per edge (head and trail), placed along the curve in the shader.
    const np = E.length * 2,
      pa = new Float32Array(np * 4),
      pb = new Float32Array(np * 4),
      ps = new Float32Array(np * 2);
    q = 0;
    E.forEach((ed) => {
      const A = spec(ed.a),
        B = spec(ed.b);
      for (let h = 0; h < 2; h++) {
        pa.set(A, q * 4);
        pb.set(B, q * 4);
        ps[q * 2] = h;
        ps[q * 2 + 1] = ed.k;
        q++;
      }
    });
    const pg = new T.BufferGeometry();
    pg.setAttribute("position", new T.BufferAttribute(new Float32Array(np * 3), 3));
    pg.setAttribute("aA", new T.BufferAttribute(pa, 4));
    pg.setAttribute("aB", new T.BufferAttribute(pb, 4));
    pg.setAttribute("aSE", new T.BufferAttribute(ps, 2));
    const packets = new T.Points(
      pg,
      new T.ShaderMaterial({
        uniforms: this.U,
        transparent: true,
        depthWrite: false,
        blending: T.CustomBlending,
        blendEquation: T.MaxEquation,
        vertexShader:
          this.common +
          `
uniform float uPx, uPackets; attribute vec4 aA; attribute vec4 aB; attribute vec2 aSE; varying float vP;
void main(){
  vec4 ed=edgeData(aSE.y);
  float k=(uTime-ed.x)/max(ed.y,1e-3);
  float s=k-aSE.x*0.05;
  float vis=(k>0.&&k<1.&&s>0.)?1.:0.;
  if (ed.z<0.) s=1.-s;
  vec3 p=curvePt(nodePos(aA), nodePos(aB), clamp(s,0.,1.));
  float inF=step(0.5,ed.w);
  float a=(aSE.x<0.5?0.9:0.38)*min(1.,abs(ed.z)*1.8);
  a*=mix(1.,0.,uFocusMix*(1.-inF));
  vP=a*vis*uPackets*(1.-uExit);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
  gl_PointSize=vP>0.01?(aSE.x<0.5?2.:1.)*uPx:0.;
}`,
        fragmentShader: `varying float vP; void main(){ if (vP<0.01) discard; gl_FragColor=vec4(vec3(0.92*vP),1.); }`,
      }),
    );
    packets.frustumCulled = false;
    packets.renderOrder = 3;
    this.earth.add(packets);

    // Entities (2 px) and records (1 px): one point cloud; brightness and arrival pulses from the node texture.
    const nn = N.length,
      na = new Float32Array(nn * 4),
      ni = new Float32Array(nn * 4);
    N.forEach((o, i) => {
      na.set(o.spec, i * 4);
      ni.set([o.tier, i, 0, 0], i * 4);
    });
    const ng = new T.BufferGeometry();
    ng.setAttribute("position", new T.BufferAttribute(new Float32Array(nn * 3), 3));
    ng.setAttribute("aSpec", new T.BufferAttribute(na, 4));
    ng.setAttribute("aInfo", new T.BufferAttribute(ni, 4));
    const nodes = new T.Points(
      ng,
      new T.ShaderMaterial({
        uniforms: this.U,
        transparent: true,
        depthWrite: false,
        vertexShader:
          this.common +
          `
uniform sampler2D uNodeTex; uniform float uPx; attribute vec4 aSpec; attribute vec4 aInfo; varying float vB;
void main(){
  int ni=int(aInfo.y+0.5);
  vec4 nd=texelFetch(uNodeTex, ivec2(ni%1024, ni/1024), 0);
  float gate=nd.z<0.?0.:clamp((uTime-nd.z)/0.5,0.,1.);
  bool sec=aInfo.x<1.5;
  float since=uTime-nd.x, pulse=since>=0.?exp(-since/0.2):0.;
  float b=(sec?0.52:0.2)+pulse*(sec?0.45:0.6);
  float f=nd.y;
  b=mix(b, f>1.5?1.:f>0.5?max(b,0.8):b*0.22, uFocusMix);
  vB=min(b,1.)*gate*(1.-uExit);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(nodePos(aSpec),1.);
  float sz=(sec?2.:1.)*uPx; if (f>1.5) sz=floor(sz*mix(1.,2.,uFocusMix)+0.5);
  gl_PointSize=vB>0.01?sz:0.;
}`,
        fragmentShader: `varying float vB; void main(){ if (vB<0.01) discard; gl_FragColor=vec4(vec3(vB),1.); }`,
      }),
    );
    nodes.frustumCulled = false;
    nodes.renderOrder = 4;
    this.earth.add(nodes);
  },

  // District outlines from the Census file: loaded the first time someone zooms in, faded in with zoom.
  loadOutlines() {
    this.outlineLoading = true;
    fetch(this.DIST)
      .then((r) => {
        if (!r.ok) throw new Error("districts " + r.status);
        return r.arrayBuffer();
      })
      .then((buf) => {
        const T = THREE,
          a = new Int16Array(buf),
          pos = [],
          nodeA = [];
        let i = 0;
        while (i < a.length) {
          const ni = a[i],
            n = a[i + 1];
          i += 2;
          let prev = null;
          for (let k = 0; k < n; k++) {
            const v = this.geoVec(a[i] / 100, a[i + 1] / 100, 1.0015);
            i += 2;
            if (prev) {
              pos.push(prev[0], prev[1], prev[2], v[0], v[1], v[2]);
              nodeA.push(ni, ni);
            }
            prev = v;
          }
        }
        const geo = new T.BufferGeometry();
        geo.setAttribute("position", new T.BufferAttribute(new Float32Array(pos), 3));
        geo.setAttribute("aNode", new T.BufferAttribute(new Float32Array(nodeA), 1));
        const lines = new T.LineSegments(
          geo,
          new T.ShaderMaterial({
            uniforms: this.U,
            transparent: true,
            depthWrite: false,
            vertexShader: `uniform float uOut, uOutFocus, uOutFocusA; attribute float aNode; varying float vA;
void main(){ vA = abs(aNode-uOutFocus)<0.5 ? max(uOut, uOutFocusA) : uOut; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
            fragmentShader: `varying float vA; void main(){ if (vA<0.004) discard; gl_FragColor=vec4(vec3(0.78),vA); }`,
          }),
        );
        lines.frustumCulled = false;
        lines.renderOrder = 1;
        this.earth.add(lines);
        this.outlines = lines;
      })
      .catch((err) => {
        console.error(err);
        this.outlineLoading = false;
        this.outlines = "failed";
      });
  },
};

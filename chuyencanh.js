/* Bàn dựng video — bộ chuyển cảnh chạy bằng card đồ họa (WebGL).
   Mỗi chuyển cảnh nhận 2 hình (cảnh trước A, cảnh sau B) và tiến độ t từ 0 tới 1.
   Có mờ chuyển động thật (motion blur) theo vận tốc, trộn màu trong không gian ánh sáng tuyến tính
   để hòa tan không bị tối ở giữa. Không có WebGL thì trả về null để trang dùng cách vẽ cũ. */
(function () {
  'use strict';
  const VS = 'attribute vec2 p;varying vec2 uv;void main(){uv=p*.5+.5;gl_Position=vec4(p,0.,1.);}';
  const HEAD = `precision highp float;
varying vec2 uv;uniform sampler2D A,B;uniform float t,e,k,v;uniform vec2 R,dir;
const float PI=3.14159265;
vec2 mr(vec2 u){return 1.-abs(1.-mod(abs(u),2.));}
vec3 lin(vec3 c){return c*c;}
vec3 gam(vec3 c){return sqrt(max(c,0.));}
vec3 a(vec2 u){return texture2D(A,mr(u)).rgb;}
vec3 b(vec2 u){return texture2D(B,mr(u)).rgb;}
float hs(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
float asp(){return R.x/R.y;}
`;
  /* t: tiến độ tuyến tính; e: tiến độ đã làm mềm (easing); v: vận tốc chuẩn hóa (để tính độ nhòe);
     k: độ nhòe mỗi khung; dir: hướng lia (nội dung trôi ngược hướng này) */
  const FS = {
    /* Hòa tan: trộn trong ánh sáng tuyến tính, không tối giữa chừng */
    fade: `void main(){gl_FragColor=vec4(gam(mix(lin(a(uv)),lin(b(uv)),e)),1.);}`,

    /* Hòa mờ: cả hai cảnh nhòe dần như mất nét rồi rõ lại */
    mo: `void main(){float r=sin(PI*t)*.03,rot=hs(uv*R)*6.283;vec3 sa=vec3(0.),sb=vec3(0.);
for(int i=0;i<24;i++){float fi=float(i),an=fi*2.39996+rot,rd=sqrt((fi+.5)/24.)*r;vec2 o=vec2(cos(an)/asp(),sin(an))*rd;sa+=lin(a(uv+o));sb+=lin(b(uv+o));}
vec3 c=mix(sa,sb,e)/24.;c*=1.+.06*sin(PI*t);gl_FragColor=vec4(gam(c),1.);}`,

    /* Lia máy / trượt: đẩy cảnh A ra, B vào, nhòe theo vận tốc như máy quay lia nhanh */
    push: `vec3 S(vec2 P){float th=max(dir.x,0.)+max(dir.y,0.);if(dot(P,dir)>th)return lin(b(P-dir));return lin(a(P));}
void main(){float j0=hs(uv*R+t)-.5;vec3 c=vec3(0.);float bl=v*k;
for(int i=0;i<28;i++){float o=(float(i)+j0)/27.-.5;c+=S(uv+dir*(e+o*bl));}
gl_FragColor=vec4(gam(c/28.),1.);}`,

    /* Phóng vào: B phóng từ lớn về vừa khung, có nhòe tỏa tâm, A lùi nhẹ */
    zoom: `void main(){vec2 C=vec2(.5);vec3 sa=vec3(0.),sb=vec3(0.);float za=1.+.12*e,zb=1.3-.3*e,st=.12*sin(PI*t);float j0=hs(uv*R);
for(int i=0;i<16;i++){float f=1.-(float(i)+j0)/16.*st;sa+=lin(a(C+(uv-C)/za*f));sb+=lin(b(C+(uv-C)/zb*f));}
gl_FragColor=vec4(gam(mix(sa,sb,smoothstep(.15,.85,t))/16.),1.);}`,

    /* Phóng xuyên: lao vào tâm cảnh A thật nhanh rồi bung ra cảnh B, nhòe tỏa tâm mạnh */
    xuyen: `void main(){vec2 C=vec2(.5);float s=smoothstep(0.,.5,t),q=smoothstep(.5,1.,t);float st=.5*sin(PI*t);
float zA=1.+2.*s*s,zB=3.-2.*(q*(2.-q));float j0=hs(uv*R);vec3 c=vec3(0.);bool useB=t>.5;
for(int i=0;i<24;i++){float f=1.-(float(i)+j0)/24.*st;vec2 d=(uv-C)*f;c+=useB?lin(b(C+d/zB)):lin(a(C+d/zA));}
c/=24.;c*=1.+.35*exp(-pow((t-.5)*6.,2.));gl_FragColor=vec4(gam(c),1.);}`,

    /* Quét ngang: mép quét mềm, hơi nghiêng, có vệt sáng nhẹ ở mép */
    wipe: `void main(){vec2 p=uv;float x=p.x+(p.y-.5)*.18;float pos=e*1.36-.18,f=.06;float m=smoothstep(pos-f,pos+f,x);
vec3 c=mix(lin(b(uv)),lin(a(uv)),m);c+=vec3(1.,.95,.85)*.35*exp(-pow((x-pos)/.025,2.))*sin(PI*t);gl_FragColor=vec4(gam(c),1.);}`,

    /* Mở tròn: B mở ra từ giữa thành vòng tròn mép mềm */
    tron: `void main(){vec2 d=(uv-.5)*vec2(asp(),1.);float rmax=length(vec2(asp(),1.))*.5+.05;float r=e*rmax;float m=smoothstep(r,r-.035,length(d));
vec3 c=mix(lin(a(uv)),lin(b(uv)),m);gl_FragColor=vec4(gam(c),1.);}`,

    /* Lóe sáng ánh phim: vệt sáng ấm quét chéo qua, hai cảnh hòa dưới ánh sáng */
    sang: `void main(){vec2 p=(uv-.5)*vec2(asp(),1.);float pk=pow(sin(PI*t),1.5);vec2 c1=vec2(-.9+1.8*t,.35-.5*t),c2=vec2(.7-1.2*t,-.3+.4*t);
float g=exp(-dot(p-c1,p-c1)*3.5)+.7*exp(-dot(p-c2,p-c2)*6.);vec3 L=vec3(1.,.62,.32)*g*1.05+vec3(1.,.85,.7)*.22;
vec3 c=mix(lin(a(uv)),lin(b(uv)),smoothstep(.3,.7,t));c=c+L*pk*(1.-c*.65);c=c/(1.+c*.18*pk);gl_FragColor=vec4(gam(c),1.);}`,

    /* Nhiễu số: xé hình theo dải, lệch màu RGB, rất ngắn — hợp sản phẩm công nghệ */
    nhieu: `void main(){float I=pow(sin(PI*t),2.);float fr=floor(t*14.);float row=floor(uv.y*mix(8.,26.,hs(vec2(fr,1.))));
float r1=hs(vec2(row,fr)),sh=(r1-.5)*.25*I*step(.45,r1);vec2 u=vec2(uv.x+sh,uv.y);float ca=.025*I;
bool useB=t>.5?hs(vec2(row,fr+7.))>.12*I:hs(vec2(row,fr+3.))<.25*I*step(.35,t);
vec3 c=useB?vec3(b(u+vec2(ca,0.)).r,b(u).g,b(u-vec2(ca,0.)).b):vec3(a(u+vec2(ca,0.)).r,a(u).g,a(u-vec2(ca,0.)).b);
float ln=step(.9,fract(uv.y*R.y*.25))*.12*I;c=c*(1.-ln)+I*.08*vec3(hs(uv*R+fr));gl_FragColor=vec4(c,1.);}`
  };

  /* Thông tin từng kiểu: tên hiện trên trang, shader, đường cong mềm, thời lượng gợi ý (nhân với độ dài chung) */
  const easeIO3 = x => x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  const easeIO4 = x => x < .5 ? 8 * x * x * x * x : 1 - Math.pow(-2 * x + 2, 4) / 2;
  const dIO4 = x => x < .5 ? 32 * x * x * x : 4 * Math.pow(-2 * x + 2, 3);
  const dIO3 = x => x < .5 ? 12 * x * x : 3 * Math.pow(-2 * x + 2, 2);
  const sine = x => .5 - .5 * Math.cos(Math.PI * x);
  const KINDS = {
    fade: { fs: 'fade', ease: sine, mul: 1 },
    mo: { fs: 'mo', ease: sine, mul: 1.1 },
    slide: { fs: 'push', ease: easeIO3, vel: dIO3, mul: .9, dir: [1, 0], blur: .55 },
    up: { fs: 'push', ease: easeIO3, vel: dIO3, mul: .9, dir: [0, -1], blur: .55 },
    lia: { fs: 'push', ease: easeIO4, vel: dIO4, mul: .75, dir: [1, 0], blur: 1 },
    zoom: { fs: 'zoom', ease: easeIO3, mul: 1 },
    xuyen: { fs: 'xuyen', ease: x => x, mul: .9 },
    wipe: { fs: 'wipe', ease: easeIO3, mul: 1 },
    tron: { fs: 'tron', ease: easeIO3, mul: 1.1 },
    sang: { fs: 'sang', ease: sine, mul: 1.4 },
    nhieu: { fs: 'nhieu', ease: x => x, mul: .6 }
  };

  let cv = null, gl = null, buf = null, tex = [null, null], progs = {}, okState = null;
  function compile(type, src) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { const m = gl.getShaderInfoLog(s); gl.deleteShader(s); throw new Error(m); }
    return s;
  }
  function prog(name) {
    if (progs[name]) return progs[name];
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl.VERTEX_SHADER, VS));
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, HEAD + FS[name]));
    gl.bindAttribLocation(p, 0, 'p'); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}; for (const n of ['A', 'B', 't', 'e', 'k', 'v', 'R', 'dir']) u[n] = gl.getUniformLocation(p, n);
    return progs[name] = { p, u };
  }
  function init() {
    if (okState !== null) return okState;
    try {
      cv = document.createElement('canvas'); cv.width = cv.height = 2;
      gl = cv.getContext('webgl', { premultipliedAlpha: false, preserveDrawingBuffer: true, antialias: false, alpha: false }) ||
           cv.getContext('experimental-webgl', { preserveDrawingBuffer: true });
      if (!gl) return okState = false;
      buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      for (let i = 0; i < 2; i++) {
        tex[i] = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex[i]);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      }
      for (const n of Object.keys(FS)) prog(n);
      cv.addEventListener('webglcontextlost', e => { e.preventDefault(); okState = false; });
      return okState = true;
    } catch (e) { console.warn('Chuyển cảnh GPU không dùng được:', e); return okState = false; }
  }
  /* Vẽ chuyển cảnh. A, B: canvas cùng cỡ. t: 0..1 tuyến tính. o: {dir:[x,y], fps, dur} */
  function render(kind, A, B, t, o) {
    if (!init()) return null;
    const K = KINDS[kind]; if (!K) return null;
    const W = A.width, H = A.height;
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    try {
      const P = prog(K.fs); gl.useProgram(P.p); gl.viewport(0, 0, W, H);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex[0]); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, A);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tex[1]); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, B);
      gl.uniform1i(P.u.A, 0); gl.uniform1i(P.u.B, 1);
      const x = Math.min(1, Math.max(0, t)), e = K.ease(x);
      const fps = (o && o.fps) || 30, dur = Math.max(.05, (o && o.dur) || .4);
      const d = (o && o.dir) || K.dir || [1, 0];
      gl.uniform1f(P.u.t, x); gl.uniform1f(P.u.e, e);
      gl.uniform1f(P.u.v, K.vel ? K.vel(x) : 0);
      /* nhòe = quãng đường đi trong nửa khung hình (màn trập 180°) */
      gl.uniform1f(P.u.k, (K.blur || 0) * .5 / (fps * dur));
      gl.uniform2f(P.u.R, W, H); gl.uniform2f(P.u.dir, d[0], d[1]);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return cv;
    } catch (err) { console.warn('Lỗi vẽ chuyển cảnh:', err); return null; }
  }
  window.ChuyenCanh = { init, render, kinds: KINDS, has: k => !!KINDS[k], mul: k => (KINDS[k] || {}).mul || 1 };
})();

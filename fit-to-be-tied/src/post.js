// The projector: gate weave, soft lens, grain, dust, scratches and a dark rounded frame.
const VS = 'attribute vec2 p;varying vec2 u;void main(){u=p*.5+.5;gl_Position=vec4(p,0.,1.);}';
const FS = `precision mediump float;varying vec2 u;uniform sampler2D t;uniform sampler2D n;uniform vec2 px;uniform vec4 r;uniform vec4 k;uniform float wet;uniform float amt;
void main(){vec2 q=u+(r.xy-.5)*vec2(.0011,.0016)*amt;vec2 c=q-.5;q+=c*dot(c,c)*.006;
vec3 a=texture2D(t,q).rgb;vec3 b=texture2D(t,q+px*vec2(1.2,.6)).rgb+texture2D(t,q-px*vec2(1.2,.6)).rgb+texture2D(t,q+px*vec2(-.6,1.2)).rgb+texture2D(t,q-px*vec2(-.6,1.2)).rgb;
vec3 o=mix(a,b*.25,.38*amt);vec3 h=(texture2D(t,q+px*vec2(9.,5.)).rgb+texture2D(t,q-px*vec2(8.,-6.)).rgb+texture2D(t,q+px*vec2(-4.,-11.)).rgb)/3.;o+=max(h-.7,0.)*.09*amt;
float l=dot(o,vec3(.3,.59,.11));o=mix(vec3(l),o,1.-.10*amt);o=mix(o,o*vec3(1.035,1.0,.925)+vec3(.022,.012,.0),amt);o=mix(o,mix(vec3(l),o,.72)*vec3(.80,.92,1.04),wet);
float g=texture2D(n,u*vec2(3.75,2.11)+r.zw).r-.5;float g2=texture2D(n,u*vec2(1.7,.95)+r.wx).r-.5;o+=(g*.11+g2*.05)*amt*(1.15-l*.6);
float s=smoothstep(.0011,.0,abs(u.x-k.x+.0015*sin(u.y*9.)))*k.y;o+=s*.20*amt;
vec2 d=(u-k.zw)*vec2(1.78,1.);float du=smoothstep(.0055,.003,length(d+vec2(texture2D(n,u*4.).r-.5,texture2D(n,u*4.+.3).r-.5)*.012));o*=1.-du*.65*amt*step(.01,k.z);
vec2 v=abs(u-.5)*2.;float e=pow(pow(v.x,22.)+pow(v.y,14.),1./18.);o*=mix(1.,smoothstep(1.006,.978,e),amt);o*=1.-.30*amt*smoothstep(.55,1.45,length(v*vec2(.95,.9)));o*=1.+(r.x-.5)*.028*amt;
gl_FragColor=vec4(o,1.);}`;
export function makePost(out, src) {
  const gl = out.getContext('webgl', { alpha: false, antialias: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' }); if (!gl) return null;
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; }, P = gl.createProgram();
  gl.attachShader(P, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(P, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(P); gl.useProgram(P);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.bindAttribLocation(P, 0, 'p'); gl.vertexAttribPointer(gl.getAttribLocation(P, 'p'), 2, gl.FLOAT, false, 0, 0);
  const U = n => gl.getUniformLocation(P, n), u = { t: U('t'), n: U('n'), px: U('px'), r: U('r'), k: U('k'), wet: U('wet'), amt: U('amt') };
  const tex = (i, w) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, w], [gl.TEXTURE_WRAP_T, w]]) gl.texParameteri(gl.TEXTURE_2D, a, b); return t; };
  tex(1, gl.REPEAT); const N = 512, d = new Uint8Array(N * N); for (let i = 0; i < d.length; i++) d[i] = 128 + (Math.random() + Math.random() + Math.random() - 1.5) * 105; const d2 = d.slice(); for (let i = 0; i < d.length; i++) d2[i] = (d[i] * 2 + d[(i + 1) % d.length] + d[(i + N) % d.length]) / 4; gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, N, N, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, d2);
  tex(0, gl.CLAMP_TO_EDGE); gl.uniform1i(u.t, 0); gl.uniform1i(u.n, 1); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); let last = -1, r = [.5, .5, 0, 0], k = [0, 0, 0, 0], sx = .3, sl = 0;
  return (T, wet, amt) => {
    const f = Math.floor(T * 24); if (f !== last) { last = f; r = [Math.random(), Math.random(), Math.random(), Math.random()]; if (sl-- <= 0) { sx = Math.random(); sl = 20 + Math.random() * 90; } k = [sx + (Math.random() - .5) * .002, sl < 14 ? Math.random() : 0, Math.random() < .09 ? Math.random() : 0, Math.random()]; }
    gl.viewport(0, 0, out.width, out.height); gl.activeTexture(gl.TEXTURE0); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, src); gl.uniform2f(u.px, 1 / src.width, 1 / src.height); gl.uniform4fv(u.r, r); gl.uniform4fv(u.k, k); gl.uniform1f(u.wet, wet); gl.uniform1f(u.amt, amt); gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
}

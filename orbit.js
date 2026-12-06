const vertexSource = `#version 300 es
layout(location=0) in vec3 point;
layout(location=1) in vec3 normal;
uniform vec2 angles;
uniform bool faceted;
out vec3 position;
out vec3 smoothNormal;
out vec3 barycentric;
vec3 rotate(vec3 p) {
  float cy=cos(angles.x), sy=sin(angles.x);
  float cx=cos(angles.y), sx=sin(angles.y);
  vec3 yaw=vec3(cy*p.x-sy*p.z,p.y,sy*p.x+cy*p.z);
  return vec3(yaw.x,cx*yaw.y-sx*yaw.z,sx*yaw.y+cx*yaw.z);
}
void main() {
  position=rotate(point);
  smoothNormal=rotate(normal);
  int corner=gl_VertexID%3;
  barycentric=vec3(corner==0?1.0:0.0,corner==1?1.0:0.0,corner==2?1.0:0.0);
  float depth=3.3-position.z;
  gl_Position=vec4(position.xy*3.0,depth*0.3-0.8,depth);
}`;
const fragmentSource = `#version 300 es
precision highp float;
in vec3 position;
in vec3 smoothNormal;
in vec3 barycentric;
uniform bool faceted;
uniform bool edges;
out vec4 pixel;
void main() {
  vec3 n=faceted ? normalize(cross(dFdx(position),dFdy(position))) : normalize(smoothNormal);
  vec3 key=normalize(vec3(-0.55,0.8,0.85));
  float lambert=max(dot(n,key),0.0);
  float reflected=max(dot(n,normalize(vec3(0.62,-0.15,0.6))),0.0);
  float specular=pow(max(dot(n,normalize(key+vec3(0.0,0.0,1.0))),0.0),48.0);
  vec3 color=vec3(0.94,0.91,0.85)*(0.35+lambert*0.57+reflected*0.08)+specular*0.05;
  if (edges) {
    vec3 smoothed=smoothstep(vec3(0.0),fwidth(barycentric)*1.25,barycentric);
    float ink=min(min(smoothed.x,smoothed.y),smoothed.z);
    color=mix(vec3(0.21,0.23,0.23),color,ink);
  }
  pixel=vec4(color,1.0);
}`;

function shader(gl, type, source) {
  const item = gl.createShader(type);
  gl.shaderSource(item, source);
  gl.compileShader(item);
  if (!gl.getShaderParameter(item, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(item));
  return item;
}

async function loadMeshes() {
  const response = await fetch(new URL("bunny-mesh.b64", import.meta.url));
  if (!response.ok) throw Error("Could not load the Stanford Bunny meshes");
  const bytes = Uint8Array.from(atob(await response.text()), char => char.charCodeAt(0));
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  const file = await new Response(stream).arrayBuffer();
  const view = new DataView(file);
  let offset = 0;
  return [false, true].map(faceted => {
    const vertexCount = view.getUint32(offset, true);
    const indexCount = view.getUint32(offset + 4, true);
    offset += 8;
    const vertices = new Int16Array(file, offset, vertexCount * 6);
    offset += vertices.byteLength;
    const indices = new Uint16Array(file, offset, indexCount);
    offset += indices.byteLength;
    if (!faceted) return {vertices, indices, count: indexCount};
    const expanded = new Int16Array(indexCount * 6);
    indices.forEach((index, i) => expanded.set(vertices.subarray(index * 6, index * 6 + 6), i * 6));
    return {vertices: expanded, indices: null, count: indexCount};
  });
}

function upload(gl, mesh) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.STATIC_DRAW);
  for (let attribute = 0; attribute < 2; attribute++) {
    gl.enableVertexAttribArray(attribute);
    gl.vertexAttribPointer(attribute, 3, gl.SHORT, true, 12, attribute * 6);
  }
  if (mesh.indices) {
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
  }
  return vao;
}

export async function createOrbitRenderer() {
  const surface = document.createElement("canvas");
  const gl = surface.getContext("webgl2", {alpha: true, antialias: true, preserveDrawingBuffer: true});
  if (!gl) return createCanvasRenderer(await loadMeshes());
  const program = gl.createProgram();
  gl.attachShader(program, shader(gl, gl.VERTEX_SHADER, vertexSource));
  gl.attachShader(program, shader(gl, gl.FRAGMENT_SHADER, fragmentSource));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  const meshes = await loadMeshes();
  const arrays = meshes.map(mesh => upload(gl, mesh));
  const angleUniform = gl.getUniformLocation(program, "angles");
  const facetUniform = gl.getUniformLocation(program, "faceted");
  const edgeUniform = gl.getUniformLocation(program, "edges");

  return function draw(size, yaw, pitch, detailed, edges) {
    if (surface.width !== size || surface.height !== size) {
      surface.width = size;
      surface.height = size;
    }
    gl.viewport(0, 0, size, size);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.useProgram(program);
    gl.uniform2f(angleUniform, yaw, pitch);
    gl.uniform1i(facetUniform, Number(!detailed));
    gl.uniform1i(edgeUniform, Number(edges));
    const index = detailed ? 0 : 1;
    gl.bindVertexArray(arrays[index]);
    if (detailed) gl.drawElements(gl.TRIANGLES, meshes[index].count, gl.UNSIGNED_SHORT, 0);
    else gl.drawArrays(gl.TRIANGLES, 0, meshes[index].count);
    return surface;
  };
}

function createCanvasRenderer(meshes) {
  const surface = document.createElement("canvas");
  const ctx = surface.getContext("2d");
  return (size, yaw, pitch, detailed, edges) => {
    surface.width = surface.height = size;
    const mesh = meshes[detailed ? 0 : 1];
    const vertices = mesh.vertices;
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const cx = Math.cos(pitch), sx = Math.sin(pitch);
    const rotate = (x, y, z) => {
      const side = x * cy - z * sy;
      const forward = x * sy + z * cy;
      return [side, y * cx - forward * sx, y * sx + forward * cx];
    };
    const points = [];
    const light = [];
    for (let i = 0; i < vertices.length; i += 6) {
      const [x, y, z] = rotate(vertices[i] / 32767, vertices[i + 1] / 32767, vertices[i + 2] / 32767);
      const scale = 3 * size / (2 * (3.3 - z));
      points.push([size / 2 + x * scale, size / 2 - y * scale, z]);
      if (detailed) {
        const [nx, ny, nz] = rotate(vertices[i + 3] / 32767, vertices[i + 4] / 32767, vertices[i + 5] / 32767);
        light.push((-0.43 * nx + 0.62 * ny + 0.66 * nz) / 32767);
      }
    }
    const faces = [];
    for (let i = 0; i < mesh.count; i += 3) {
      const j = mesh.indices ? mesh.indices[i] : i;
      const k = mesh.indices ? mesh.indices[i + 1] : i + 1;
      const l = mesh.indices ? mesh.indices[i + 2] : i + 2;
      const a = points[j], b = points[k], c = points[l];
      const bx = b[0] - a[0], by = a[1] - b[1];
      const cx = c[0] - a[0], cy = a[1] - c[1];
      const nz = bx * cy - by * cx;
      if (nz <= 0) continue;
      const bz = (b[2] - a[2]) * size * 0.46;
      const cz = (c[2] - a[2]) * size * 0.46;
      const nx = by * cz - bz * cy, ny = bz * cx - bx * cz;
      const shade = detailed
        ? (light[j] + light[k] + light[l]) / 3
        : (-0.43 * nx + 0.62 * ny + 0.66 * nz) / Math.hypot(nx, ny, nz);
      faces.push({a,b,c,shade,depth:a[2] + b[2] + c[2]});
    }
    faces.sort((a, b) => a.depth - b.depth);
    ctx.lineWidth = 0.65;
    for (const {a,b,c,shade} of faces) {
      const value = 100 + Math.max(0, shade) * 140;
      const color = "rgb(" + Math.round(value) + "," + Math.round(value * 0.97) + "," + Math.round(value * 0.91) + ")";
      ctx.beginPath();
      ctx.moveTo(a[0],a[1]);
      ctx.lineTo(b[0],b[1]);
      ctx.lineTo(c[0],c[1]);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.strokeStyle = edges ? "rgba(47,49,49,.8)" : color;
      ctx.stroke();
      ctx.fill();
    }
    return surface;
  };
}

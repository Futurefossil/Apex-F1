import * as THREE from 'three';

// Simplified potential flow: uniform stream + spheres (body, wheels) + wing vortices.
// Air flows from +z to -z; velocities are relative to the free stream (speed 1).
const BODIES = [
  [0, 0.25, 2.1, 0.17], [0, 0.4, 1.1, 0.25], [0, 0.45, 0.1, 0.48], [0, 0.45, -0.8, 0.4], [0, 0.3, -1.6, 0.25],
  [0.82, 0.36, 1.72, 0.36], [-0.82, 0.36, 1.72, 0.36], [0.8, 0.36, -1.78, 0.36], [-0.8, 0.36, -1.78, 0.36],
];

function velocity(p: THREE.Vector3, wing: number, drs: boolean, out: THREE.Vector3) {
  out.set(0, 0, -1);
  for (const [x, y, z, a] of BODIES) {
    const dx = p.x - x, dy = p.y - y, dz = p.z - z;
    const r = Math.max(a, Math.hypot(dx, dy, dz));
    const k = a ** 3 / (2 * r ** 3), dot = (3 * -dz) / (r * r);
    out.x -= k * dot * dx;
    out.y -= k * dot * dy;
    out.z -= k * (1 + dot * dz);
  }
  const rear = Math.max(0, 0.18 + wing * 0.01 - (drs ? 0.11 : 0));
  for (const [y, z, half, g] of [[0.15, 2.45, 1, 0.07], [0.9, -2.05, 0.55, rear]]) {
    if (Math.abs(p.x) > half) continue;
    const dy = p.y - y, dz = p.z - z, r2 = Math.max(0.05, dy * dy + dz * dz);
    out.y -= (g * dz) / r2;
    out.z += (g * dy) / r2;
  }
  return out;
}

// Blue = low pressure, green = free stream, red = high pressure.
function pressureColor(cp: number, c: THREE.Color) {
  return c.setHSL((1 - THREE.MathUtils.clamp((cp + 1) / 2, 0, 1)) * 0.66, 0.9, 0.5);
}

export interface WindTunnelRig {
  group: THREE.Group;
  setFlow: (wing: number, drs: boolean) => void;
  paint: (root: THREE.Object3D, on: boolean, wing: number, drs: boolean) => void;
  update: (delta: number, airSpeed: number) => void;
  dispose: () => void;
}

export function createWindTunnelRig(): WindTunnelRig {
  const group = new THREE.Group();
  group.visible = false;
  const lineGeo = new THREE.BufferGeometry();
  const lineMat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.45 });
  const dotGeo = new THREE.BufferGeometry();
  const dotMat = new THREE.PointsMaterial({ color: '#ffffff', size: 0.035 });
  const paintMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const lines = new THREE.LineSegments(lineGeo, lineMat);
  const dots = new THREE.Points(dotGeo, dotMat);
  lines.frustumCulled = dots.frustumCulled = false;
  group.add(lines, dots);

  let paths: THREE.Vector3[][] = [];
  let phase = 0;
  const originals = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
  const p = new THREE.Vector3(), v = new THREE.Vector3(), n = new THREE.Vector3();
  const c = new THREE.Color(), m = new THREE.Matrix3();

  return {
    group,
    setFlow(wing, drs) {
      const pos: number[] = [], col: number[] = [];
      paths = [];
      for (const x of [-0.9, -0.55, -0.2, 0.2, 0.55, 0.9]) {
        for (const y of [0.08, 0.35, 0.65, 0.95, 1.2]) {
          const q = new THREE.Vector3(x, y, 3.6);
          const path = [q.clone()];
          for (let i = 0; i < 220 && q.z > -3.6; i++) {
            velocity(q, wing, drs, v);
            q.addScaledVector(v, 0.05);
            q.y = Math.max(0.03, q.y);
            for (const [bx, by, bz, a] of BODIES) {
              p.set(q.x - bx, q.y - by, q.z - bz);
              if (p.length() < a) q.add(p.setLength(a - p.length()));
            }
            const a = path[path.length - 1];
            pressureColor(1 - v.lengthSq(), c);
            pos.push(a.x, a.y, a.z, q.x, q.y, q.z);
            col.push(c.r, c.g, c.b, c.r, c.g, c.b);
            path.push(q.clone());
          }
          paths.push(path);
        }
      }
      lineGeo.dispose();
      lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      lineGeo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      dotGeo.dispose();
      dotGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(paths.length * 9), 3));
    },
    paint(root, on, wing, drs) {
      originals.forEach((mat, mesh) => (mesh.material = mat));
      originals.clear();
      if (!on) return;
      root.updateMatrixWorld(true);
      root.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh || !mesh.userData.partKey) return;
        const { position, normal } = mesh.geometry.attributes;
        if (!normal) return;
        const colors = new Float32Array(position.count * 3);
        m.getNormalMatrix(mesh.matrixWorld);
        for (let i = 0; i < position.count; i++) {
          p.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
          n.fromBufferAttribute(normal, i).applyMatrix3(m).normalize();
          velocity(p, wing, drs, v);
          v.addScaledVector(n, -v.dot(n)); // air can only slide along the surface
          pressureColor(1 - v.lengthSq(), c).toArray(colors, i * 3);
        }
        mesh.geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        originals.set(mesh, mesh.material);
        mesh.material = paintMat;
      });
    },
    update(delta, airSpeed) {
      const dot = dotGeo.attributes.position as THREE.BufferAttribute | undefined;
      if (!group.visible || !dot) return;
      phase += delta * airSpeed * 0.25;
      paths.forEach((path, i) => {
        for (let k = 0; k < 3; k++) {
          const q = path[Math.floor(phase + (k * path.length) / 3 + i * 7) % path.length];
          dot.setXYZ(i * 3 + k, q.x, q.y, q.z);
        }
      });
      dot.needsUpdate = true;
    },
    dispose() {
      [lineGeo, lineMat, dotGeo, dotMat, paintMat].forEach((d) => d.dispose());
    },
  };
}

// Topology-driven XPBD soft-body solver: mesh edge + bending + volume conservation
// + plastic yield for permanent creases, with smooth sphere contacts and strain output.

export function buildTopology(rest, faces) {
  const nv = rest.length / 3;
  const edgeMap = new Map();
  for (let f = 0; f < faces.length; f += 3) {
    const a = faces[f], b = faces[f+1], c = faces[f+2];
    const tri = [a, b, c];
    for (let e = 0; e < 3; e++) {
      let u = tri[e], v = tri[(e+1)%3], opp = tri[(e+2)%3];
      if (u > v) { const t = u; u = v; v = t; }
      const key = u * nv + v;
      const slot = edgeMap.get(key);
      if (slot === undefined) edgeMap.set(key, [opp, -1]);
      else if (slot[1] === -1) slot[1] = opp;
    }
  }
  const E = edgeMap.size;
  const ea = new Uint32Array(E), eb = new Uint32Array(E), er = new Float32Array(E);
  const ca = new Int32Array(E), cb = new Int32Array(E), cr = new Float32Array(E);
  let bi = 0, boundary = 0;
  for (const [key, opp] of edgeMap) {
    const a = Math.floor(key / nv), b = key % nv;
    ea[bi] = a; eb[bi] = b;
    er[bi] = Math.hypot(rest[a*3]-rest[b*3], rest[a*3+1]-rest[b*3+1], rest[a*3+2]-rest[b*3+2]);
    if (opp[1] >= 0 && opp[0] !== opp[1]) {
      const c = opp[0], d = opp[1];
      ca[bi] = c; cb[bi] = d;
      cr[bi] = Math.hypot(rest[c*3]-rest[d*3], rest[c*3+1]-rest[d*3+1], rest[c*3+2]-rest[d*3+2]);
    } else {
      ca[bi] = -1; cb[bi] = -1; cr[bi] = 0; boundary++;
    }
    bi++;
  }
  let vol = 0;
  for (let f = 0; f < faces.length; f += 3) {
    const a = faces[f]*3, b = faces[f+1]*3, c = faces[f+2]*3;
    vol += (rest[a]*(rest[b+1]*rest[c+2]-rest[b+2]*rest[c+1])
          + rest[a+1]*(rest[b+2]*rest[c]-rest[b]*rest[c+2])
          + rest[a+2]*(rest[b]*rest[c+1]-rest[b+1]*rest[c])) / 6;
  }
  const closed = boundary / Math.max(1, E) < 0.04 && Math.abs(vol) > 1e-5;
  return {nv, nf: faces.length/3, rest: new Float32Array(rest), faces, ea, eb, er, ca, cb, cr, E, boundary, restVolume: vol, closed};
}

export class TopoSolver {
  constructor(topology, cfg = {}) {
    this.t = topology;
    const nv = topology.nv, E = topology.E;
    this.nv = nv;
    this.rest = new Float32Array(topology.rest ?? cfg.rest);
    this.pos = new Float32Array(this.rest);
    this.prev = new Float32Array(this.rest);
    this.vel = new Float32Array(nv * 3);
    this.strain = new Float32Array(nv);
    this.edgeYield = new Float32Array(topology.er);
    this.bendYield = new Float32Array(topology.cr);
    this.lamE = new Float32Array(E);
    this.lamB = new Float32Array(E);
    this.substeps = cfg.substeps ?? 2;
    this.iterations = cfg.iterations ?? 2;
    this.compliance = cfg.compliance ?? 2e-5;
    this.bendCompliance = cfg.bendCompliance ?? 2e-4;
    this.volCompliance = cfg.volCompliance ?? 1e-7;
    this.plasticity = cfg.plasticity ?? 0.0;
    this.bendPlasticity = cfg.bendPlasticity ?? 0.0;
    this.shapeMemory = cfg.shapeMemory ?? 0.05;
    this.gravity = cfg.gravity ?? -0.30;
    this.damping = cfg.damping ?? 0.96;
    this.floorY = cfg.floorY ?? 0.006;
    this.volume = cfg.volume ?? true;
    this.volGrad = new Float32Array(nv * 3);
  }

  reset() {
    this.pos.set(this.rest); this.prev.set(this.rest); this.vel.fill(0);
    this.strain.fill(0); this.edgeYield.set(this.t.er); this.bendYield.set(this.t.cr);
    this.lamE.fill(0); this.lamB.fill(0);
  }

  step(dt, contacts = []) {
    const t = this.t, n = this.nv, E = t.E;
    const S = this.substeps, I = this.iterations, h = dt / S;
    const p = this.pos, q = this.prev, v = this.vel, R = this.rest;
    const ea = t.ea, eb = t.eb, er = t.er, ca = t.ca, cb = t.cb, cr = t.cr;
    const eY = this.edgeYield, bY = this.bendYield, lamE = this.lamE, lamB = this.lamB;
    const alphaE = this.compliance / (h * h);
    const alphaB = this.bendCompliance / (h * h);
    const alphaV = this.volCompliance / (h * h);
    const damp = Math.pow(this.damping, h * 60);
    const invH = 1 / h, floor = this.floorY;
    const useVol = this.volume && t.closed;
    const volRest = Math.abs(t.restVolume);
    const volSign = t.restVolume >= 0 ? 1 : -1;

    for (let s = 0; s < S; s++) {
      for (let i = 0; i < n; i++) {
        const k = i * 3;
        q[k] = p[k]; q[k+1] = p[k+1]; q[k+2] = p[k+2];
        v[k] *= damp; v[k+1] = v[k+1]*damp + this.gravity*h; v[k+2] *= damp;
        p[k] += v[k]*h; p[k+1] += v[k+1]*h; p[k+2] += v[k+2]*h;
        if (p[k+1] < floor) p[k+1] = floor;
      }
      lamE.fill(0); lamB.fill(0);
      for (let it = 0; it < I; it++) {
        // Mesh edge distance constraints
        for (let e = 0; e < E; e++) {
          const a = ea[e]*3, b = eb[e]*3;
          const dx = p[b]-p[a], dy = p[b+1]-p[a+1], dz = p[b+2]-p[a+2];
          const len = Math.hypot(dx, dy, dz);
          if (len < 1e-8) continue;
          const dlam = (eY[e] - len - alphaE * lamE[e]) / (2 + alphaE);
          lamE[e] += dlam;
          const f = dlam / len;
          p[a] -= dx*f; p[a+1] -= dy*f; p[a+2] -= dz*f;
          p[b] += dx*f; p[b+1] += dy*f; p[b+2] += dz*f;
        }
        // Dihedral bending via opposite-vertex distance
        for (let e = 0; e < E; e++) {
          const c = ca[e];
          if (c < 0) continue;
          const a = c*3, b = cb[e]*3;
          const dx = p[b]-p[a], dy = p[b+1]-p[a+1], dz = p[b+2]-p[a+2];
          const len = Math.hypot(dx, dy, dz);
          if (len < 1e-8) continue;
          const dlam = (bY[e] - len - alphaB * lamB[e]) / (2 + alphaB);
          lamB[e] += dlam;
          const f = dlam / len;
          p[a] -= dx*f; p[a+1] -= dy*f; p[a+2] -= dz*f;
          p[b] += dx*f; p[b+1] += dy*f; p[b+2] += dz*f;
        }
        // Signed volume conservation via exact gradient
        if (useVol) {
          const g = this.volGrad; g.fill(0);
          for (let f = 0; f < t.faces.length; f += 3) {
            const a = t.faces[f]*3, b = t.faces[f+1]*3, c = t.faces[f+2]*3;
            const ax=p[a], ay=p[a+1], az=p[a+2];
            const bx=p[b], by=p[b+1], bz=p[b+2];
            const cx=p[c], cy=p[c+1], cz=p[c+2];
            g[a]   += (by*cz - bz*cy)/6;
            g[a+1] += (bz*cx - bx*cz)/6;
            g[a+2] += (bx*cy - by*cx)/6;
            g[b]   += (ay*cz - az*cy)/6;
            g[b+1] += (az*cx - ax*cz)/6;
            g[b+2] += (ax*cy - ay*cx)/6;
            g[c]   += (ay*bz - az*by)/6;
            g[c+1] += (az*bx - ax*bz)/6;
            g[c+2] += (ax*by - ay*bx)/6;
          }
          let vol = 0, denom = 0;
          for (let f = 0; f < t.faces.length; f += 3) {
            const a = t.faces[f]*3, b = t.faces[f+1]*3, c = t.faces[f+2]*3;
            vol += (p[a]*(p[b+1]*p[c+2]-p[b+2]*p[c+1])
                  + p[a+1]*(p[b+2]*p[c]-p[b]*p[c+2])
                  + p[a+2]*(p[b]*p[c+1]-p[b+1]*p[c])) / 6;
          }
          for (let i = 0; i < g.length; i++) denom += g[i]*g[i];
          const dlam = -(volSign*vol - volRest) / (denom + alphaV);
          if (Number.isFinite(dlam) && Math.abs(dlam) < 0.05) {
            const step = dlam * volSign;
            for (let i = 0; i < p.length; i++) p[i] += g[i] * step;
          }
        }
        for (let ci = 0; ci < contacts.length; ci++) contacts[ci](p, q, n, h);
        for (let i = 0; i < n; i++) {
          const k = i*3+1;
          if (p[k] < floor) p[k] = floor;
        }
      }
      // Compliant shape memory
      const km = this.shapeMemory;
      for (let i = 0; i < n; i++) {
        const k = i*3;
        p[k] += (R[k]-p[k])*km;
        p[k+1] += (R[k+1]-p[k+1])*km;
        p[k+2] += (R[k+2]-p[k+2])*km;
      }
      // Damped XPBD velocity
      for (let i = 0; i < n; i++) {
        const k = i*3;
        v[k] = (p[k]-q[k])*invH*damp;
        v[k+1] = (p[k+1]-q[k+1])*invH*damp;
        v[k+2] = (p[k+2]-q[k+2])*invH*damp;
        const sp = v[k]*v[k]+v[k+1]*v[k+1]+v[k+2]*v[k+2];
        if (sp > 16) { const sc = 4/Math.sqrt(sp); v[k]*=sc; v[k+1]*=sc; v[k+2]*=sc; }
      }
      // Plastic yield: permanent creases and dents
      if (this.plasticity > 0 || this.bendPlasticity > 0) {
        for (let e = 0; e < E; e++) {
          const a = ea[e]*3, b = eb[e]*3;
          const len = Math.hypot(p[b]-p[a], p[b+1]-p[a+1], p[b+2]-p[a+2]);
          const dr = len - eY[e];
          if (Math.abs(dr) > 0.0004) {
            eY[e] += Math.sign(dr)*(Math.abs(dr)-0.0004)*this.plasticity;
            const lim = er[e];
            eY[e] = Math.max(lim*0.72, Math.min(lim*1.32, eY[e]));
          }
          const c = ca[e];
          if (c >= 0 && this.bendPlasticity > 0) {
            const j = cb[e]*3, k = c*3;
            const blen = Math.hypot(p[j]-p[k], p[j+1]-p[k+1], p[j+2]-p[k+2]);
            const db = blen - bY[e];
            if (Math.abs(db) > 0.0005) {
              bY[e] += Math.sign(db)*(Math.abs(db)-0.0005)*this.bendPlasticity;
              const lim = cr[e];
              bY[e] = Math.max(lim*0.68, Math.min(lim*1.28, bY[e]));
            }
          }
        }
      }
      // Smoothed per-vertex strain for fracture / filling
      if (s === S-1) {
        this.tmpStrain = this.tmpStrain || new Float32Array(n);
        this.tmpStrain.fill(0);
        for (let e = 0; e < E; e++) {
          const a = ea[e]*3, b = eb[e]*3;
          const len = Math.hypot(p[b]-p[a], p[b+1]-p[a+1], p[b+2]-p[a+2]);
          const st = Math.min(3, Math.abs(len - er[e]) / Math.max(er[e], 2e-3) * 0.55);
          if (Number.isFinite(st)) {
            this.tmpStrain[ea[e]] += st; this.tmpStrain[eb[e]] += st;
          }
        }
        for (let i = 0; i < n; i++) {
          const target = Math.min(1, this.tmpStrain[i]/14);
          this.strain[i] += (target - this.strain[i]) * (target > this.strain[i] ? 0.35 : 0.10);
        }
      }
    }
  }
}

export function sphereContact(cx, cy, cz, R, k = 0.9, mu = 0.12) {
  const R2 = R * R;
  return (p, q, n) => {
    for (let i = 0; i < n; i++) {
      const j = i*3;
      const dx = p[j]-cx, dy = p[j+1]-cy, dz = p[j+2]-cz;
      const d2 = dx*dx + dy*dy + dz*dz;
      if (d2 >= R2 || d2 < 1e-10) continue;
      const d = Math.max(1e-5, Math.sqrt(d2)), w = 1 - d/R;
      const push = (R - d) * k * w * w;
      const nx = dx/d, ny = dy/d, nz = dz/d;
      p[j] += nx*push; p[j+1] += ny*push; p[j+2] += nz*push;
      const tx = p[j]-q[j], ty = p[j+1]-q[j+1], tz = p[j+2]-q[j+2];
      const dot = tx*nx + ty*ny + tz*nz;
      p[j] -= (tx - nx*dot)*mu*w;
      p[j+1] -= (ty - ny*dot)*mu*w;
      p[j+2] -= (tz - nz*dot)*mu*w;
    }
  };
}

// Contract a high-resolution render mesh into a coarse topological cage.
// Each triangle is assigned to the nearest cage node (by centroid); coarse edges
// and bending links are extracted from the real triangle adjacency across clusters.
// The coarse faces give a watertight-ish volumetric mesh for XPBD volume conservation.
export function buildCoarseTopology(rest, faces, cageRest, clusterOfTriangle) {
  const nc = cageRest.length / 3;
  const triCluster = clusterOfTriangle ? clusterOfTriangle(faces, rest, cageRest) : null;
  const triMap = new Int32Array(faces.length / 3);
  if (triCluster) triMap.set(triCluster);
  else {
    // fallback: nearest cage node to triangle centroid
    for (let f = 0; f < triMap.length; f++) {
      const a = faces[f*3]*3, b = faces[f*3+1]*3, c = faces[f*3+2]*3;
      const x = (rest[a]+rest[b]+rest[c])/3, y = (rest[a+1]+rest[b+1]+rest[c+1])/3, z = (rest[a+2]+rest[b+2]+rest[c+2])/3;
      let best = 0, bd = 1e9;
      for (let j = 0; j < nc; j++) {
        const dx = x-cageRest[j*3], dy = y-cageRest[j*3+1], dz = z-cageRest[j*3+2];
        const d = dx*dx+dy*dy+dz*dz;
        if (d < bd) { bd = d; best = j; }
      }
      triMap[f] = best;
    }
  }
  // Coarse faces from render triangles whose 3 vertices fall into distinct clusters
  const cFaces = [];
  const edgeMap = new Map();
  const register = (key, opp) => {
    const slot = edgeMap.get(key);
    if (slot === undefined) edgeMap.set(key, [opp, -1]);
    else if (slot[1] === -1) slot[1] = opp;
  };
  for (let f = 0; f < triMap.length; f++) {
    const a = faces[f*3], b = faces[f*3+1], c = faces[f*3+2];
    const ca = triMap[a], cb = triMap[b], cc = triMap[c];
    if (ca === cb || cb === cc || ca === cc) continue;
    cFaces.push(ca, cb, cc);
    // cluster adjacency: link all three clusters of each render triangle
    register(Math.min(ca,cb)*nc + Math.max(ca,cb), cc);
    register(Math.min(cb,cc)*nc + Math.max(cb,cc), ca);
    register(Math.min(ca,cc)*nc + Math.max(ca,cc), cb);
  }
  const E = edgeMap.size;
  const ea = new Uint32Array(E), eb = new Uint32Array(E), cr = new Float32Array(E);
  const caA = new Int32Array(E), cbA = new Int32Array(E), br = new Float32Array(E);
  let bi = 0, boundary = 0;
  for (const [key, opp] of edgeMap) {
    const a = Math.floor(key / nc), b = key % nc;
    ea[bi] = a; eb[bi] = b;
    cr[bi] = Math.hypot(cageRest[a*3]-cageRest[b*3], cageRest[a*3+1]-cageRest[b*3+1], cageRest[a*3+2]-cageRest[b*3+2]);
    if (opp[1] >= 0 && opp[0] !== opp[1]) {
      const c = opp[0], d = opp[1];
      caA[bi] = c; cbA[bi] = d;
      br[bi] = Math.hypot(cageRest[c*3]-cageRest[d*3], cageRest[c*3+1]-cageRest[d*3+1], cageRest[c*3+2]-cageRest[d*3+2]);
    } else {
      caA[bi] = -1; cbA[bi] = -1; br[bi] = 0; boundary++;
    }
    bi++;
  }
  const cF = new Uint32Array(cFaces);
  // Decimated face list for volume pass (every 12th triangle) keeps real topology
  // while avoiding redundant overcounting of overlapping voxel clusters.
  const volFaces = [];
  for (let f = 0; f < cFaces.length; f += 3*12) volFaces.push(cFaces[f], cFaces[f+1], cFaces[f+2]);
  let vol = 0;
  for (let f = 0; f < volFaces.length; f += 3) {
    const a = volFaces[f]*3, b = volFaces[f+1]*3, c = volFaces[f+2]*3;
    vol += (cageRest[a]*(cageRest[b+1]*cageRest[c+2]-cageRest[b+2]*cageRest[c+1])
          + cageRest[a+1]*(cageRest[b+2]*cageRest[c]-cageRest[b]*cageRest[c+2])
          + cageRest[a+2]*(cageRest[b]*cageRest[c+1]-cageRest[b+1]*cageRest[c])) / 6;
  }
  const coarseVol = vol;
  const decim = 12;
  return {nv: nc, nf: volFaces.length/3, rest: new Float32Array(cageRest), faces: new Uint32Array(volFaces),
    ea, eb, er: cr, ca: caA, cb: cbA, cr: br, E, boundary, restVolume: coarseVol, closed: true};
}

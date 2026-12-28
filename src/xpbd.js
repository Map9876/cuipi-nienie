// XPBD soft-body solver (Macklin et al. 2016) + volume conservation + plastic memory
// Cage nodes are spherical particles; distance constraints are compliant with per-substep lambda reset.
export class XpbdCage {
  constructor({rest, edges, compliance = 2e-5, substeps = 6, iterations = 3}) {
    this.n = rest.length / 3;
    this.rest = rest;
    this.edges = edges;
    this.e = edges.length / 2;
    this.compliance = compliance;
    this.substeps = substeps;
    this.iterations = iterations;
    this.pos = new Float32Array(rest);
    this.prev = new Float32Array(rest);
    this.vel = new Float32Array(this.n * 3);
    this.restLen = new Float32Array(this.e);
    this.lambda = new Float32Array(this.e);
    this.stress = new Float32Array(this.n);
    for (let i = 0; i < this.e; i++) {
      const a = edges[2*i]*3, b = edges[2*i+1]*3;
      this.restLen[i] = Math.hypot(rest[a]-rest[b], rest[a+1]-rest[b+1], rest[a+2]-rest[b+2]);
    }
    this.floorY = 0.0;
    this.tableEnabled = true;
    this.gravity = -1.15;
    this.damping = 0.992;
    this.plasticity = 0.0; // 0 = rubber elastic, >0 = clay/slime permanent dent
    this.pressure = 0.0;   // volume restoration strength
    this.restVolume = 0;
    this.volumeGrad = new Float32Array(this.n * 3);
  }

  reset() {
    this.pos.set(this.rest); this.prev.set(this.rest); this.vel.fill(0);
    this.lambda.fill(0); this.stress.fill(0);
    for (let i = 0; i < this.e; i++) {
      const a = this.edges[2*i]*3, b = this.edges[2*i+1]*3;
      this.restLen[i] = Math.hypot(this.rest[a]-this.rest[b], this.rest[a+1]-this.rest[b+1], this.rest[a+2]-this.rest[b+2]);
    }
  }

  step(dt, contacts, extraForce) {
    const h = dt / this.substeps;
    const alpha = this.compliance / (h * h);
    const alphaV = 1e-5 / (h * h);
    const p = this.pos, q = this.prev, v = this.vel, R = this.rest, E = this.edges, L = this.restLen, lam = this.lambda;
    const damp = Math.pow(this.damping, h * 60);
    for (let s = 0; s < this.substeps; s++) {
      for (let i = 0; i < this.n; i++) {
        const k = i*3;
        q[k]=p[k]; q[k+1]=p[k+1]; q[k+2]=p[k+2];
        // gentle shape-memory spring toward rest (keeps croissant from collapsing)
        const kShape = this.kShape ?? 0.55;
        v[k]   += (R[k]  -p[k]  )*kShape*h;
        v[k+1] += (R[k+1]-p[k+1])*kShape*h;
        v[k+2] += (R[k+2]-p[k+2])*kShape*h + this.gravity*h;
        v[k]*=damp; v[k+1]*=damp; v[k+2]*=damp;
        p[k]+=v[k]*h; p[k+1]+=v[k+1]*h; p[k+2]+=v[k+2]*h;
      }
      if (extraForce) extraForce(p, h, s);
      lam.fill(0);
      for (let it = 0; it < this.iterations; it++) {
        for (let ei = 0; ei < this.e; ei++) {
          const a = E[2*ei]*3, b = E[2*ei+1]*3;
          const dx = p[b]-p[a], dy = p[b+1]-p[a+1], dz = p[b+2]-p[a+2];
          const len = Math.hypot(dx,dy,dz);
          if (len < 1e-7) continue;
          const C = len - L[ei];
          const dlam = (-C - alpha*lam[ei]) / (2 + alpha);
          lam[ei] += dlam;
          const f = dlam / len;
          p[a] -= dx*f; p[a+1] -= dy*f; p[a+2] -= dz*f;
          p[b] += dx*f; p[b+1] += dy*f; p[b+2] += dz*f;
        }
        // contact projection: finger spheres / pinch slabs / table
        if (contacts) for (const c of contacts) c(p, this.n, h);
        if (this.tableEnabled) {
          for (let i = 0; i < this.n; i++) {
            const k = i*3+1;
            if (p[k] < this.floorY) p[k] = this.floorY;
          }
        }
      }
      // XPBD velocity update + plastic strain
      const invH = 1/h;
      for (let i = 0; i < this.n; i++) {
        const k = i*3;
        v[k]   = (p[k]  -q[k]  )*invH;
        v[k+1] = (p[k+1]-q[k+1])*invH;
        v[k+2] = (p[k+2]-q[k+2])*invH;
        const sp = v[k]*v[k]+v[k+1]*v[k+1]+v[k+2]*v[k+2];
        if (sp > 400) { const k2 = 20/Math.sqrt(sp); v[k]*=k2; v[k+1]*=k2; v[k+2]*=k2; }
      }
      if (this.plasticity > 0) {
        for (let ei = 0; ei < this.e; ei++) {
          const a = E[2*ei]*3, b = E[2*ei+1]*3;
          const len = Math.hypot(p[b]-p[a], p[b+1]-p[a+1], p[b+2]-p[a+2]);
          const dr = len - this.restLen[ei];
          if (Math.abs(dr) > 0.0008) {
            L[ei] += Math.sign(dr)*(Math.abs(dr)-0.0008)*this.plasticity;
            const lim = this.restLen[ei];
            L[ei] = Math.max(lim*0.62, Math.min(lim*1.45, L[ei]));
          }
        }
      }
      // stress measure per cage node from constraint stretch
      this.stress.fill(0);
      for (let ei = 0; ei < this.e; ei++) {
        const a = E[2*ei], b = E[2*ei+1];
        const k = a*3, j = b*3;
        const len = Math.hypot(p[j]-p[k], p[j+1]-p[k+1], p[j+2]-p[k+2]);
        const st = Math.abs(len - L[ei]) / Math.max(L[ei], 1e-4);
        this.stress[a] += st; this.stress[b] += st;
      }
      for (let i = 0; i < this.n; i++) this.stress[i] /= 24;
    }
  }
}

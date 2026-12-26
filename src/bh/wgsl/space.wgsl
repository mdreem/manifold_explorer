// Kerr–Schild coordinates (M = 1): the field, lowering an index, and the general equations of motion.

fn bl_radius(x: vec3f, a: f32) -> f32 {
  let rho2 = dot(x, x);
  let b = rho2 - a * a;
  return sqrt(0.5 * (b + sqrt(b * b + 4.0 * a * a * x.z * x.z)));
}

struct Field {
  r: f32,
  f: f32,
  l: vec3f,
};

fn kerr_field(x: vec3f, a: f32) -> Field {
  if (SCHWARZSCHILD) {
    let r = length(x);
    var o: Field;
    o.r = r;
    o.f = 2.0 / r;
    o.l = x / r;
    return o;
  }
  let r = bl_radius(x, a);
  let s = r * r + a * a;
  var o: Field;
  o.r = r;
  o.f = 2.0 * r * r * r / (r * r * r * r + a * a * x.z * x.z);
  o.l = vec3f((r * x.x + a * x.y) / s, (r * x.y - a * x.x) / s, x.z / r);
  return o;
}

// p_μ = g_μν v^ν for g = η + f l l, l_μ = (1, l).
fn lower(v: vec4f, fl: Field) -> vec4f {
  let lv = v.x + dot(fl.l, v.yzw);
  return vec4f(-v.x, v.yzw) + fl.f * lv * vec4f(1.0, fl.l);
}

struct Deriv {
  dx: vec3f,  // dx^i/dλ
  dp: vec3f,  // dp_i/dλ (p_t is conserved)
  r: f32,
  gr: vec3f,  // ∇r, so that dot(gr, dx) = dr/dλ
};

// a = 0: r = |x|, f = 2/r, l = x/r, so ∂f = −2x/r³ and ∂_i(l·p) = (p_i − l_i l·p)/r.
fn deriv0(x: vec3f, p: vec4f) -> Deriv {
  let ir = inverseSqrt(dot(x, x));
  let l = x * ir;
  let f = 2.0 * ir;
  let lp = dot(l, p.yzw);
  let L = -p.x + lp;
  var o: Deriv;
  o.r = 1.0 / ir;
  o.gr = l;
  o.dx = p.yzw - f * L * l;
  o.dp = -L * L * ir * ir * l + f * L * ir * (p.yzw - l * lp);
  return o;
}

// Hamilton's equations for H = ½(η^μν p_μ p_ν − f L²), L = −p_t + l·p.
fn deriv(x: vec3f, p: vec4f, a: f32) -> Deriv {
  if (SCHWARZSCHILD) {
    return deriv0(x, p);
  }
  let fl = kerr_field(x, a);
  let r = fl.r;
  let f = fl.f;
  let a2 = a * a;
  let r2 = r * r;
  let den = r * (2.0 * r2 - dot(x, x) + a2);
  let dr = vec3f(x.x * r2, x.y * r2, x.z * r2 + a2 * x.z) / den;
  let q = r2 * r2 + a2 * x.z * x.z;
  let df = f * (3.0 * dr / r - (4.0 * r * r2 * dr + vec3f(0.0, 0.0, 2.0 * a2 * x.z)) / q);
  let s = r2 + a2;
  let nx = r * x.x + a * x.y;
  let ny = r * x.y - a * x.x;
  let ds = 2.0 * r * dr;
  // ∂l_j/∂x_i as columns per i: dlx[i] = ∂l_x/∂x_i, etc.
  let dnx = dr * x.x + vec3f(r, a, 0.0);
  let dny = dr * x.y + vec3f(-a, r, 0.0);
  let dlx = (dnx * s - nx * ds) / (s * s);
  let dly = (dny * s - ny * ds) / (s * s);
  let dlz = vec3f(0.0, 0.0, 1.0 / r) - x.z * dr / r2;
  let L = -p.x + dot(fl.l, p.yzw);
  var o: Deriv;
  o.r = r;
  o.gr = dr;
  o.dx = p.yzw - f * L * fl.l;
  let dL = p.y * dlx + p.z * dly + p.w * dlz;
  o.dp = 0.5 * L * L * df + f * L * dL;
  return o;
}

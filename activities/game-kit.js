// GamezPlug's game kit 2.1, synced from msg2ai/gamezplug framework/kit.js at bebe8dc5616281bb57def480b9818698bf182b1e (MIT). Every game gets it as ctx.kit (plug-in 0.139.0). Do not edit here: change it in GamezPlug and sync again (pnpm games:sync --kit).
// The game kit: small pure helpers every game gets as `ctx.kit`. Nothing here touches the page, a timer, the clock or
// the network, so a game that uses the kit stays a pure function the checker can replay. The runtime (runtime.js) and
// the checker (check.ts) both load this file, so a game sees the same kit in the card, in the browser and in CI.
(function (root) {
  "use strict";

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }
  function lerp(a, b, t) {
    return a + (b - a) * t;
  }
  function dist(ax, ay, bx, by) {
    var dx = ax - bx;
    var dy = ay - by;
    return Math.sqrt(dx * dx + dy * dy);
  }
  /** Whether two boxes { x, y, w, h } overlap. */
  function overlap(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }
  /** Whether a circle touches a box. */
  function circleBox(cx, cy, r, b) {
    var nx = clamp(cx, b.x, b.x + b.w);
    var ny = clamp(cy, b.y, b.y + b.h);
    return dist(cx, cy, nx, ny) <= r;
  }
  /** A grid of `w` by `h` cells, each `fill` (rows first: grid[y][x]). */
  function grid(w, h, fill) {
    var out = [];
    for (var y = 0; y < h; y++) {
      var row = [];
      for (var x = 0; x < w; x++) row.push(fill);
      out.push(row);
    }
    return out;
  }
  /** A whole number from lo to hi (both included), from the runtime's rand. */
  function int(rand, lo, hi) {
    return lo + Math.floor(rand() * (hi - lo + 1));
  }
  function pick(rand, list) {
    return list[Math.floor(rand() * list.length)];
  }
  /** A shuffled copy of the list (Fisher-Yates), from the runtime's rand. */
  function shuffle(rand, list) {
    var out = list.slice();
    for (var i = out.length - 1; i > 0; i--) {
      var j = Math.floor(rand() * (i + 1));
      var t = out[i];
      out[i] = out[j];
      out[j] = t;
    }
    return out;
  }
  /** Steps in a number of seconds: a step is 1/60 of a second. */
  function steps(seconds) {
    return Math.round(seconds * 60);
  }
  /** A countdown kept in the state: timer(s, "t", 30) starts it, tick(s, "t") counts it down and says when it ran out. */
  function timer(state, key, seconds) {
    state[key] = steps(seconds);
    return state;
  }
  function tick(state, key) {
    if (state[key] > 0) state[key]--;
    return state[key] === 0;
  }
  /** The seconds left on a countdown, for the HUD: state.time = kit.secondsLeft(state, "t"). */
  function secondsLeft(state, key) {
    return Math.ceil((state[key] || 0) / 60);
  }

  // Shapes, as draw(state) returns them. These only build the lists; the runtime paints them.
  var shape = {
    rect: function (x, y, w, h, colour, radius) {
      return radius ? ["rect", x, y, w, h, colour, radius] : ["rect", x, y, w, h, colour];
    },
    circle: function (x, y, r, colour) {
      return ["circle", x, y, r, colour];
    },
    line: function (x1, y1, x2, y2, colour, width) {
      return ["line", x1, y1, x2, y2, colour, width || 1];
    },
    poly: function (colour, points) {
      return ["poly", colour].concat(points);
    },
    text: function (x, y, text, colour, size, align) {
      return ["text", x, y, String(text), colour, size || 10, align || "center"];
    },
    /** A bar that fills from the left: a track and a fill, `t` from 0 to 1. */
    bar: function (x, y, w, h, t, colour, track) {
      return [
        ["rect", x, y, w, h, track || "line", h / 2],
        ["rect", x, y, Math.max(0, Math.min(1, t)) * w, h, colour || "a1", h / 2],
      ];
    },
    /** A panel with a line of text in the middle: a message on the board. */
    banner: function (x, y, w, h, text, fill, ink, size) {
      return [
        ["rect", x, y, w, h, fill || "card", 6],
        ["text", x + w / 2, y + h / 2, String(text), ink || "fg", size || 12],
      ];
    },
  };

  // ---- 3D: a small software renderer that turns a scene into "poly" shapes ----
  //
  // A 3D game still returns shapes from draw(state): kit.d3.render(camera, meshes) projects the meshes, drops the faces
  // that look away, clips what is behind the camera, shades each face by a light and fades it into fog, and returns
  // the faces as "poly" shapes painted from far to near. It is pure arithmetic, so it runs the same in the card, the
  // browser and the checker. Axes: x to the right, y up, z away from the camera when its yaw is 0.

  var D3_MAX_FACES = 3000;
  var LIGHT = norm([-0.45, 0.8, -0.4]);

  function norm(v) {
    var l = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  }
  function cross(a, b) {
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  }
  function rgb(c) {
    c = String(c || "");
    if (!/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(c)) return null;
    if (c.length === 4) c = "#" + c[1] + c[1] + c[2] + c[2] + c[3] + c[3];
    return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
  }
  function hex(r, g, b) {
    var p = function (v) {
      v = Math.round(clamp(v, 0, 255)).toString(16);
      return v.length < 2 ? "0" + v : v;
    };
    return "#" + p(r) + p(g) + p(b);
  }
  /** A hex colour made lighter (t > 0) or darker (t < 0), t from -1 to 1. Theme colour names come back unchanged. */
  function tint(c, t) {
    var v = rgb(c);
    if (!v) return c;
    var to = t > 0 ? 255 : 0;
    t = Math.abs(clamp(t, -1, 1));
    return hex(lerp(v[0], to, t), lerp(v[1], to, t), lerp(v[2], to, t));
  }
  /** A colour between two hex colours, t from 0 to 1. */
  function mix(a, b, t) {
    var x = rgb(a);
    var y = rgb(b);
    if (!x || !y) return t < 0.5 ? a : b;
    t = clamp(t, 0, 1);
    return hex(lerp(x[0], y[0], t), lerp(x[1], y[1], t), lerp(x[2], y[2], t));
  }

  /** Points moved by an object's options: scale, roll (about z), pitch (about x), yaw (about y), then x, y, z. */
  function place(points, o) {
    o = o || {};
    var s = o.scale === undefined ? 1 : Number(o.scale);
    var cr = Math.cos(o.roll || 0), sr = Math.sin(o.roll || 0);
    var cp = Math.cos(o.pitch || 0), sp = Math.sin(o.pitch || 0);
    var cy = Math.cos(o.yaw || 0), sy = Math.sin(o.yaw || 0);
    var out = [];
    for (var i = 0; i < points.length; i++) {
      var x = points[i][0] * s, y = points[i][1] * s, z = points[i][2] * s, t;
      t = x * cr - y * sr; y = x * sr + y * cr; x = t;
      t = y * cp - z * sp; z = y * sp + z * cp; y = t;
      t = x * cy + z * sy; z = -x * sy + z * cy; x = t;
      out.push([x + (o.x || 0), y + (o.y || 0), z + (o.z || 0)]);
    }
    return out;
  }
  /**
   * A mesh: points [[x, y, z], ...] around its own centre, faces [[i, j, k, ...], ...] (indexes into points), a colour
   * or one colour per face (o.colours). Options: x, y, z (where it is), yaw, pitch, roll, scale; twoSided: true to show
   * both sides of every face (flat things); convex: true when the mesh is a convex solid (its faces then face out on
   * their own, whatever order their points are in).
   */
  function mesh(points, faces, colour, o) {
    o = o || {};
    return { p: place(points, o), f: faces, c: colour, fc: o.colours || null, two: Boolean(o.twoSided), convex: Boolean(o.convex), at: [o.x || 0, o.y || 0, o.z || 0] };
  }
  var BOX_P = [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]];
  var BOX_F = [[0, 1, 2, 3], [5, 4, 7, 6], [4, 0, 3, 7], [1, 5, 6, 2], [3, 2, 6, 7], [4, 5, 1, 0]];
  /** A box w wide, h high and d deep, centred on x, y, z. */
  function box(x, y, z, w, h, d, colour, o) {
    var pts = BOX_P.map(function (p) {
      return [p[0] * w / 2, p[1] * h / 2, p[2] * d / 2];
    });
    return mesh(pts, BOX_F, colour, extend(o, { x: x, y: y, z: z, convex: true }));
  }
  /** A pyramid with a w by d base and its tip h above, centred on x, y, z. */
  function pyramid(x, y, z, w, h, d, colour, o) {
    var pts = [[-w / 2, -h / 2, -d / 2], [w / 2, -h / 2, -d / 2], [w / 2, -h / 2, d / 2], [-w / 2, -h / 2, d / 2], [0, h / 2, 0]];
    return mesh(pts, [[0, 1, 2, 3], [0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4]], colour, extend(o, { x: x, y: y, z: z, convex: true }));
  }
  /** An upright cylinder (or a cone, with o.top a smaller radius), radius r and height h, centred on x, y, z. */
  function cylinder(x, y, z, r, h, colour, o) {
    o = o || {};
    var n = clamp(Math.round(o.sides || 10), 3, 32);
    var rt = o.top === undefined ? r : Number(o.top);
    var pts = [];
    var faces = [];
    var low = [];
    var high = [];
    for (var i = 0; i < n; i++) {
      var a = (i / n) * Math.PI * 2;
      pts.push([Math.cos(a) * r, -h / 2, Math.sin(a) * r]);
      pts.push([Math.cos(a) * rt, h / 2, Math.sin(a) * rt]);
      low.push(2 * i);
      high.push(2 * i + 1);
      var j = (i + 1) % n;
      faces.push([2 * i, 2 * j, 2 * j + 1, 2 * i + 1]);
    }
    faces.push(low);
    if (rt > 0) faces.push(high);
    return mesh(pts, faces, colour, extend(o, { x: x, y: y, z: z, convex: true }));
  }
  /** A ball of radius r centred on x, y, z; o.detail 1 to 4 sets how round it is. */
  function sphere(x, y, z, r, colour, o) {
    o = o || {};
    var d = clamp(Math.round(o.detail || 2), 1, 4);
    var rings = 2 + 2 * d;
    var segs = 4 + 4 * d;
    var pts = [];
    var faces = [];
    for (var i = 0; i <= rings; i++) {
      var v = (i / rings) * Math.PI;
      for (var j = 0; j < segs; j++) {
        var u = (j / segs) * Math.PI * 2;
        pts.push([Math.sin(v) * Math.cos(u) * r, Math.cos(v) * r, Math.sin(v) * Math.sin(u) * r]);
      }
    }
    for (i = 0; i < rings; i++) {
      for (j = 0; j < segs; j++) {
        var a = i * segs + j;
        var b = i * segs + ((j + 1) % segs);
        if (i === 0) faces.push([a + segs, b + segs, a]);
        else if (i === rings - 1) faces.push([a, b, a + segs]);
        else faces.push([a, b, b + segs, a + segs]);
      }
    }
    return mesh(pts, faces, colour, extend(o, { x: x, y: y, z: z, convex: true }));
  }
  /** A flat w by d rectangle lying on the ground plane at height y, centred on x, z; seen from both sides. */
  function plane(x, y, z, w, d, colour, o) {
    var pts = [[-w / 2, 0, -d / 2], [w / 2, 0, -d / 2], [w / 2, 0, d / 2], [-w / 2, 0, d / 2]];
    return mesh(pts, [[0, 1, 2, 3]], colour, extend(o, { x: x, y: y, z: z, twoSided: true }));
  }
  /** A ring standing upright and facing the camera's way (a hoop to fly through): radius r, tube thickness t. */
  function ring(x, y, z, r, t, colour, o) {
    o = o || {};
    var n = clamp(Math.round(o.sides || 12), 6, 32);
    var pts = [];
    var faces = [];
    for (var i = 0; i < n; i++) {
      var a = (i / n) * Math.PI * 2;
      var c = Math.cos(a), s = Math.sin(a);
      pts.push([c * (r - t / 2), s * (r - t / 2), -t / 2], [c * (r + t / 2), s * (r + t / 2), -t / 2], [c * (r + t / 2), s * (r + t / 2), t / 2], [c * (r - t / 2), s * (r - t / 2), t / 2]);
    }
    for (i = 0; i < n; i++) {
      var p = 4 * i, q = 4 * ((i + 1) % n);
      faces.push([p, q, q + 1, p + 1], [p + 1, q + 1, q + 2, p + 2], [p + 2, q + 2, q + 3, p + 3], [p + 3, q + 3, q, p]);
    }
    return mesh(pts, faces, colour, extend(o, { x: x, y: y, z: z, twoSided: true }));
  }
  function extend(a, b) {
    var out = {};
    var k;
    for (k in a || {}) if (Object.hasOwn(a, k)) out[k] = a[k];
    for (k in b) if (out[k] === undefined) out[k] = b[k];
    return out;
  }

  /**
   * A camera at x, y, z, turned by yaw (to the right) and pitch (up), with a field of view in degrees, looking at a
   * board of width by height. near and far bound what it sees.
   */
  function camera(o) {
    o = o || {};
    return {
      x: o.x || 0, y: o.y || 0, z: o.z || 0, yaw: o.yaw || 0, pitch: o.pitch || 0,
      fov: clamp(Number(o.fov) || 70, 20, 140), near: Math.max(0.01, Number(o.near) || 0.1), far: Number(o.far) || 100,
      width: Number(o.width) || 240, height: Number(o.height) || 320,
    };
  }
  function viewOf(cam) {
    return { cy: Math.cos(cam.yaw), sy: Math.sin(cam.yaw), cp: Math.cos(cam.pitch), sp: Math.sin(cam.pitch), f: cam.height / 2 / Math.tan((cam.fov * Math.PI) / 360) };
  }
  function toView(cam, v, p) {
    var x = p[0] - cam.x, y = p[1] - cam.y, z = p[2] - cam.z;
    var x1 = x * v.cy - z * v.sy;
    var z1 = x * v.sy + z * v.cy;
    return [x1, y * v.cp - z1 * v.sp, y * v.sp + z1 * v.cp];
  }
  function rot(v, n) {
    var x1 = n[0] * v.cy - n[2] * v.sy;
    var z1 = n[0] * v.sy + n[2] * v.cy;
    return [x1, n[1] * v.cp - z1 * v.sp, n[1] * v.sp + z1 * v.cp];
  }
  /** Where a point in the world lands on the board: [x, y, depth], or null when it is behind the camera. */
  function project(cam, x, y, z) {
    var v = viewOf(cam);
    var q = toView(cam, v, [x, y, z]);
    if (q[2] < cam.near) return null;
    return [cam.width / 2 + (q[0] * v.f) / q[2], cam.height / 2 - (q[1] * v.f) / q[2], q[2]];
  }
  function r1(n) {
    return Math.round(n * 10) / 10;
  }

  /**
   * The meshes, seen by the camera, as "poly" shapes from far to near. Options: light ([x, y, z], the way light comes
   * from), ambient (0 to 1, how bright a face in shadow is), fog (a hex colour things fade into), fogStart and fogEnd
   * (distances), maxFaces. Shading and fog work on hex colours; a theme colour name is painted as it is.
   */
  function render(cam, meshes, o) {
    o = o || {};
    var v = viewOf(cam);
    var light = o.light ? norm(o.light) : LIGHT;
    var amb = o.ambient === undefined ? 0.45 : clamp(Number(o.ambient), 0, 1);
    var fogEnd = o.fogEnd === undefined ? cam.far : Number(o.fogEnd);
    var fogStart = o.fogStart === undefined ? fogEnd * 0.5 : Number(o.fogStart);
    var max = Math.min(D3_MAX_FACES, Number(o.maxFaces) || D3_MAX_FACES);
    var faces = [];
    var list = [];
    (Array.isArray(meshes) ? meshes : [meshes]).forEach(function add(m) {
      if (Array.isArray(m)) return m.forEach(add);
      if (m && m.p && m.f) list.push(m);
    });
    for (var mi = 0; mi < list.length && faces.length < max; mi++) {
      var m = list[mi];
      var vp = m.p.map(function (p) {
        return toView(cam, v, p);
      });
      for (var fi = 0; fi < m.f.length && faces.length < max; fi++) {
        var idx = m.f[fi];
        if (!idx || idx.length < 3) continue;
        var a = m.p[idx[0]], b = m.p[idx[1]], c = m.p[idx[2]];
        if (!a || !b || !c) continue;
        var n = norm(cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]));
        if (m.convex) {
          var cx = 0, cy = 0, cz = 0;
          for (var k = 0; k < idx.length; k++) {
            cx += m.p[idx[k]][0];
            cy += m.p[idx[k]][1];
            cz += m.p[idx[k]][2];
          }
          if (n[0] * (cx / idx.length - m.at[0]) + n[1] * (cy / idx.length - m.at[1]) + n[2] * (cz / idx.length - m.at[2]) < 0) n = [-n[0], -n[1], -n[2]];
        }
        var va = vp[idx[0]];
        var nv = rot(v, n);
        var facing = nv[0] * va[0] + nv[1] * va[1] + nv[2] * va[2] < 0;
        if (!facing && !m.two) continue;
        // Clip the face to what is in front of the near plane.
        var poly = [];
        for (k = 0; k < idx.length; k++) {
          var p = vp[idx[k]], q = vp[idx[(k + 1) % idx.length]];
          if (!p || !q) continue;
          if (p[2] >= cam.near) poly.push(p);
          if (p[2] >= cam.near !== q[2] >= cam.near) {
            var t = (cam.near - p[2]) / (q[2] - p[2]);
            poly.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, cam.near]);
          }
        }
        if (poly.length < 3) continue;
        var depth = 0, nearest = Infinity;
        for (k = 0; k < poly.length; k++) {
          depth += poly[k][2];
          nearest = Math.min(nearest, poly[k][2]);
        }
        depth /= poly.length;
        if (nearest > cam.far) continue;
        var lit = n[0] * light[0] + n[1] * light[1] + n[2] * light[2];
        if (m.two && !facing) lit = -lit;
        var shade = amb + (1 - amb) * Math.max(0, lit);
        var col = (m.fc && m.fc[fi]) || m.c;
        var rc = rgb(col);
        if (rc) {
          col = hex(rc[0] * shade, rc[1] * shade, rc[2] * shade);
          if (o.fog && fogEnd > fogStart) col = mix(col, o.fog, (depth - fogStart) / (fogEnd - fogStart));
        }
        var pts = ["poly", col];
        for (k = 0; k < poly.length; k++) pts.push(r1(cam.width / 2 + (poly[k][0] * v.f) / poly[k][2]), r1(cam.height / 2 - (poly[k][1] * v.f) / poly[k][2]));
        faces.push({ d: depth, s: pts });
      }
    }
    faces.sort(function (x, y) {
      return y.d - x.d;
    });
    return faces.map(function (f) {
      return f.s;
    });
  }

  var d3 = Object.freeze({
    camera: camera,
    render: render,
    project: project,
    mesh: mesh,
    box: box,
    pyramid: pyramid,
    cylinder: cylinder,
    sphere: sphere,
    plane: plane,
    ring: ring,
    tint: tint,
    mix: mix,
    maxFaces: D3_MAX_FACES,
  });

  // ---- Effects and sound: kept in the state, so a game stays pure ----
  //
  // kit.fx.pop / burst / flash / shake add an effect to state.effects; kit.fx.step(s) ages them (call it once in
  // every step); kit.fx.draw(s, shapes) adds them on top of a frame. A particle's path is worked out from where and
  // when it started, so nothing moves between steps but a counter. kit.sfx(s, "coin") asks the runtime for a sound:
  // the runtime plays each one once, made in the browser (no files), and only after the player has pressed Play.

  var FX_MAX = 48;
  var FX_BURST_MAX = 40;
  var SOUNDS = ["blip", "coin", "hit", "power", "jump", "shoot", "boom", "win", "lose", "tick"];

  function fxOf(s) {
    if (!s.effects || typeof s.effects !== "object") s.effects = { t: 0, n: 0, items: [], shake: null, flash: null, sounds: [] };
    return s.effects;
  }
  /** A number from 0 to 1 from a whole number: a particle's own randomness, the same on every replay. */
  function hash(n) {
    var f = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return f - Math.floor(f);
  }
  /** A hex colour at an opacity from 0 to 1; a theme colour stays as it is. */
  function fade(c, a) {
    c = String(c);
    var m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c);
    if (!m) return c;
    var h6 = m[1].length === 3 ? m[1].replace(/./g, "$&$&") : m[1];
    var v = Math.round(clamp(a, 0, 1) * 255);
    return "#" + h6 + (v < 16 ? "0" : "") + v.toString(16);
  }
  function seconds(v, dflt, most) {
    var n = Number(v);
    return steps(clamp(isFinite(n) && n > 0 ? n : dflt, 0.05, most));
  }
  function addFx(s, item) {
    var e = fxOf(s);
    item.at = e.t;
    item.id = ++e.n;
    e.items.push(item);
    if (e.items.length > FX_MAX) e.items.splice(0, e.items.length - FX_MAX);
    return s;
  }

  var fx = {
    /** Ages the effects by one step. Call it once at the start of step(state, input). */
    step: function (s) {
      var e = fxOf(s);
      e.t++;
      e.items = e.items.filter(function (it) {
        return e.t - it.at < it.life;
      });
      if (e.shake && e.t - e.shake.at >= e.shake.life) e.shake = null;
      if (e.flash && e.t - e.flash.at >= e.flash.life) e.flash = null;
      return s;
    },
    /** Text that rises from x, y and fades: "+100", "Perfect". Options: colour, size, seconds, rise (pixels). */
    pop: function (s, x, y, text, o) {
      o = o || {};
      return addFx(s, { k: "pop", x: Number(x) || 0, y: Number(y) || 0, text: String(text).slice(0, 24), c: o.colour || "fg", size: clamp(Number(o.size) || 12, 6, 40), rise: clamp(Number(o.rise) || 22, 0, 120), life: seconds(o.seconds, 0.8, 3) });
    },
    /**
     * Particles that fly out from x, y. Options: colour (or colours, a list), count (at most 40), speed (pixels a
     * step), size, gravity (pixels a step, per step), seconds, spread (radians; a full circle by default) and angle
     * (the middle of the spread, 0 is right, -PI/2 is up).
     */
    burst: function (s, x, y, o) {
      o = o || {};
      var cols = Array.isArray(o.colours) && o.colours.length ? o.colours.slice(0, 6) : [o.colour || "a1"];
      return addFx(s, {
        k: "burst",
        x: Number(x) || 0,
        y: Number(y) || 0,
        cols: cols,
        count: clamp(Math.round(Number(o.count) || 12), 1, FX_BURST_MAX),
        speed: clamp(Number(o.speed) || 2, 0.1, 12),
        size: clamp(Number(o.size) || 2.2, 0.5, 10),
        g: clamp(Number(o.gravity) || 0, -1, 1),
        spread: clamp(o.spread === undefined ? Math.PI * 2 : Number(o.spread) || 0, 0, Math.PI * 2),
        angle: Number(o.angle) || 0,
        life: seconds(o.seconds, 0.6, 3),
      });
    },
    /** The whole board shakes, `strength` pixels at first (at most 12), for `seconds`. Off for reduced motion. */
    shake: function (s, strength, secs) {
      var e = fxOf(s);
      e.shake = { at: e.t, life: seconds(secs, 0.3, 2), p: clamp(Number(strength) || 4, 0, 12) };
      return s;
    },
    /** A colour over the board that fades out: a hit or a power-up. Kept faint (a third at most). */
    flash: function (s, colour, secs) {
      var e = fxOf(s);
      e.flash = { at: e.t, life: seconds(secs, 0.25, 1.5), c: colour || "#ffffff" };
      return s;
    },
    /** The effects' shapes added to `shapes` (a frame from draw), on top. Returns the list. */
    draw: function (s, shapes) {
      var out = Array.isArray(shapes) ? shapes : [];
      var e = s && s.effects;
      if (!e) return out;
      e.items.forEach(function (it) {
        var age = e.t - it.at;
        var t = age / it.life;
        if (it.k === "pop") {
          var ease = 1 - (1 - t) * (1 - t);
          out.push(["text", it.x, it.y - it.rise * ease, it.text, fade(it.c, t < 0.6 ? 1 : (1 - t) / 0.4), it.size * (t < 0.12 ? 0.7 + t * 2.5 : 1)]);
        } else if (it.k === "burst") {
          for (var i = 0; i < it.count; i++) {
            var a = it.spread >= Math.PI * 2 - 0.01 ? (i / it.count) * Math.PI * 2 + hash(it.id * 97 + i) * 0.6 : it.angle - it.spread / 2 + it.spread * ((i + hash(it.id * 97 + i)) / it.count);
            var v = it.speed * (0.45 + 0.8 * hash(it.id * 131 + i));
            var px = it.x + Math.cos(a) * v * age;
            var py = it.y + Math.sin(a) * v * age + 0.5 * it.g * age * age;
            var r = it.size * (1 - t * 0.7);
            out.push(["circle", px, py, r, fade(it.cols[i % it.cols.length], 1 - t * t)]);
          }
        }
      });
      if (e.flash) {
        var ft = (e.t - e.flash.at) / e.flash.life;
        out.push(["rect", -20, -20, 1000, 1000, fade(e.flash.c, 0.33 * (1 - ft))]);
      }
      return out;
    },
    /** How far the board is shaken now, [x, y] in pixels: the runtime moves the frame by it. */
    shift: function (s) {
      var e = s && s.effects;
      if (!e || !e.shake) return [0, 0];
      var age = e.t - e.shake.at;
      var p = e.shake.p * (1 - age / e.shake.life);
      return [Math.round((hash(e.t * 3 + 1) * 2 - 1) * p * 10) / 10, Math.round((hash(e.t * 7 + 2) * 2 - 1) * p * 10) / 10];
    },
  };

  /** Asks the runtime to play a sound: one of kit.sounds. Options: pitch (0.5 to 2). At most 4 a step. */
  function sfx(s, name, o) {
    if (SOUNDS.indexOf(name) < 0) return s;
    var e = fxOf(s);
    e.sounds.push([++e.n, name, clamp(Number(o && o.pitch) || 1, 0.5, 2)]);
    if (e.sounds.length > 4) e.sounds.splice(0, e.sounds.length - 4);
    return s;
  }

  var kit = {
    version: 2.1,
    fx: fx,
    sfx: sfx,
    sounds: SOUNDS.slice(),
    d3: d3,
    clamp: clamp,
    lerp: lerp,
    dist: dist,
    overlap: overlap,
    circleBox: circleBox,
    grid: grid,
    int: int,
    pick: pick,
    shuffle: shuffle,
    steps: steps,
    timer: timer,
    tick: tick,
    secondsLeft: secondsLeft,
    shape: shape,
  };
  root.GamesKit = Object.freeze(kit);
})(typeof globalThis !== "undefined" ? globalThis : this);

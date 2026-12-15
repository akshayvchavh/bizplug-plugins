// Floor Plan: the menu drawn as the floor plan of a house. Every option is a numbered room with a piece of furniture
// drawn in plan, the first option is the largest room and has the front door, and a room's door swings open when
// people point at it (CSS only). A pure function from the card's data to HTML: see LAYOUTS.md.
function render(ctx) {
  var h = ctx.h;
  var b = ctx.business;
  var opts = ctx.options || [];
  var head =
    '<header class="lay-floor-plan-head">' +
    (b.banner ? '<img class="lay-floor-plan-banner" src="' + h(b.banner) + '" alt="">' : "") +
    '<div class="lay-floor-plan-title">' + fpMark(b, h) +
    '<div class="lay-floor-plan-id"><h1>' + h(b.name) + "</h1>" + (b.subtitle ? "<p>" + h(b.subtitle) + "</p>" : "") + "</div></div>" +
    fpActions(ctx.actions || [], h) +
    "</header>";
  if (!opts.length) return head;

  // The first option fills the top of the plan; the others share the rows under it, in a grid of six columns.
  var rest = opts.slice(1);
  var wide = fpSpans(rest.length, 3);
  var narrow = fpSpans(rest.length, 2);
  var rooms = fpRoom(opts[0], 0, "c6 m6 start", fpArt(b.engine === "stay" ? "bedroom" : "living", true), h);
  for (var i = 0; i < rest.length; i++) {
    rooms += fpRoom(rest[i], i + 1, "c" + wide[i] + " m" + narrow[i], fpArt(FP_KIND[rest[i].kind] || "shelf", false), h);
  }
  var windows = "";
  for (var w = 1; w <= 5; w++) windows += '<i class="lay-floor-plan-win lay-floor-plan-w' + w + '" aria-hidden="true"></i>';
  var plan = "lay-floor-plan-plan" + (ctx.mode === "light" ? " lay-floor-plan-light" : "");
  return head + '<nav class="' + plan + '" aria-label="Menu">' + rooms + windows + "</nav>" + fpAsk(ctx, opts[0], h);
}

// How many of the six columns each room takes. Wide card: rows of three; one left over makes the last two rows
// two and four, then four and two, so the inner walls never line up. Phone: rows of two; one left over is full width.
function fpSpans(n, perRow) {
  var out = [];
  var i;
  if (perRow === 2) {
    for (i = 0; i < n - (n % 2); i++) out.push(3);
    if (n % 2) out.push(6);
    return out;
  }
  var full = Math.floor(n / 3);
  var left = n % 3;
  if (left === 1 && full > 0) {
    full -= 1;
    left = 4;
  }
  for (i = 0; i < full * 3; i++) out.push(2);
  if (left === 1) out.push(6);
  if (left === 2) out.push(3, 3);
  if (left === 4) out.push(2, 4, 4, 2);
  return out;
}

function fpRoom(o, n, cls, art, h) {
  var classes = "lay-floor-plan-room";
  var parts = cls.split(" ");
  for (var i = 0; i < parts.length; i++) classes += " lay-floor-plan-" + parts[i];
  return (
    '<button class="' + classes + '" data-open="' + o.index + '">' +
    '<span class="lay-floor-plan-tx"><span class="lay-floor-plan-no" aria-hidden="true">' + (101 + n) + (n === 0 ? "<em>Start here</em>" : "") + "</span>" +
    "<b>" + h(o.title) + "</b>" +
    (n === 0 && o.description ? "<small>" + h(o.description) + "</small>" : "") +
    "</span>" + art + FP_DOOR + "</button>"
  );
}

function fpMark(b, h) {
  if (b.logo) return '<span class="lay-floor-plan-mark' + (b.logoWide ? " lay-floor-plan-wide" : "") + '"><img src="' + h(b.logo) + '" alt=""></span>';
  return '<span class="lay-floor-plan-mark" aria-hidden="true">' + h(b.initials) + "</span>";
}

function fpActions(list, h) {
  var out = "";
  for (var i = 0; i < list.length && i < 4; i++) {
    out += '<button class="lay-floor-plan-act" data-href="' + h(list[i].href) + '">' + h(list[i].label) + "</button>";
  }
  return out ? '<div class="lay-floor-plan-acts">' + out + "</div>" : "";
}

// The ask bar suggests the first option's example question. Pressing Ask with nothing typed opens the first
// data-lay-text element, which is a hidden button that asks that same question.
function fpAsk(ctx, first, h) {
  if (!ctx.ask) return "";
  var eg = first.example || "";
  return (
    '<div class="lay-floor-plan-ask">' +
    '<input data-lay-filter type="search" autocomplete="off" aria-label="Ask a question" placeholder="' + h(eg || "Ask a question") + '">' +
    '<button class="lay-floor-plan-go" data-lay-askbtn>Ask</button>' +
    (eg ? '<button class="lay-floor-plan-eg" data-lay-text="" data-ask="' + h(eg) + '">' + h(eg) + "</button>" : "") +
    "</div>"
  );
}

function fpArt(name, big) {
  return (
    '<svg class="lay-floor-plan-furn' + (big ? " lay-floor-plan-big" : "") + '" viewBox="0 0 ' + (big ? "220 120" : "64 44") +
    '" aria-hidden="true" focusable="false">' + FP_ART[name] + "</svg>"
  );
}

// A door in plan: the leaf, hinged at the top right, and the quarter circle it sweeps.
var FP_DOOR =
  '<span class="lay-floor-plan-door" aria-hidden="true"><svg viewBox="0 0 28 28" focusable="false">' +
  '<path class="lay-floor-plan-arc" pathLength="100" d="M0 0A28 28 0 0 0 28 28"/><path class="lay-floor-plan-leaf" d="M28 0V28"/></svg></span>';

var FP_KIND = {
  lookup: "lounge",
  request: "dining",
  question: "reading",
  status: "desk",
  forms: "shelf",
  social: "lounge",
  contact: "kitchen",
  members: "meeting",
  committees: "meeting",
};

// Furniture seen from above. The two large drawings sit in the first room; the small ones in the others.
var FP_ART = {
  living:
    '<rect x="70" y="4" width="80" height="10" rx="1"/><rect x="44" y="24" width="132" height="64" rx="2"/><rect x="50" y="30" width="120" height="52" rx="1"/>' +
    '<rect x="88" y="44" width="44" height="24" rx="3"/><rect x="56" y="92" width="108" height="24" rx="4"/><path d="M64 92v24M156 92v24M64 108h92M94.7 92v16M125.3 92v16"/>' +
    '<rect x="8" y="42" width="28" height="30" rx="4"/><path d="M36 48H14v18h22"/><rect x="184" y="42" width="28" height="30" rx="4"/><path d="M184 48h22v18h-22"/>' +
    '<circle cx="206" cy="104" r="9"/><circle cx="206" cy="104" r="3.5"/><circle cx="16" cy="102" r="6"/><circle cx="16" cy="102" r="2"/>',
  bedroom:
    '<rect x="62" y="6" width="96" height="108" rx="2"/><path d="M62 16h96M62 50h96M126 50l32 32"/><rect x="68" y="22" width="40" height="16" rx="5"/><rect x="112" y="22" width="40" height="16" rx="5"/>' +
    '<rect x="34" y="8" width="22" height="22" rx="2"/><circle cx="45" cy="19" r="6"/><rect x="164" y="8" width="22" height="22" rx="2"/><circle cx="175" cy="19" r="6"/>' +
    '<rect x="186" y="80" width="28" height="30" rx="4"/><path d="M186 86h22v18h-22"/><circle cx="18" cy="100" r="9"/><circle cx="18" cy="100" r="3.5"/>',
  lounge: '<rect x="16" y="4" width="32" height="12" rx="2"/><rect x="4" y="22" width="56" height="18" rx="3"/><path d="M10 22v18M54 22v18M10 34h44M32 22v12"/>',
  dining:
    '<rect x="14" y="12" width="36" height="20" rx="2"/><rect x="18" y="4" width="10" height="6" rx="1.5"/><rect x="36" y="4" width="10" height="6" rx="1.5"/>' +
    '<rect x="18" y="34" width="10" height="6" rx="1.5"/><rect x="36" y="34" width="10" height="6" rx="1.5"/><rect x="4" y="17" width="6" height="10" rx="1.5"/><rect x="54" y="17" width="6" height="10" rx="1.5"/>',
  reading: '<rect x="6" y="8" width="30" height="30" rx="4"/><path d="M12 38V14h18v24"/><circle cx="50" cy="15" r="8"/><circle cx="50" cy="15" r="3"/>',
  desk: '<rect x="4" y="2" width="56" height="18" rx="1"/><path d="M22 7h20M21 42q11 3 22 0"/><rect x="23" y="24" width="18" height="14" rx="4"/>',
  kitchen:
    '<rect x="2" y="2" width="60" height="14"/><rect x="8" y="4.5" width="18" height="9" rx="2"/>' +
    '<circle cx="38" cy="6.5" r="2.5"/><circle cx="47" cy="6.5" r="2.5"/><circle cx="38" cy="12" r="2.5"/><circle cx="47" cy="12" r="2.5"/><circle cx="22" cy="31" r="5"/><circle cx="40" cy="31" r="5"/>',
  meeting:
    '<circle cx="32" cy="22" r="11"/><rect x="27" y="2" width="10" height="6" rx="1.5"/><rect x="27" y="36" width="10" height="6" rx="1.5"/>' +
    '<rect x="12" y="17" width="6" height="10" rx="1.5"/><rect x="46" y="17" width="6" height="10" rx="1.5"/>',
  shelf: '<rect x="2" y="2" width="60" height="9"/><path d="M17 2v9M32 2v9M47 2v9"/><rect x="6" y="26" width="28" height="14" rx="2"/><circle cx="50" cy="31" r="9"/><circle cx="50" cy="31" r="3.5"/>',
};

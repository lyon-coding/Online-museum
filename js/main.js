import * as THREE from 'three';
import { RoomEnvironment } from '../vendor/addons/RoomEnvironment.js';
import { ARTISTS, LOBBY, INFLUENCES, CONTEMPORARIES, artistById } from './data/artists.js';
import { MOVEMENTS, movementById } from './data/movements.js';
import { loadImages, paintingKey } from './images.js';
import { LoadQueue } from './loadqueue.js';
import { buildRoom, EYE } from './museum/room.js';
import { FloorMirror } from './museum/mirror.js';
import { Controls } from './museum/controls.js';
import { setMaxAnisotropy } from './museum/textures.js';
import { Viewer } from './ui/viewer.js';
import { Timeline } from './ui/timeline.js';
import { Story } from './ui/story.js';
import { STORY } from './data/story.js';
import { esc, years } from './ui/util.js';

const params = new URLSearchParams(location.search);
const PLACEHOLDERS = params.has('placeholders'); // developer mode: draw labelled placeholders instead of images
const $ = (s) => document.querySelector(s);

// ───────────────────────────── renderer ─────────────────────────────
const canvas = $('#scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
const coarse = matchMedia('(pointer: coarse)').matches;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
// Detail level: phones and tablets get a lighter version; ?quality=high|low overrides.
const QUALITY = ['high', 'low'].includes(params.get('quality')) ? params.get('quality') : coarse ? 'low' : 'high';
renderer.setPixelRatio(Math.min(window.devicePixelRatio, coarse ? 1.5 : 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.NeutralToneMapping; // keeps the paintings' colours true
renderer.toneMappingExposure = 1.0;
renderer.outputColorSpace = THREE.SRGBColorSpace;
setMaxAnisotropy(Math.min(QUALITY === 'high' ? 16 : 8, renderer.capabilities.getMaxAnisotropy()));
if (QUALITY === 'high') {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false; // refreshed a few times per second (see the render loop)
}

const scene = new THREE.Scene();
scene.background = new THREE.Color('#1a1816');
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.42;
const mirror = QUALITY === 'high' ? new FloorMirror() : null;

const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.05, 80);
camera.rotation.order = 'YXZ';

function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h);
  if (mirror) mirror.setSize(w * 0.6, h * 0.6);
  camera.aspect = w / h;
  camera.fov = w < h ? 80 : 70; // wider view in portrait
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

// ───────────────────────────── data ─────────────────────────────
let images = {};
const works = {}; // roomId -> [{painting, info, wing?}] in hanging order
let available = new Set(['lobby']);
const wings = {}; // wingId -> pseudo-artist describing a series wing
const roomOf = (id) => wings[id] || artistById[id];
const paintingsIn = (id) => (works[id] || []).filter((w) => !w.wing);
const byYear = (x, y) => x.painting.year - y.painting.year;

function prepareWorks() {
  available = new Set(['lobby']);
  const aspects = [1.25, 0.8, 1.5, 0.75, 2.2, 1.0, 1.33, 0.7];
  let n = 0;
  const resolve = (a, p) => {
    if (PLACEHOLDERS) return { painting: p, info: { placeholder: true, w: aspects[n++ % aspects.length] * 100, h: 100 } };
    const info = images[paintingKey(a.id, p)];
    return info ? { painting: p, info } : null;
  };
  for (const a of ARTISTS) {
    const m = movementById[a.movement];
    // Series wings: the series' paintings from the main list plus the extra canvases.
    const wingLinks = {};
    for (const sr of a.series || []) {
      const members = [...a.paintings.filter((p) => p.series === sr.id), ...sr.works]
        .map((p) => resolve(a, p))
        .filter(Boolean)
        .sort(byYear);
      if (members.length < 2) continue; // not enough confirmed canvases for a wing
      const id = `${a.id}~${sr.id}`;
      wings[id] = {
        id,
        isWing: true,
        parent: a,
        series: sr,
        name: sr.title,
        short: sr.short || sr.title,
        movement: a.movement,
        room: { ...a.room, props: ['bench'] }
      };
      works[id] = members;
      wingLinks[sr.id] = {
        id,
        name: sr.title,
        years: `${sr.date} · ${members.length} paintings`,
        kind: 'Series',
        text: sr.intro,
        color: m.color,
        wall: a.room.wall,
        floor: a.room.floor,
        frame: a.room.frame,
        preview: small(members[0].info),
        count: members.length
      };
    }
    const list = [];
    const placed = new Set();
    for (const p of [...a.paintings].sort((x, y) => x.year - y.year)) {
      const link = p.series && wingLinks[p.series];
      if (link) {
        // the series takes the place of its first painting, as a doorway into the wing
        if (placed.has(p.series)) continue;
        placed.add(p.series);
        const sr = a.series.find((x) => x.id === p.series);
        list.push({ painting: { title: sr.title, date: sr.date, year: p.year }, info: link.preview, wing: link });
      } else {
        const r = resolve(a, p);
        if (r) list.push(r);
      }
    }
    works[a.id] = list;
    if (list.length) {
      available.add(a.id);
      for (const l of Object.values(wingLinks)) available.add(l.id);
    }
  }
}

const movementOf = (id) => (id === 'lobby' ? null : movementById[roomOf(id).movement]);

// A smaller version of one painting, shown at the end of the passage to that artist's room.
function glimpseOf(id) {
  const list = paintingsIn(id);
  if (!list.length) return null;
  const step = STORY.find((s) => s.room === id);
  const { info } = list.find((w) => step && w.painting.title === step.painting) || list[0];
  return small(info);
}
const small = (info) => (info.thumb && info.ow > 600 ? { ...info, glimpse: true, thumb: info.thumb.replace(/\/\d+px-/, '/500px-') } : { ...info, glimpse: true });

function linkTo(id, kind, text) {
  const a = artistById[id];
  const m = movementOf(id);
  return {
    id,
    name: a.name,
    years: id === 'lobby' ? 'Start of the visit' : `${years(a)} · ${m.short}`,
    kind,
    text,
    color: m ? m.color : '#9a7b47',
    wall: a.room.wall,
    floor: a.room.floor,
    frame: a.room.frame,
    preview: glimpseOf(id)
  };
}

function linksFor(id) {
  if (wings[id]) {
    const parent = wings[id].parent;
    const back = linkTo(parent.id, 'Main room', `Back to the ${parent.name} room, where the visit continues in chronological order.`);
    return { back: [back], front: [], left: [], right: [] };
  }
  const back = INFLUENCES.filter((e) => e.to === id && available.has(e.from)).map((e) => linkTo(e.from, 'Roots', e.text));
  const front = INFLUENCES.filter((e) => e.from === id && available.has(e.to)).map((e) => linkTo(e.to, id === 'lobby' ? 'Begin' : 'Legacy', e.text));
  const side = CONTEMPORARIES.filter((e) => (e.a === id || e.b === id) && available.has(e.a === id ? e.b : e.a)).map((e) => linkTo(e.a === id ? e.b : e.a, 'Contemporary', e.text));
  // sort by year so the order of doors follows the chronology
  const by = (l) => (l.id === 'lobby' ? 0 : artistById[l.id].born);
  back.sort((x, y) => by(x) - by(y));
  front.sort((x, y) => by(x) - by(y));
  return { back, front, left: side.filter((_, i) => i % 2 === 0).slice(0, 2), right: side.filter((_, i) => i % 2 === 1).slice(0, 2) };
}

// ───────────────────────────── textures ─────────────────────────────
const loader = new THREE.TextureLoader();
loader.setCrossOrigin('anonymous');
const pictures = new LoadQueue((url) => loader.loadAsync(url), { size: coarse ? 4 : 6 });
const texCache = new Map(); // url -> Promise<Texture|null>
function getTexture(info) {
  if (!info || info.placeholder) return Promise.resolve(null);
  const url = info.thumb;
  if (texCache.has(url)) {
    const p = texCache.get(url);
    texCache.delete(url); // refresh LRU order
    texCache.set(url, p);
    return p;
  }
  // pictures of this room first, then the glimpses through its doors
  const p = pictures.get(url, info.glimpse ? 1 : 0).then((t) => {
    if (!t) {
      if (texCache.get(url) === p) texCache.delete(url); // not loaded: ask again next time
      return null;
    }
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    t.userData.keep = true;
    return t;
  });
  texCache.set(url, p);
  // keep GPU memory bounded
  while (texCache.size > (coarse ? 28 : 48)) {
    const [oldUrl, oldP] = texCache.entries().next().value;
    texCache.delete(oldUrl);
    oldP.then((t) => {
      if (t && !inCurrentRoom(oldUrl)) t.dispose();
    });
  }
  return p;
}
const inCurrentRoom = (url) => (works[currentId] || []).some((w) => w.info && w.info.thumb === url);

// ───────────────────────────── room management ─────────────────────────────
let room = null;
let currentId = null;
let transitioning = false;
const controls = new Controls(canvas, { joystick: $('#joystick'), onTap, onHover });
controls.calm = calm;

function enterRoom(id, { from = null, via = null, at = null } = {}) {
  if (!available.has(id)) id = 'lobby';
  if (room) {
    scene.remove(room.group);
    room.dispose();
  }
  // forget cancelled requests now, so the new room can ask for the same pictures again
  for (const url of pictures.clear()) texCache.delete(url);
  const artist = roomOf(id);
  room = buildRoom({
    artist,
    works: works[id] || [],
    links: linksFor(id),
    movement: movementOf(id),
    movements: MOVEMENTS,
    getTexture,
    quality: QUALITY,
    mirror,
    placeholderLabel: PLACEHOLDERS ? 'DEVELOPER PLACEHOLDER' : ''
  });
  renderer.shadowMap.needsUpdate = true;
  scene.add(room.group);
  scene.background = new THREE.Color(artist.room.wall).multiplyScalar(0.25);
  currentId = id;
  const sp = room.spawn(from);
  controls.setPose(sp.x, sp.z, sp.yaw);
  if (at !== null && room.views[at]) setPoseTo(viewpoint(at));
  updateHud();
  if (story.isActive()) $('#roomcard').classList.remove('show');
  else showRoomCard(via);
  // the visitor left the story's path: fold the card, keep the way back
  if (story.isActive() && story.steps[story.at].room !== id) story.fold(true);
  if (id !== 'lobby') markVisited(wings[id] ? wings[id].parent.id : id);
  try {
    history.replaceState(null, '', `#${id}`);
  } catch {
    /* ignore */
  }
}

const setPoseTo = (v) => {
  controls.setPose(v.x, v.z, v.yaw);
  controls.pitch = v.pitch;
};

/** Where to stand, and how to look, to see painting `index` of this room well. */
function viewpoint(index) {
  const v = room.views[index];
  const tan = Math.tan((camera.fov * Math.PI) / 360);
  const inStory = story.isActive();
  const portrait = camera.aspect < 0.8;
  // share of the screen the painting may fill
  const fill = portrait ? 0.86 : inStory ? 0.6 : 0.68;
  const need = Math.max(v.h / 2 / (tan * (portrait ? (inStory ? 0.38 : 0.5) : fill)), v.w / 2 / (tan * camera.aspect * fill));
  const dist = Math.max(1.5, Math.min(room.W * 0.62, need));
  // in the story, stand a little to the left: the painting then sits to the right of the card
  const aside = inStory && camera.aspect > 1.2 ? dist * tan * camera.aspect * 0.32 : 0;
  const ideal = { x: v.x + v.into * dist, z: v.z + v.into * aside };
  const p = { ...ideal };
  room.collide(p); // step around benches and sculptures
  // looking straight at the wall keeps the painting's edges parallel
  let yaw = v.yaw;
  if (Math.hypot(p.x - ideal.x, p.z - ideal.z) > 0.25) yaw = Math.atan2(p.x - v.x, p.z - v.z);
  // phones in the story: painting above the card
  const pitch = Math.atan2(v.y - 1.85, dist) - (inStory && portrait ? 0.24 : 0);
  return { x: p.x, z: p.z, yaw, pitch };
}

/** Walks up to a painting. Resolves to false if the visitor walks off instead. */
function stepUpTo(index) {
  const v = viewpoint(index);
  const d = Math.hypot(v.x - controls.x, v.z - controls.z);
  return controls.glideTo(v, Math.min(1.5, 0.45 + d * 0.14));
}

// Rooms seen so far, kept on this device only.
const visited = new Set();
try {
  JSON.parse(localStorage.getItem('museum.visited') || '[]').forEach((id) => visited.add(id));
} catch {
  /* private mode or damaged entry: start afresh */
}
function markVisited(id) {
  visited.add(id);
  try {
    localStorage.setItem('museum.visited', JSON.stringify([...visited]));
  } catch {
    /* ignore */
  }
}

/** Fetches the first pictures of a room the visitor is about to enter. */
function preload(id) {
  for (const w of (works[id] || []).slice(0, 4)) getTexture(w.wing ? w.wing.preview : w.info);
}

async function go(id, opts = {}) {
  if (transitioning) return;
  transitioning = true;
  controls.enabled = false;
  const fade = $('#fade');
  fade.classList.add('on');
  await new Promise((r) => setTimeout(r, 380));
  enterRoom(id, opts);
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  fade.classList.remove('on');
  controls.enabled = !anyModalOpen();
  transitioning = false;
}

// ───────────────────────────── HUD ─────────────────────────────
function updateHud() {
  const a = roomOf(currentId);
  const m = movementOf(currentId);
  $('#hud-name').textContent = a.name;
  const chip = $('#hud-chip');
  chip.textContent = m ? m.short : 'Welcome';
  chip.style.setProperty('--c', m ? m.color : '#9a7b47');
}

let cardTimer = null;
function showRoomCard(via) {
  const card = $('#roomcard');
  const a = roomOf(currentId);
  const m = movementOf(currentId);
  const n = paintingsIn(currentId).length;
  let html;
  if (a.isWing) {
    html = `<div class="rc-kicker" style="--c:${m.color}"><span class="dot"></span>Series · ${esc(a.parent.name)}</div>
      <div class="rc-title">${esc(a.series.title)}</div>
      <p>${esc(a.series.intro)}</p>
      <div class="rc-foot">${n} paintings, ${esc(a.series.date)} · <a href="#" data-info>About this series</a></div>`;
  } else if (currentId === 'lobby') {
    html = `<div class="rc-kicker">Entrance hall</div><div class="rc-title">From Impression to Abstraction</div>
      <p>Walk through the door ahead to begin with Manet, or open the <a href="#" data-tl>timeline</a> to jump anywhere.</p>
      <div class="rc-foot"><a href="#" data-story>Follow the story</a>: ${story.steps.length} paintings that show how one movement became the next.</div>`;
  } else {
    html = `<div class="rc-kicker" style="--c:${m.color}"><span class="dot"></span>${esc(m.short)} · ${years(a)}</div>
      <div class="rc-title">${esc(a.name)}</div>
      ${via && via.text ? `<p class="rc-via"><strong>${esc({ Roots: 'Going back in time', Contemporary: 'A contemporary', Legacy: 'What came next', Begin: 'The visit begins' }[via.kind] || '')}:</strong> ${esc(via.text)}</p>` : `<p>${esc(a.roots)}</p>`}
      <div class="rc-foot">${n} painting${n === 1 ? '' : 's'}, in chronological order · <a href="#" data-info>About this room</a></div>`;
  }
  card.innerHTML = `<button class="icon-btn rc-close" aria-label="Hide">✕</button>${html}`;
  card.classList.add('show');
  card.querySelector('.rc-close').addEventListener('click', () => card.classList.remove('show'));
  card.querySelector('[data-info]')?.addEventListener('click', (e) => {
    e.preventDefault();
    openInfo();
  });
  card.querySelector('[data-tl]')?.addEventListener('click', (e) => {
    e.preventDefault();
    openTimeline();
  });
  card.querySelector('[data-story]')?.addEventListener('click', (e) => {
    e.preventDefault();
    story.start();
  });
  clearTimeout(cardTimer);
  cardTimer = setTimeout(() => card.classList.remove('show'), via ? 14000 : 9000);
}

let toastTimer = null;
function toast(text) {
  const t = $('#toast');
  t.textContent = text;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
}

// ───────────────────────────── modals ─────────────────────────────
const viewer = new Viewer($('#viewer'), {
  onClose: modalClosed,
  // stand in front of the painting being viewed, so closing the viewer leaves you there
  onShow: (index) => room && room.views[index] && setPoseTo(viewpoint(index)),
  related: sameMoment
});

/** Paintings by other artists made within a year of this one, other movements first. */
function sameMoment(work) {
  const here = roomOf(currentId);
  const me = here.isWing ? here.parent.id : here.id;
  const y = Math.floor(work.painting.year);
  const best = {}; // one per artist
  for (const [id, list] of Object.entries(works)) {
    const owner = wings[id] ? wings[id].parent : artistById[id];
    if (owner.id === me) continue;
    list.filter((w) => !w.wing).forEach((w, index) => {
      const gap = Math.abs(Math.floor(w.painting.year) - y);
      if (gap > 1) return;
      const score = gap * 2 + (owner.movement === here.movement ? 1 : 0);
      if (!best[owner.id] || score < best[owner.id].score) best[owner.id] = { score, id, index, owner, w };
    });
  }
  return Object.values(best)
    .sort((a, b) => a.score - b.score)
    .slice(0, 3)
    .map(({ id, index, owner, w }) => ({
      label: w.painting.title,
      sub: `${owner.name}, ${w.painting.date} · ${movementById[owner.movement].short}`,
      color: movementById[owner.movement].color,
      go: () => {
        viewer.close();
        go(id, { at: index });
      }
    }));
}

const story = new Story($('#story'), {
  onStep: async (step) => {
    closeAll();
    modalClosed();
    $('#roomcard').classList.remove('show');
    if (currentId === step.room) stepUpTo(step.index);
    else await go(step.room, { at: step.index });
    const next = story.steps[story.at + 1];
    if (next) getTexture(next.info);
  },
  onLook: (step) => {
    if (currentId === step.room) openPainting(step.index);
    else go(step.room, { at: step.index }).then(() => openPainting(step.index));
  },
  onEnd: () => {
    if (room) showRoomCard(null);
  }
});

const timeline = new Timeline($('#timeline'), {
  movements: MOVEMENTS,
  onEnter: (id) => {
    modalClosed();
    if (id !== currentId) go(id);
  },
  onLobby: () => {
    modalClosed();
    go('lobby');
  }
});
const timelineObserver = new MutationObserver(() => {
  if (!timeline.isOpen()) modalClosed();
});
timelineObserver.observe($('#timeline'), { attributes: true, attributeFilter: ['class'] });

function anyModalOpen() {
  return document.querySelector('.modal.open, .sheet.open, #intro.open') !== null;
}
function modalOpened() {
  controls.enabled = false;
  controls.keys.clear();
}
function modalClosed() {
  setTimeout(() => {
    if (!anyModalOpen() && !transitioning) controls.enabled = true;
  }, 0);
}

function openTimeline() {
  closeAll();
  modalOpened();
  timeline.setVisited(visited);
  timeline.open(wings[currentId] ? wings[currentId].parent.id : currentId);
}

function openPainting(index) {
  closeAll();
  modalOpened();
  const r = roomOf(currentId);
  viewer.open(paintingsIn(currentId), index, r.isWing ? r.parent : r);
}

function openDoor(link) {
  closeAll();
  modalOpened();
  const box = $('#doorcard');
  preload(link.id);
  const here = roomOf(currentId);
  const kindText = { Roots: 'Roots', Legacy: 'What came next', Contemporary: 'Contemporaries', Begin: 'Begin the visit', Series: 'A series in its own wing', 'Main room': 'Back to the main room' }[link.kind] || link.kind;
  const plain = currentId === 'lobby' || link.kind === 'Series' || link.kind === 'Main room';
  box.querySelector('.dc-body').innerHTML = `
    <div class="dc-kicker" style="--c:${link.color}">${esc(kindText)}</div>
    <h3>${plain ? '' : esc(here.short) + ' <span class="arrow">' + (link.kind === 'Roots' ? '←' : link.kind === 'Contemporary' ? '↔' : '→') + '</span> '}${esc(link.name)}</h3>
    <div class="muted">${esc(link.years)}</div>
    <p>${esc(link.text)}</p>`;
  box.classList.add('open');
  const goBtn = box.querySelector('[data-go]');
  goBtn.textContent =
    link.id === 'lobby'
      ? 'Back to the entrance hall'
      : link.kind === 'Series'
        ? 'Enter the wing →'
        : link.kind === 'Main room'
          ? `Back to ${roomOf(link.id).short}'s room`
          : `Enter ${roomOf(link.id).short}'s room →`;
  goBtn.onclick = () => {
    box.classList.remove('open');
    modalClosed();
    go(link.id, { from: currentId, via: link });
  };
}

function openInfo() {
  closeAll();
  modalOpened();
  const box = $('#info');
  const a = roomOf(currentId);
  const m = movementOf(currentId);
  const l = linksFor(currentId);
  const list = paintingsIn(currentId);
  const seriesLinks = (works[currentId] || []).filter((w) => w.wing).map((w) => w.wing);
  const workList = () =>
    `<ol class="work-list">${list
      .map((w, i) => `<li><button data-work="${i}">${w.info && w.info.thumb && !w.info.placeholder ? `<img loading="lazy" src="${esc(w.info.thumb.replace(/\/\d+px-/, '/330px-'))}" alt="" onerror="this.remove()">` : '<span class="ph"></span>'}<span><strong>${esc(w.painting.title)}</strong><small>${esc(w.painting.date)}</small></span></button></li>`)
      .join('')}</ol>`;
  const linkList = (title, arr) =>
    arr.length
      ? `<h4>${title}</h4>${arr
          .map((x) => `<button class="link-row" data-go="${x.id}" style="--c:${x.color}"><span class="lr-name">${esc(x.name)}</span><span class="lr-text">${esc(x.text)}</span></button>`)
          .join('')}`
      : '';
  let html;
  if (a.isWing) {
    html = `<span class="chip" style="--c:${m.color}">Series · ${esc(a.parent.name)}</span>
      <h2>${esc(a.series.title)}</h2>
      <div class="muted">${esc(a.series.date)} · ${list.length} paintings in this wing</div>
      <p>${esc(a.series.intro)}</p>
      <h4>How to look</h4>
      <p>${esc(a.series.look)}</p>
      <h4>Paintings in this wing (${list.length})</h4>
      ${workList()}
      <div class="connections">${linkList('Way out', l.back)}</div>`;
  } else if (currentId === 'lobby') {
    html = `<h2>From Impression to Abstraction</h2>
      <p>This museum follows modern painting from Manet in the 1860s, through the first abstract paintings of the 1910s, to Dada, the Bauhaus and Surrealism in the 1920s and 30s. Each room is dedicated to one artist, with paintings hung in chronological order.</p>
      <p>The central question: <em>how does one movement become another?</em> In every room, doors behind you lead to the artist's roots, doors ahead to the painters who followed, and side doors to contemporaries.</p>
      ${MOVEMENTS.map((mm) => `<div class="mv-row" style="--c:${mm.color}"><strong>${esc(mm.name)}</strong> <span class="muted">${mm.start}–${mm.end}</span><p>${esc(mm.roots)}</p></div>`).join('')}`;
  } else {
    const all = [...l.left, ...l.right];
    html = `<span class="chip" style="--c:${m.color}">${esc(m.short)}</span>
      <h2>${esc(a.name)}</h2>
      <div class="muted">${esc(a.nationality)}, ${years(a)}</div>
      <p>${esc(a.bio)}</p>
      <p><strong>Roots:</strong> ${esc(a.roots)}</p>
      <div class="connections">
        ${linkList('Came from', l.back.filter((x) => x.id !== 'lobby'))}
        ${linkList('Led to', l.front)}
        ${linkList('Contemporaries', all)}
      </div>
      <h4>The movement: ${esc(m.name)}</h4>
      <p><strong>Where it came from.</strong> ${esc(m.roots)}</p>
      <p><strong>What it became.</strong> ${esc(m.became)}</p>
      <h4>Paintings in this room (${list.length})</h4>
      ${workList()}
      ${linkList('Series wings', seriesLinks)}`;
  }
  box.querySelector('.info-body').innerHTML = html;
  box.querySelectorAll('[data-go]').forEach((b) =>
    b.addEventListener('click', () => {
      const id = b.dataset.go;
      const link = [...l.back, ...l.front, ...l.left, ...l.right, ...seriesLinks].find((x) => x.id === id);
      closeAll();
      modalClosed();
      go(id, { from: currentId, via: link });
    })
  );
  box.querySelectorAll('[data-work]').forEach((b) => b.addEventListener('click', () => openPainting(+b.dataset.work)));
  box.classList.add('open');
  box.querySelector('.sheet-panel').scrollTop = 0;
}

function closeAll() {
  document.querySelectorAll('.modal.open, .sheet.open').forEach((m) => m.classList.remove('open'));
  if (viewer.isOpen()) viewer.close();
  timeline.close();
}

document.querySelectorAll('[data-dismiss]').forEach((b) =>
  b.addEventListener('click', () => {
    b.closest('.modal, .sheet').classList.remove('open');
    modalClosed();
  })
);
document.querySelectorAll('.modal, .sheet').forEach((m) =>
  m.addEventListener('click', (e) => {
    if (e.target === m) {
      m.classList.remove('open');
      modalClosed();
    }
  })
);
window.addEventListener('keydown', (e) => {
  if (e.target && /input|textarea/i.test(e.target.tagName)) return;
  if (e.key === 'Escape') {
    document.querySelectorAll('.modal.open, .sheet.open').forEach((m) => m.classList.remove('open'));
    modalClosed();
  }
  if ($('#intro').classList.contains('open')) return;
  if (e.key === 't' || e.key === 'T') timeline.isOpen() ? (timeline.close(), modalClosed()) : openTimeline();
  if (e.key === 'i' || e.key === 'I') openInfo();
  if ((e.key === 'n' || e.key === 'N') && !anyModalOpen() && !transitioning) story.isActive() ? story.root.querySelector('[data-act="next"]').click() : story.start();
});
$('#timelineBtn').addEventListener('click', openTimeline);
$('#storyBtn').addEventListener('click', () => {
  closeAll();
  modalClosed();
  story.isActive() ? story.end() : story.start();
});
$('#roomBtn').addEventListener('click', openInfo);
$('#lobbyBtn').addEventListener('click', () => go('lobby'));
$('#helpBtn').addEventListener('click', () => {
  closeAll();
  modalOpened();
  $('#intro').classList.add('open', 'help');
});

// ───────────────────────────── picking ─────────────────────────────
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
function pick(x, y) {
  if (!room) return null;
  ndc.set((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  raycaster.far = 40;
  const hits = raycaster.intersectObjects(room.interactives, false);
  for (const h of hits) if (h.object.userData.action) return { action: h.object.userData.action, point: h.point, distance: h.distance };
  return null;
}

function onTap(x, y) {
  if (transitioning || anyModalOpen()) return;
  const hit = pick(x, y);
  if (!hit) return;
  const a = hit.action;
  if (a.type === 'painting') {
    const here = currentId;
    tooltip.classList.remove('show');
    stepUpTo(a.index).then((arrived) => arrived && here === currentId && !anyModalOpen() && !transitioning && openPainting(a.index));
  }
  else if (a.type === 'door') openDoor(a.link);
  else if (a.type === 'info') openInfo();
  else if (a.type === 'timeline') openTimeline();
  else if (a.type === 'floor') {
    controls.walkTo(hit.point.x, hit.point.z);
    showMarker(hit.point);
  }
}

const tooltip = $('#tooltip');
let hoverPending = null;
function onHover(x, y) {
  hoverPending = x === null ? 'none' : { x, y };
}
function processHover() {
  if (!hoverPending) return;
  const hp = hoverPending;
  hoverPending = null;
  if (hp === 'none' || anyModalOpen() || transitioning) {
    tooltip.classList.remove('show');
    canvas.style.cursor = '';
    return;
  }
  const hit = pick(hp.x, hp.y);
  let label = '';
  if (hit) {
    const a = hit.action;
    if (a.type === 'painting') {
      const w = paintingsIn(currentId)[a.index];
      label = `${w.painting.title}, ${w.painting.date}`;
    } else if (a.type === 'door') label = `${a.link.kind === 'Begin' ? 'Begin' : a.link.kind}: ${a.link.name}`;
    else if (a.type === 'info') label = 'Read more';
    else if (a.type === 'timeline') label = 'Open the timeline';
  }
  canvas.style.cursor = hit && hit.action.type !== 'floor' ? 'pointer' : '';
  if (label) {
    tooltip.textContent = label;
    tooltip.style.transform = `translate(${hp.x + 14}px, ${hp.y + 16}px)`;
    tooltip.classList.add('show');
  } else tooltip.classList.remove('show');
}

// walk-to marker on the floor
const marker = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.22, 32), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false }));
marker.rotation.x = -Math.PI / 2;
scene.add(marker);
let markerT = 0;
function showMarker(p) {
  marker.position.set(p.x, 0.02, p.z);
  markerT = 1;
}

// Focus: move into a dialog when it opens, back to where it was when it closes.
{
  let returnTo = null;
  const dialogs = document.querySelectorAll('.modal, .sheet, #intro');
  const behind = [$('#hud'), $('#roomcard'), $('#story')];
  let was = null;
  new MutationObserver(() => {
    const now = [...dialogs].find((d) => d.classList.contains('open')) || null;
    if (now === was) return;
    if (!was && now) returnTo = document.activeElement;
    behind.forEach((b) => (b.inert = !!now));
    const first = now && (now.querySelector('#enterBtn:not(:disabled)') || now.querySelector('[data-close]:not(div), [data-dismiss]'));
    if (first) first.focus({ preventScroll: true });
    else if (!now && returnTo && returnTo.isConnected) returnTo.focus({ preventScroll: true });
    was = now;
  }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class'] });
}

// ───────────────────────────── loop ─────────────────────────────
// Slower computers and phones: lower the drawing cost step by step until movement is smooth.
const speed = { last: 0, frames: 0, time: 0, step: 0, off: params.has('debug') };
const basePixelRatio = renderer.getPixelRatio();
function watchSpeed() {
  const now = performance.now();
  const dt = now - speed.last;
  speed.last = now;
  if (speed.off || transitioning || viewer.isOpen() || document.hidden || dt > 3000) {
    speed.frames = speed.time = 0;
    return;
  }
  speed.time += dt;
  // judge after 50 frames, or sooner when frames are very slow
  if (++speed.frames < 50 && (speed.time < 3000 || speed.frames < 4)) return;
  const avg = speed.time / speed.frames;
  speed.frames = speed.time = 0;
  if (avg < 37) return; // fine, including phones capped at 30 frames per second
  const steps = [
    () => renderer.setPixelRatio(Math.min(basePixelRatio, 1.25)),
    () => mirror && mirror.setEnabled(false),
    () => renderer.setPixelRatio(1),
    () => renderer.setPixelRatio(0.75)
  ];
  if (speed.step >= steps.length) speed.off = true;
  else {
    steps[speed.step++]();
    resize();
  }
}

const clock = new THREE.Clock();
let elapsed = 0;
let bob = 0;
let stuckTime = 0;
let frameCount = 0;
let introYaw = 0;
function frame() {
  const dt = Math.min(0.05, clock.getDelta());
  elapsed += dt;
  if (room) {
    if ($('#intro').classList.contains('open') && !$('#intro').classList.contains('help') && !calm) controls.yaw = introYaw + Math.sin(elapsed * 0.12) * 0.16;
    const mv = controls.update(dt);
    if (mv.moving && !transitioning) {
      const before = { x: controls.x, z: controls.z };
      const p = { x: controls.x + mv.dx, z: controls.z + mv.dz };
      const door = room.collide(p);
      controls.x = p.x;
      controls.z = p.z;
      const moved = Math.hypot(p.x - before.x, p.z - before.z);
      const wanted = Math.hypot(mv.dx, mv.dz);
      if (controls.target) {
        stuckTime = moved < wanted * 0.3 ? stuckTime + dt : 0;
        if (stuckTime > 0.35) controls.target = null;
      }
      bob += moved * 5.5;
      if (door) go(door.id, { from: currentId, via: door });
    }
    camera.position.set(controls.x, EYE + (calm ? 0 : Math.sin(bob) * 0.02), controls.z);
    camera.rotation.set(controls.pitch, controls.yaw, 0);
    for (const f of room.animate) f(dt, elapsed);
  }
  if (markerT > 0) {
    markerT = Math.max(0, markerT - dt * 0.9);
    marker.material.opacity = markerT * 0.8;
    marker.scale.setScalar(1 + (1 - markerT) * 0.6);
  }
  processHover();
  // shadows only change when props move: refresh them about 8 times per second
  if (QUALITY === 'high' && (frameCount++ % 8 === 0)) renderer.shadowMap.needsUpdate = true;
  watchSpeed();
  // the viewer covers the room: no need to redraw it at full rate
  if (viewer.isOpen() && frameCount % 12) return requestAnimationFrame(frame);
  if (mirror && room) mirror.render(renderer, scene, camera, [room.floor, marker]);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

// ───────────────────────────── start ─────────────────────────────
async function start() {
  const intro = $('#intro');
  const btn = $('#enterBtn');
  const status = $('#loadStatus');
  const bar = $('#loadBar');
  intro.classList.add('open');
  modalOpened();
  if (coarse) document.body.classList.add('touch');

  if (document.fonts && document.fonts.load) {
    await Promise.race([Promise.all([document.fonts.load('600 40px "Cormorant Garamond"'), document.fonts.load('400 16px "Inter"')]), new Promise((r) => setTimeout(r, 2500))]).catch(() => {});
  }

  const total = ARTISTS.reduce((s, a) => s + a.paintings.length, 0);
  let errors = 0;
  if (PLACEHOLDERS) {
    status.textContent = 'Developer mode: showing labelled placeholders instead of images.';
  } else {
    status.textContent = `Checking ${total} paintings on Wikimedia Commons…`;
    const res = await loadImages(ARTISTS, {
      onProgress: (n, t) => {
        bar.style.width = `${Math.round((n / t) * 100)}%`;
        status.textContent = `Checking free images on Wikimedia Commons… ${n} / ${t}`;
      }
    });
    images = res.images;
    errors = res.errors;
  }
  prepareWorks();
  const shown = Object.values(works).reduce((s, l) => s + l.filter((w) => !w.wing).length, 0);
  const rooms = ARTISTS.filter((a) => available.has(a.id)).length;
  bar.style.width = '100%';
  if (!shown) {
    status.innerHTML = `Could not reach Wikimedia Commons, so no paintings can be shown. Check your connection and <a href="#" id="retry">try again</a>.`;
    $('#retry').addEventListener('click', (e) => {
      e.preventDefault();
      location.reload();
    });
  } else {
    status.textContent = `${shown} paintings by ${rooms} artists${errors ? ' (some images could not be checked — reload later to try again)' : ''}.`;
  }

  // timeline data
  timeline.setData(
    ARTISTS.filter((a) => available.has(a.id)).map((a) => {
      const ys = works[a.id].map((w) => Math.floor(w.painting.year));
      const count = works[a.id].reduce((sum, w) => sum + (w.wing ? w.wing.count : 1), 0);
      return { id: a.id, name: a.name, short: a.short, born: a.born, died: a.died, movement: a.movement, roots: a.roots, start: Math.min(...ys), end: Math.max(...ys) + 1, count };
    }),
    INFLUENCES,
    CONTEMPORARIES
  );

  const hash = location.hash.replace('#', '');
  enterRoom(available.has(hash) ? hash : 'lobby');
  $('#roomcard').classList.remove('show');
  introYaw = controls.yaw;
  story.setSteps(
    STORY.map((s) => {
      const index = paintingsIn(s.room).findIndex((w) => w.painting.title === s.painting);
      if (index < 0) return null;
      const w = paintingsIn(s.room)[index];
      return { ...s, index, info: w.info, date: w.painting.date, artist: artistById[s.room], movement: movementOf(s.room) };
    }).filter(Boolean)
  );
  const storyStart = $('#storyStart');
  if (story.steps.length) {
    storyStart.hidden = false;
    storyStart.addEventListener('click', () => {
      intro.classList.remove('open', 'help');
      modalClosed();
      story.start();
    });
  } else $('#storyBtn').hidden = true;
  btn.disabled = false;
  btn.textContent = hash && available.has(hash) && hash !== 'lobby' ? `Enter ${roomOf(hash).short}` : 'Enter the museum';
  btn.addEventListener('click', () => {
    intro.classList.remove('open', 'help');
    controls.yaw = introYaw;
    modalClosed();
    if (!story.isActive()) showRoomCard(null);
  });
  btn.focus({ preventScroll: true });
  document.body.classList.add('ready');
  requestAnimationFrame(frame);
  if (params.has('debug')) window.__museum = { go, enterRoom, controls, camera, works, images, openPainting, openTimeline, openDoor, linksFor, story, viewer, stepUpTo, room: () => room };
}

start();

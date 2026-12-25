const canvas = document.getElementById("escena");
const ctx = canvas.getContext("2d");
const form = document.getElementById("consola");
const input = document.getElementById("texto");

const FOCO = 900;        // perspectiva
const FONDO = 320;       // profundidad de la caja
const GROSOR = 36;       // grosor 3D de cada palabra
const MAXIMO = 160;      // límite de palabras
const COLORES = ["#00ff41", "#00c433", "#008f11", "#39ff6a", "#00a82a"];

let W, H, suelo, palabras = [], gravedad = true, agarrada = null, color = 0;
const raton = { x: 0, y: 0 };

function ajustar() {
  const dpr = window.devicePixelRatio || 1;
  W = innerWidth; H = innerHeight;
  canvas.width = W * dpr; canvas.height = H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = false;
  suelo = H - form.offsetHeight - 28;
  lluvia.width = W; lluvia.height = H;
  gotas = Array.from({ length: Math.ceil(W / 16) }, () => Math.floor(Math.random() * H / 16));
}

// ---------- Lluvia Matrix ----------
const lluvia = document.createElement("canvas");
const gl = lluvia.getContext("2d");
const SIGNOS = "ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄ0123456789";
let gotas = [], tic = 0;

function llover() {
  if (tic++ % 3) return;
  gl.fillStyle = "rgba(0,0,0,.12)";
  gl.fillRect(0, 0, W, H);
  gl.font = "14px monospace";
  gotas.forEach((y, i) => {
    gl.fillStyle = Math.random() < 0.05 ? "#39ff6a" : "#00a82a";
    gl.fillText(SIGNOS[Math.floor(Math.random() * SIGNOS.length)], i * 16, y * 16);
    gotas[i] = y * 16 > H && Math.random() < 0.03 ? 0 : y + 1;
  });
}

// ---------- Sprites pixel ASCII ----------
function mapaDePixeles(texto) {
  const c = document.createElement("canvas");
  const g = c.getContext("2d", { willReadFrequently: true });
  const fuente = '8px "Press Start 2P", monospace';
  g.font = fuente;
  c.width = Math.ceil(g.measureText(texto).width) + 2;
  c.height = 12;
  g.font = fuente;
  g.fillStyle = "#fff";
  g.fillText(texto, 1, 10);
  const datos = g.getImageData(0, 0, c.width, c.height).data;
  const puntos = [];
  for (let y = 0; y < c.height; y++)
    for (let x = 0; x < c.width; x++)
      if (datos[(y * c.width + x) * 4 + 3] > 110) puntos.push([x, y]);
  return { puntos, ancho: c.width, alto: c.height };
}

function sprite(mapa, p, tono, caracter, tinta) {
  const c = document.createElement("canvas");
  c.width = mapa.ancho * p; c.height = mapa.alto * p;
  const g = c.getContext("2d");
  g.font = `bold ${p + 2}px monospace`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  for (const [x, y] of mapa.puntos) {
    g.fillStyle = tono;
    g.fillRect(x * p, y * p, p, p);
    g.fillStyle = tinta;
    g.fillText(caracter, x * p + p / 2, y * p + p / 2);
  }
  return c;
}

function crear(texto, x, y) {
  const mapa = mapaDePixeles(texto);
  const p = Math.max(2, Math.min(W < 600 ? 4 : 6, Math.floor((W - 40) / mapa.ancho)));
  const tono = COLORES[color++ % COLORES.length];
  const w = mapa.ancho * p, h = 9 * p;
  palabras.push({
    w, h, d: GROSOR,
    x: x ?? Math.random() * Math.max(0, W - w),
    y: y ?? 10,
    z: Math.random() * (FONDO - GROSOR),
    vx: (Math.random() - 0.5) * 6, vy: 0, vz: (Math.random() - 0.5) * 3,
    frente: sprite(mapa, p, tono, "#", "rgba(0,0,0,.75)"),
    lado: sprite(mapa, p, tono, ":", "rgba(0,0,0,.85)")
  });
  if (palabras.length > MAXIMO) palabras.shift();
}

// ---------- Físicas ----------
const EJES = [["x", "w", "vx"], ["y", "h", "vy"], ["z", "d", "vz"]];

function limitar(a) {
  const max = { x: W, y: suelo, z: FONDO };
  for (const [pos, tam, vel] of EJES) {
    if (a[pos] < 0) { a[pos] = 0; a[vel] = Math.abs(a[vel]) * 0.4; }
    const tope = Math.max(0, max[pos] - a[tam]);
    if (a[pos] > tope) {
      a[pos] = tope;
      a[vel] = -Math.abs(a[vel]) * 0.3;
      if (pos === "y") { a.vx *= 0.9; a.vz *= 0.9; }
    }
  }
}

function chocar(a, b) {
  let menor = Infinity, eje;
  for (const e of EJES) {
    const [pos, tam] = e;
    const solape = Math.min(a[pos] + a[tam], b[pos] + b[tam]) - Math.max(a[pos], b[pos]);
    if (solape <= 0) return;
    if (solape < menor) { menor = solape; eje = e; }
  }
  const [pos, tam, vel] = eje;
  const signo = a[pos] + a[tam] / 2 < b[pos] + b[tam] / 2 ? 1 : -1;
  // En vertical se mueve más la de arriba, para que las pilas sean estables
  let pa = 0.5;
  if (pos === "y") pa = signo === 1 ? 0.8 : 0.2;
  a[pos] -= signo * menor * pa;
  b[pos] += signo * menor * (1 - pa);
  const relativa = (b[vel] - a[vel]) * signo;
  if (relativa < 0) {
    const impulso = relativa * 0.6 * signo;
    a[vel] += impulso;
    b[vel] -= impulso;
  }
  a.vx *= 0.98; b.vx *= 0.98;
}

function actualizar() {
  for (const a of palabras) {
    if (gravedad) a.vy += 0.55;
    else { a.vx *= 0.995; a.vy *= 0.995; a.vz *= 0.995; }
    if (a === agarrada) {
      a.vx = (raton.x - a.w / 2 - a.x) * 0.3;
      a.vy = (raton.y - a.h / 2 - a.y) * 0.3;
    }
    a.x += a.vx; a.y += a.vy; a.z += a.vz;
    limitar(a);
  }
  for (let vuelta = 0; vuelta < 4; vuelta++) {
    for (let i = 0; i < palabras.length; i++)
      for (let j = i + 1; j < palabras.length; j++) chocar(palabras[i], palabras[j]);
    palabras.forEach(limitar);
  }
}

// ---------- Dibujo 3D ----------
function proyectar(x, y, z) {
  const s = FOCO / (FOCO + z);
  return [W / 2 + (x - W / 2) * s, H / 2 + (y - H / 2) * s, s];
}

function linea(a, b) {
  const [x1, y1] = proyectar(...a), [x2, y2] = proyectar(...b);
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
}

function dibujarSala() {
  ctx.strokeStyle = "#0b5c1e";
  ctx.setLineDash([2, 6]);
  for (let x = 0; x <= W; x += W / 12) {
    linea([x, suelo, 0], [x, suelo, FONDO]);
    linea([x, 0, FONDO], [x, suelo, FONDO]);
  }
  for (let z = 0; z <= FONDO; z += FONDO / 4) {
    linea([0, suelo, z], [W, suelo, z]);
    linea([0, 0, z], [0, suelo, z]);
    linea([W, 0, z], [W, suelo, z]);
  }
  ctx.setLineDash([]);
}

function dibujar() {
  ctx.clearRect(0, 0, W, H);
  llover();
  ctx.globalAlpha = 0.4;
  ctx.drawImage(lluvia, 0, 0);
  ctx.globalAlpha = 1;
  dibujarSala();
  const orden = [...palabras].sort((a, b) => b.z - a.z);
  for (const a of orden) {
    const margen = (a.frente.height - a.h) / 2;
    for (let z = a.d; z >= 0; z -= 4) {
      const [x, y, s] = proyectar(a.x, a.y - margen, a.z + z);
      ctx.drawImage(z === 0 ? a.frente : a.lado, x, y, a.frente.width * s, a.frente.height * s);
    }
  }
}

// ---------- Interacción ----------
form.addEventListener("submit", e => {
  e.preventDefault();
  input.value.trim().split(/\s+/).filter(Boolean)
    .forEach((t, i) => setTimeout(() => crear(t.slice(0, 16)), i * 150));
  input.value = "";
  input.focus();
});

canvas.addEventListener("pointerdown", e => {
  raton.x = e.clientX; raton.y = e.clientY;
  agarrada = [...palabras].sort((a, b) => a.z - b.z).find(a => {
    const [x, y, s] = proyectar(a.x, a.y, a.z);
    return e.clientX >= x && e.clientX <= x + a.w * s && e.clientY >= y && e.clientY <= y + a.h * s;
  }) || null;
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener("pointermove", e => { raton.x = e.clientX; raton.y = e.clientY; });
canvas.addEventListener("pointerup", () => agarrada = null);
canvas.addEventListener("pointercancel", () => agarrada = null);

document.getElementById("gravedad").addEventListener("click", e => {
  gravedad = !gravedad;
  e.target.textContent = "Gravedad: " + (gravedad ? "sí" : "no");
  if (!gravedad) palabras.forEach(a => { a.vy = -Math.random() * 3; a.vx += Math.random() * 4 - 2; });
});
document.getElementById("explotar").addEventListener("click", () => {
  for (const a of palabras) {
    a.vx = Math.random() * 40 - 20;
    a.vy = -Math.random() * 25;
    a.vz = Math.random() * 16 - 8;
  }
});
document.getElementById("borrar").addEventListener("click", () => palabras = []);
addEventListener("resize", ajustar);

function bucle() {
  actualizar();
  dibujar();
  requestAnimationFrame(bucle);
}

async function iniciar() {
  try { await document.fonts.load('8px "Press Start 2P"'); } catch {}
  ajustar();
  crear("WORD", W * 0.25, 20);
  crear("PIXELS", W * 0.55, 20);
  bucle();
}
iniciar();

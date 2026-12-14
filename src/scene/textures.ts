import * as THREE from 'three';

function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/** Greyscale wood grain; instance colours tint it. */
export function woodTexture(seed = 7, streaks = 90): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const g = c.getContext('2d')!;
  g.fillStyle = '#b9b9b9';
  g.fillRect(0, 0, 512, 512);
  const r = rng(seed);
  for (let i = 0; i < streaks; i++) {
    const x = r() * 512;
    const w = 1 + r() * 7;
    const v = 150 + r() * 80;
    g.fillStyle = `rgba(${v},${v},${v},${0.18 + r() * 0.3})`;
    g.fillRect(x, 0, w, 512);
  }
  for (let i = 0; i < 26; i++) {
    g.strokeStyle = `rgba(70,70,70,${0.05 + r() * 0.1})`;
    g.lineWidth = 1 + r() * 1.5;
    g.beginPath();
    const x = r() * 512;
    g.moveTo(x, 0);
    g.bezierCurveTo(x + 14, 170, x - 14, 340, x + 4, 512);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/** Content for the front display. */
export function screenTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 1024, 512);
  grad.addColorStop(0, '#2a1b0c');
  grad.addColorStop(1, '#0d0b09');
  g.fillStyle = grad;
  g.fillRect(0, 0, 1024, 512);
  // 48 dots = the seats
  for (let i = 0; i < 48; i++) {
    const row = Math.floor(i / 12);
    const col = i % 12;
    g.fillStyle = '#ffb020';
    g.beginPath();
    g.arc(250 + col * 48, 330 + row * 38, 11, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = '#f4ead9';
  g.font = '800 120px "Bricolage Grotesque", system-ui, sans-serif';
  g.textBaseline = 'alphabetic';
  g.fillText('LocalHost', 240, 190);
  g.fillStyle = '#ffb020';
  g.font = '700 30px "JetBrains Mono", monospace';
  g.fillText('48 seats · tap one', 244, 250);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Lesson diagram & UI for the Interactive Smart Board. */
export function smartBoardTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 768;
  c.height = 448;
  const g = c.getContext('2d')!;

  g.fillStyle = '#141920';
  g.fillRect(0, 0, 768, 448);

  // Subtle dot grid like an interactive whiteboard
  g.fillStyle = 'rgba(244, 234, 217, 0.1)';
  for (let x = 28; x < 750; x += 28) {
    for (let y = 28; y < 400; y += 28) {
      g.fillRect(x, y, 2, 2);
    }
  }

  // Header badge
  g.fillStyle = '#ffb020';
  g.fillRect(36, 30, 188, 34);
  g.fillStyle = '#0d0b09';
  g.font = '800 18px "JetBrains Mono", monospace';
  g.fillText('SMART BOARD', 54, 53);

  // Graph axes + curve (maths / physics / code teaching visual)
  g.strokeStyle = 'rgba(244, 234, 217, 0.45)';
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(72, 108);
  g.lineTo(72, 330);
  g.lineTo(395, 330);
  g.stroke();

  g.strokeStyle = '#7fe3d3';
  g.lineWidth = 5;
  g.beginPath();
  g.moveTo(88, 300);
  g.bezierCurveTo(165, 290, 215, 132, 375, 138);
  g.stroke();

  // Flowchart / lecture notes on right half
  g.strokeStyle = '#ffb020';
  g.lineWidth = 3;
  g.strokeRect(442, 108, 270, 62);
  g.strokeRect(442, 206, 270, 62);
  g.beginPath();
  g.moveTo(577, 170);
  g.lineTo(577, 206);
  g.stroke();

  g.fillStyle = '#f4ead9';
  g.font = '700 22px "Instrument Sans", system-ui, sans-serif';
  g.fillText('y = f(x) · live demo', 96, 132);
  g.fillText('1. Concept + code', 462, 146);
  g.fillText('2. Class practice', 462, 244);

  // Bottom toolbar
  g.fillStyle = '#0d0b09';
  g.fillRect(190, 372, 388, 46);
  const tools = ['#ffb020', '#7fe3d3', '#ff5a3c', '#f4ead9'];
  tools.forEach((clr, idx) => {
    g.fillStyle = clr;
    g.beginPath();
    g.arc(248 + idx * 90, 395, 11, 0, Math.PI * 2);
    g.fill();
  });

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Soft radial pool of warm light for under the room. */
export function glowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  grad.addColorStop(0, 'rgba(255,176,32,0.55)');
  grad.addColorStop(0.45, 'rgba(255,120,30,0.14)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

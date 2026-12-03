/**
 * Draws the end-of-workout result card (1080 x 1350, a 4:5 post) on a canvas:
 * the time, date, what the workout achieved, and either the user's photo behind it
 * or a mini graph of recent workouts.
 */
import { formatDateLabel, formatDuration } from './time';

export const CARD_W = 1080;
export const CARD_H = 1350;

export interface CardData {
  date: string;
  startTime?: string;
  exerciseTimeSec: number;
  completedSongs: number;
  partners?: string[];
  /** Highlight pill, e.g. "🏆 NEW RECORD  +0:12". */
  headline?: string;
  /** Smaller facts: streak, challenge... */
  facts: string[];
  /** Recent exercise times, oldest first, this workout last (graph without a photo). */
  history: number[];
}

const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
const MONO = 'ui-monospace, "Cascadia Mono", "Segoe UI Mono", Consolas, monospace';
const GOLD = '#fab219';
const GREEN = '#3ddc97';

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Draw `img` to fill the card, cropping the overflow (like CSS object-fit: cover). */
function drawCover(ctx: CanvasRenderingContext2D, img: CanvasImageSource & { width: number; height: number }) {
  const scale = Math.max(CARD_W / img.width, CARD_H / img.height);
  const w = img.width * scale;
  const h = img.height * scale;
  ctx.drawImage(img, (CARD_W - w) / 2, (CARD_H - h) / 2, w, h);
}

function drawGraph(ctx: CanvasRenderingContext2D, values: number[], top: number, bottom: number) {
  if (values.length < 2) return;
  const left = 90;
  const right = CARD_W - 90;
  const max = Math.max(...values);
  const min = Math.min(...values);
  const span = Math.max(1, max - min);
  const x = (i: number) => left + (i / (values.length - 1)) * (right - left);
  const y = (v: number) => bottom - ((v - min) / span) * (bottom - top);

  // Area
  const grad = ctx.createLinearGradient(0, top, 0, bottom);
  grad.addColorStop(0, 'rgba(57, 135, 229, 0.35)');
  grad.addColorStop(1, 'rgba(57, 135, 229, 0)');
  ctx.beginPath();
  ctx.moveTo(x(0), bottom);
  values.forEach((v, i) => ctx.lineTo(x(i), y(v)));
  ctx.lineTo(x(values.length - 1), bottom);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();
  // Line
  ctx.beginPath();
  values.forEach((v, i) => (i ? ctx.lineTo(x(i), y(v)) : ctx.moveTo(x(i), y(v))));
  ctx.strokeStyle = '#3987e5';
  ctx.lineWidth = 6;
  ctx.lineJoin = 'round';
  ctx.stroke();
  // This workout
  const last = values.length - 1;
  ctx.beginPath();
  ctx.arc(x(last), y(values[last]), 16, 0, Math.PI * 2);
  ctx.fillStyle = values[last] >= max ? GOLD : GREEN;
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#0f1013';
  ctx.stroke();
}

export function drawResultCard(canvas: HTMLCanvasElement, d: CardData, photo: (CanvasImageSource & { width: number; height: number }) | null): void {
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Background
  if (photo) {
    drawCover(ctx, photo);
    const shade = ctx.createLinearGradient(0, CARD_H * 0.38, 0, CARD_H);
    shade.addColorStop(0, 'rgba(10, 10, 12, 0)');
    shade.addColorStop(0.45, 'rgba(10, 10, 12, 0.75)');
    shade.addColorStop(1, 'rgba(10, 10, 12, 0.95)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, CARD_W, CARD_H);
    const top = ctx.createLinearGradient(0, 0, 0, 220);
    top.addColorStop(0, 'rgba(10, 10, 12, 0.7)');
    top.addColorStop(1, 'rgba(10, 10, 12, 0)');
    ctx.fillStyle = top;
    ctx.fillRect(0, 0, CARD_W, 220);
  } else {
    const bg = ctx.createLinearGradient(0, 0, CARD_W, CARD_H);
    bg.addColorStop(0, '#1d2230');
    bg.addColorStop(1, '#0f1013');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, CARD_W, CARD_H);
    drawGraph(ctx, d.history, 300, 640);
  }

  ctx.textBaseline = 'alphabetic';
  // Header
  ctx.fillStyle = GREEN;
  ctx.font = `800 44px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText('▲ BRING SALLY UP', 70, 110);
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = `500 36px ${FONT}`;
  ctx.fillText(`${formatDateLabel(d.date, 'long')}${d.startTime ? ` · ${d.startTime}` : ''}`, 72, 162, CARD_W - 140);

  // Bottom block, from the bottom up
  ctx.textAlign = 'left';
  let y = CARD_H - 90;
  const facts = [...d.facts];
  if (d.partners?.length) facts.push(`👥 with ${d.partners.join(', ')}`);
  ctx.font = `500 40px ${FONT}`;
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  for (const f of facts.reverse()) {
    ctx.fillText(f, 70, y, CARD_W - 140);
    y -= 60;
  }
  y -= 10;
  ctx.font = `500 42px ${FONT}`;
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.fillText(`exercise time · ${d.completedSongs} full song${d.completedSongs === 1 ? '' : 's'}`, 70, y);
  y -= 50;
  ctx.font = `800 230px ${MONO}`;
  ctx.fillStyle = d.headline?.includes('RECORD') ? GOLD : '#ffffff';
  ctx.fillText(formatDuration(d.exerciseTimeSec), 58, y, CARD_W - 120);
  y -= 230;

  if (d.headline) {
    ctx.font = `800 46px ${FONT}`;
    const w = ctx.measureText(d.headline).width + 64;
    roundRect(ctx, 70, y - 50, w, 76, 38);
    ctx.fillStyle = d.headline.includes('RECORD') ? GOLD : GREEN;
    ctx.fill();
    ctx.fillStyle = '#121212';
    ctx.fillText(d.headline, 102, y + 2);
  }
}

/** The card as a PNG file. */
export function cardFile(canvas: HTMLCanvasElement, date: string): Promise<File> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) reject(new Error('Could not create the image.'));
      else resolve(new File([blob], `sally-up-${date}.png`, { type: 'image/png' }));
    }, 'image/png');
  });
}

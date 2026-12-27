import type { Annotation } from './types';
import { textBackground, textFont } from './types';

const SCALE = 2;
const lineHeight = (fontSize: number) => fontSize * 1.35;

function wrappedLines(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const output: string[] = [];
  for (const paragraph of text.split('\n')) {
    const words = paragraph.split(/\s+/);
    let line = '';
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(candidate).width > width) { output.push(line); line = word; }
      else line = candidate;
    }
    output.push(line);
  }
  return output;
}

export function exportOverlay(annotations: Annotation[], page: number, width: number, height: number): string {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * SCALE);
  canvas.height = Math.round(height * SCALE);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is unavailable');
  ctx.scale(canvas.width, canvas.height);
  for (const annotation of annotations.filter(item => item.page === page)) {
    ctx.save();
    if (annotation.kind === 'selection') {
      ctx.fillStyle = annotation.color + '72';
      for (const rect of annotation.rects) ctx.fillRect(rect.x, rect.y, rect.width, rect.height);
    } else if (annotation.kind === 'stroke') {
      if (annotation.points.length < 2) continue;
      ctx.strokeStyle = annotation.color;
      ctx.globalAlpha = annotation.tool === 'highlighter' ? 0.42 : 0.95;
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.lineWidth = annotation.thickness / width;
      ctx.beginPath();
      ctx.moveTo(annotation.points[0].x, annotation.points[0].y);
      for (const point of annotation.points.slice(1)) ctx.lineTo(point.x, point.y);
      ctx.stroke();
    } else {
      // Text is drawn in PDF-point sized coordinates for the flattened image.
      ctx.restore(); ctx.save(); ctx.scale(1 / width, 1 / height);
      const x = annotation.x * width; const y = annotation.y * height;
      const boxWidth = annotation.width * width;
      if (annotation.kind === 'card') {
        const boxHeight = annotation.collapsed ? 38 : 132;
        ctx.fillStyle = '#fffaf0'; ctx.strokeStyle = annotation.color; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.roundRect(x, y, boxWidth, boxHeight, 9); ctx.fill(); ctx.stroke();
        ctx.fillStyle = annotation.color; ctx.fillRect(x, y, 5, boxHeight);
        ctx.fillStyle = '#292a35'; ctx.font = '600 13px "Noto Sans Arabic", Arial, sans-serif';
        ctx.direction = annotation.direction; ctx.textAlign = annotation.direction === 'rtl' ? 'right' : 'left';
        const textX = annotation.direction === 'rtl' ? x + boxWidth - 14 : x + 14;
        ctx.fillText(annotation.title || 'Note', textX, y + 24, boxWidth - 28);
        if (!annotation.collapsed) {
          ctx.font = '12px "Noto Sans Arabic", Arial, sans-serif';
          wrappedLines(ctx, annotation.body, boxWidth - 28).slice(0, 5).forEach((line, index) => ctx.fillText(line, textX, y + 50 + index * 18, boxWidth - 28));
        }
      } else {
        const background = textBackground(annotation.background);
        const padding = 9;
        if (background.value !== 'transparent') { ctx.fillStyle = background.value; ctx.fillRect(x, y, boxWidth, annotation.height * height); }
        ctx.fillStyle = background.foreground;
        ctx.direction = annotation.direction;
        ctx.textAlign = annotation.align === 'justify' ? (annotation.direction === 'rtl' ? 'right' : 'left') : annotation.align;
        ctx.font = `${annotation.fontSize}px ${textFont(annotation.fontFamily).css}`;
        const textX = annotation.align === 'center' ? x + boxWidth / 2 : annotation.align === 'right' || (annotation.align === 'justify' && annotation.direction === 'rtl') ? x + boxWidth - padding : x + padding;
        wrappedLines(ctx, annotation.text, boxWidth - padding * 2).slice(0, Math.max(1, Math.floor((annotation.height * height - padding * 2) / lineHeight(annotation.fontSize)))).forEach((line, index) => {
          ctx.fillText(line, textX, y + padding + annotation.fontSize + index * lineHeight(annotation.fontSize), boxWidth - padding * 2);
        });
      }
    }
    ctx.restore();
  }
  return canvas.toDataURL('image/png').split(',')[1];
}

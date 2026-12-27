import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import QRCode from 'qrcode';
import { UPLOADS_DIR } from './uploads.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, '..', 'public');

const MM_TO_PT = 72 / 25.4;

function hexToRgb(hex, fallback = [0.106, 0.212, 0.365]) {
  if (!hex || typeof hex !== 'string') return rgb(...fallback);
  const clean = hex.replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return rgb(...fallback);
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return rgb(r, g, b);
}

// Convert non-WinAnsi Unicode characters (like smart quotes/em dashes) safely for StandardFonts
function sanitizePdfText(text) {
  return String(text ?? '')
    .replace(/\u2013|\u2014/g, '-')
    .replace(/\u2018|\u2019/g, "'")
    .replace(/\u201C|\u201D/g, '"')
    .replace(/\u2022/g, '|')
    .replace(/\u2026/g, '...')
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/g, '');
}

export function sanitizeFilenamePart(str) {
  return String(str || 'Unknown')
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 50) || 'Item';
}

export function buildCertificateFilename(studentName, eventName, usedNames = new Set()) {
  const base = `${sanitizeFilenamePart(studentName)}_${sanitizeFilenamePart(eventName)}_Certificate`;
  let name = `${base}.pdf`;
  let counter = 2;
  while (usedNames.has(name.toLowerCase())) {
    name = `${base}_${counter}.pdf`;
    counter++;
  }
  usedNames.add(name.toLowerCase());
  return name;
}

export function replacePlaceholders(templateText, dataMap) {
  let out = String(templateText ?? '');
  for (const [key, value] of Object.entries(dataMap)) {
    out = out.replaceAll(`{{${key}}}`, String(value ?? ''));
  }
  return out;
}

function resolveLocalImagePath(src) {
  if (!src || typeof src !== 'string') return null;
  if (src.startsWith('/branding/')) {
    const p = path.resolve(PUBLIC_DIR, src.slice(1));
    return p.startsWith(PUBLIC_DIR) && fs.existsSync(p) ? p : null;
  }
  const match = src.match(/^\/api\/files\/([a-z_]+)\/([a-zA-Z0-9._-]+)$/);
  if (match) {
    const p = path.resolve(UPLOADS_DIR, match[1], match[2]);
    return p.startsWith(UPLOADS_DIR) && fs.existsSync(p) ? p : null;
  }
  return null;
}

async function embedImageFromSrc(pdfDoc, src) {
  const filePath = resolveLocalImagePath(src);
  if (!filePath) return null;
  try {
    const bytes = fs.readFileSync(filePath);
    const ext = path.extname(filePath).toLowerCase();
    if (ext === '.png') return await pdfDoc.embedPng(bytes);
    if (ext === '.jpg' || ext === '.jpeg') return await pdfDoc.embedJpg(bytes);
    // For webp or unsupported format inside pdf-lib, return null cleanly
    return null;
  } catch {
    return null;
  }
}

function wrapText(text, font, fontSize, maxWidth) {
  const paragraphs = sanitizePdfText(text).split(/\r?\n/);
  const lines = [];
  for (const para of paragraphs) {
    if (!para.trim()) {
      lines.push('');
      continue;
    }
    const words = para.split(/\s+/);
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth || !current) {
        current = candidate;
      } else {
        lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

function drawBorders(page, pageW, pageH, template) {
  const borderColor = hexToRgb(template.border_color || '#1B365D');
  const accentColor = hexToRgb(template.accent_color || '#D97706');
  const style = template.border_style || 'double-navy';

  if (style === 'none') return;

  if (style === 'double-navy') {
    page.drawRectangle({ x: 18, y: 18, width: pageW - 36, height: pageH - 36, borderColor, borderWidth: 3 });
    page.drawRectangle({ x: 25, y: 25, width: pageW - 50, height: pageH - 50, borderColor: accentColor, borderWidth: 1 });
  } else if (style === 'solid-navy') {
    page.drawRectangle({ x: 20, y: 20, width: pageW - 40, height: pageH - 40, borderColor, borderWidth: 4 });
  } else if (style === 'corner-gold') {
    page.drawRectangle({ x: 18, y: 18, width: pageW - 36, height: pageH - 36, borderColor, borderWidth: 2 });
    const bar = 90;
    const thick = 6;
    page.drawRectangle({ x: 18, y: pageH - 18 - thick, width: bar, height: thick, color: accentColor });
    page.drawRectangle({ x: 18, y: pageH - 18 - bar, width: thick, height: bar, color: accentColor });
    page.drawRectangle({ x: pageW - 18 - bar, y: 18, width: bar, height: thick, color: accentColor });
    page.drawRectangle({ x: pageW - 18 - thick, y: 18, width: thick, height: bar, color: accentColor });
  } else if (style === 'modern-accent') {
    page.drawRectangle({ x: 0, y: pageH - 10, width: pageW * 0.65, height: 10, color: borderColor });
    page.drawRectangle({ x: pageW * 0.65, y: pageH - 10, width: pageW * 0.35, height: 10, color: accentColor });
    page.drawRectangle({ x: 0, y: 0, width: pageW * 0.35, height: 10, color: accentColor });
    page.drawRectangle({ x: pageW * 0.35, y: 0, width: pageW * 0.65, height: 10, color: borderColor });
    page.drawRectangle({ x: 16, y: 16, width: pageW - 32, height: pageH - 32, borderColor, borderWidth: 1, borderOpacity: 0.35 });
  }
}

export async function generateCertificatePdfBytes({ template, dataMap, verifyUrl }) {
  const pdfDoc = await PDFDocument.create();
  const isPortrait = template.orientation === 'portrait';
  const rawW = Number(template.width_mm) || (isPortrait ? 210 : 297);
  const rawH = Number(template.height_mm) || (isPortrait ? 297 : 210);
  const pageW = Math.max(200, rawW * MM_TO_PT);
  const pageH = Math.max(200, rawH * MM_TO_PT);

  const page = pdfDoc.addPage([pageW, pageH]);

  // Background solid color
  page.drawRectangle({
    x: 0,
    y: 0,
    width: pageW,
    height: pageH,
    color: hexToRgb(template.background_color || '#FFFFFF', [1, 1, 1]),
  });

  // Uploaded background (PNG/JPG or first page of PDF template)
  if (template.background_url) {
    const bgPath = resolveLocalImagePath(template.background_url);
    if (bgPath) {
      const ext = path.extname(bgPath).toLowerCase();
      if (ext === '.pdf') {
        try {
          const bgPdfBytes = fs.readFileSync(bgPath);
          const bgDoc = await PDFDocument.load(bgPdfBytes);
          const [embeddedPage] = await pdfDoc.embedPdf(bgDoc, [0]);
          page.drawPage(embeddedPage, { x: 0, y: 0, width: pageW, height: pageH });
        } catch {
          // ignore malformed pdf bg
        }
      } else {
        const bgImg = await embedImageFromSrc(pdfDoc, template.background_url);
        if (bgImg) {
          page.drawImage(bgImg, { x: 0, y: 0, width: pageW, height: pageH });
        }
      }
    }
  }

  // Borders
  drawBorders(page, pageW, pageH, template);

  // Fonts
  const fonts = {
    sans: {
      normal: await pdfDoc.embedFont(StandardFonts.Helvetica),
      bold: await pdfDoc.embedFont(StandardFonts.HelveticaBold),
    },
    serif: {
      normal: await pdfDoc.embedFont(StandardFonts.TimesRoman),
      bold: await pdfDoc.embedFont(StandardFonts.TimesRomanBold),
    },
    mono: {
      normal: await pdfDoc.embedFont(StandardFonts.Courier),
      bold: await pdfDoc.embedFont(StandardFonts.CourierBold),
    },
  };

  let elements = [];
  try {
    elements = typeof template.elements_json === 'string'
      ? JSON.parse(template.elements_json)
      : (template.elements_json || []);
  } catch {
    elements = [];
  }

  // Scale font size relative to reference 960px canvas width -> pageW pt
  const fontScale = pageW / 960;

  for (const el of elements) {
    const xPt = (Number(el.x) / 100) * pageW;
    const wPt = (Number(el.w) / 100) * pageW;
    const hPt = (Number(el.h) / 100) * pageH;
    const yTopPt = (Number(el.y) / 100) * pageH;
    const yBottomPt = pageH - yTopPt - hPt;

    if (el.type === 'text') {
      const fam = fonts[el.fontFamily] || fonts.sans;
      const font = el.fontWeight === 'bold' ? fam.bold : fam.normal;
      const fontSize = Math.max(6, (Number(el.fontSize) || 14) * fontScale * 1.15);
      const color = hexToRgb(el.color || '#0F172A', [0.06, 0.09, 0.16]);
      const replaced = replacePlaceholders(el.content || '', dataMap);
      const lines = wrapText(replaced, font, fontSize, Math.max(20, wPt));
      const lineHeight = fontSize * 1.28;
      let cursorY = pageH - yTopPt - fontSize;

      for (const line of lines) {
        if (cursorY < yBottomPt - lineHeight * 0.5) break;
        const textW = font.widthOfTextAtSize(line, fontSize);
        let drawX = xPt;
        if (el.align === 'center') drawX = xPt + (wPt - textW) / 2;
        else if (el.align === 'right') drawX = xPt + wPt - textW;
        page.drawText(line, { x: Math.max(8, drawX), y: cursorY, size: fontSize, font, color });
        cursorY -= lineHeight;
      }
    } else if (el.type === 'image' && el.src) {
      const img = await embedImageFromSrc(pdfDoc, el.src);
      if (img) {
        const dims = img.scaleToFit(wPt, hPt);
        const drawX = xPt + (wPt - dims.width) / 2;
        const drawY = yBottomPt + (hPt - dims.height) / 2;
        page.drawImage(img, { x: drawX, y: drawY, width: dims.width, height: dims.height });
      }
    } else if (el.type === 'qr') {
      const qrPayload = verifyUrl || dataMap.CERTIFICATE_ID || 'SANJIVANI-EVENTSPHERE';
      const qrPng = await QRCode.toBuffer(qrPayload, {
        width: 240,
        margin: 1,
        color: { dark: '#1B365D', light: '#FFFFFF' },
      });
      const qrImg = await pdfDoc.embedPng(qrPng);
      const side = Math.min(wPt, hPt);
      const drawX = xPt + (wPt - side) / 2;
      const drawY = yBottomPt + (hPt - side) / 2;
      page.drawRectangle({
        x: drawX - 3,
        y: drawY - 3,
        width: side + 6,
        height: side + 6,
        color: rgb(1, 1, 1),
        borderColor: rgb(0.85, 0.88, 0.92),
        borderWidth: 0.75,
      });
      page.drawImage(qrImg, { x: drawX, y: drawY, width: side, height: side });
    }
  }

  return await pdfDoc.save();
}

export function saveGeneratedPdf(filename, pdfBytes) {
  const dir = path.join(UPLOADS_DIR, 'generated_pdfs');
  fs.mkdirSync(dir, { recursive: true });
  const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
  const fullPath = path.join(dir, safeName);
  fs.writeFileSync(fullPath, pdfBytes);
  return `/api/files/generated_pdfs/${safeName}`;
}

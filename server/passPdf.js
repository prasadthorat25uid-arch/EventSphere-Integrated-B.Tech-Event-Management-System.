import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import QRCode from 'qrcode';
import { saveStructuredFile } from './uploads.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, '..', 'public');

function safeText(v) {
  return String(v ?? '')
    .replace(/\u2013|\u2014/g, '-')
    .replace(/\u2018|\u2019/g, "'")
    .replace(/\u201C|\u201D/g, '"')
    .replace(/\u2022/g, '|')
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/g, '');
}

export async function generateAndStoreEventPass({ event, registration, passId, qrToken }) {
  const qrBuffer = await QRCode.toBuffer(qrToken, {
    type: 'png',
    width: 360,
    margin: 2,
    color: { dark: '#1B365D', light: '#FFFFFF' },
  });

  const pdfDoc = await PDFDocument.create();
  const pageW = 420;
  const pageH = 600;
  const page = pdfDoc.addPage([pageW, pageH]);

  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontReg = await pdfDoc.embedFont(StandardFonts.Helvetica);

  const navy = rgb(0.106, 0.212, 0.365);
  const gold = rgb(0.851, 0.467, 0.024);
  const slate = rgb(0.28, 0.34, 0.42);
  const light = rgb(0.955, 0.968, 0.985);
  const emerald = rgb(0.02, 0.47, 0.34);

  // Outer card & header band
  page.drawRectangle({ x: 0, y: 0, width: pageW, height: pageH, color: rgb(1, 1, 1) });
  page.drawRectangle({ x: 14, y: 14, width: pageW - 28, height: pageH - 28, borderColor: navy, borderWidth: 2.5 });
  page.drawRectangle({ x: 14, y: pageH - 118, width: pageW - 28, height: 104, color: navy });
  page.drawRectangle({ x: 14, y: pageH - 124, width: pageW - 28, height: 6, color: gold });

  // Embed University Logo if available
  const uniLogoPath = path.join(PUBLIC_DIR, 'branding', 'sanjivani-university-logo.png');
  if (fs.existsSync(uniLogoPath)) {
    try {
      const logoImg = await pdfDoc.embedPng(fs.readFileSync(uniLogoPath));
      const h = 30;
      const w = (logoImg.width / logoImg.height) * h;
      page.drawRectangle({ x: 26, y: pageH - 64, width: Math.min(w + 10, 160), height: h + 8, color: rgb(1, 1, 1) });
      page.drawImage(logoImg, { x: 31, y: pageH - 60, width: Math.min(w, 150), height: h });
    } catch { /* ignore */ }
  }

  page.drawText('OFFICIAL EVENT ENTRY PASS', {
    x: 26, y: pageH - 88, size: 12, font: fontBold, color: rgb(1, 0.85, 0.4),
  });
  page.drawText('SANJIVANI UNIVERSITY | INTEGRATED B.TECH | EVENTSPHERE', {
    x: 26, y: pageH - 106, size: 8, font: fontReg, color: rgb(0.88, 0.92, 0.97),
  });

  // Pass ID Pill
  page.drawRectangle({ x: 26, y: pageH - 166, width: pageW - 52, height: 30, color: light, borderColor: navy, borderWidth: 1 });
  page.drawText(`PASS ID: ${safeText(passId)}`, {
    x: 36, y: pageH - 155, size: 11, font: fontBold, color: navy,
  });
  page.drawText('STATUS: APPROVED', {
    x: pageW - 142, y: pageH - 154, size: 8.5, font: fontBold, color: emerald,
  });

  // Event & Student Details
  const rows = [
    ['Event', event.title],
    ['Date & Time', `${event.event_date} | ${event.start_time} - ${event.end_time}`],
    ['Venue', event.venue],
    ['Student Name', registration.full_name],
    ['PRN Number', registration.prn_number],
    ['Department', registration.department || 'College of Engineering'],
    ['Branch', registration.branch],
    ['Registration', String(registration.approval_status || 'APPROVED').toUpperCase()],
    ['Attendance', String(registration.attendance_status === 'present' ? 'PRESENT' : 'NOT_CHECKED_IN')],
  ];

  let y = pageH - 192;
  for (const [label, value] of rows) {
    page.drawText(`${label.toUpperCase()}:`, { x: 28, y, size: 7.5, font: fontBold, color: slate });
    const valStr = safeText(value).slice(0, 44);
    page.drawText(valStr, { x: 112, y, size: 9.5, font: label === 'Student Name' || label === 'PRN Number' ? fontBold : fontReg, color: navy });
    page.drawLine({ start: { x: 26, y: y - 7 }, end: { x: pageW - 26, y: y - 7 }, thickness: 0.5, color: rgb(0.9, 0.92, 0.95) });
    y -= 23;
  }

  // QR Code Image centered at bottom
  const qrImg = await pdfDoc.embedPng(qrBuffer);
  const qrSize = 148;
  const qrX = (pageW - qrSize) / 2;
  const qrY = 72;
  page.drawRectangle({ x: qrX - 8, y: qrY - 8, width: qrSize + 16, height: qrSize + 16, color: rgb(1, 1, 1), borderColor: navy, borderWidth: 1.5 });
  page.drawImage(qrImg, { x: qrX, y: qrY, width: qrSize, height: qrSize });

  page.drawText('Present this QR code at the venue entrance for check-in.', {
    x: 68, y: 48, size: 8.5, font: fontBold, color: navy,
  });
  page.drawText(`Token: ${safeText(qrToken).slice(0, 40)}`, {
    x: 82, y: 34, size: 6.5, font: fontReg, color: slate,
  });
  page.drawText('EventSphere - Sanjivani University Integrated B.Tech', {
    x: 105, y: 22, size: 7, font: fontReg, color: slate,
  });

  const pdfBytes = await pdfDoc.save();
  const relDir = `${event.id}/${registration.id}`;
  const pdfSaved = saveStructuredFile('event-passes', `${relDir}/pass.pdf`, Buffer.from(pdfBytes));
  const qrSaved = saveStructuredFile('event-passes', `${relDir}/qr.png`, qrBuffer);

  return {
    pdfPath: pdfSaved.storagePath,
    qrPath: qrSaved.storagePath,
    pdfUrl: `/api/passes/${encodeURIComponent(passId)}/pdf`,
    qrUrl: `/api/passes/${encodeURIComponent(passId)}/qr`,
  };
}

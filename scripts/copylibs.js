// Menyalin library pembuat/pembaca file ke public/lib agar dimuat dari situs sendiri (tidak bergantung CDN yang bisa diblokir).
const fs = require('fs'), path = require('path');
const FILES = ['jszip/dist/jszip.min.js', 'pdfjs-dist/build/pdf.min.js', 'pdfjs-dist/build/pdf.worker.min.js', 'mammoth/mammoth.browser.min.js',
  'xlsx/dist/xlsx.full.min.js', 'pptxgenjs/dist/pptxgen.bundle.js', 'docx/build/index.js', 'jspdf/dist/jspdf.umd.min.js'];
for (const f of FILES) {
  try { const to = path.join('public/lib', f); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(path.join('node_modules', f), to); }
  catch (e) { console.warn('lewati', f, e.message); }
}

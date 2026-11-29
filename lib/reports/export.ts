export type ExportFormat = 'csv' | 'xlsx' | 'pdf';

export type PdfKpiCard = {
  label: string;
  value: string;
  detail?: string;
};

export type PdfTableSection = {
  title: string;
  subtitle?: string;
  headers: string[];
  rows: unknown[][];
  rightAlignColumns?: number[];
};

export type StructuredPdfReport = {
  restaurantName: string;
  reportTitle: string;
  periodLabel: string;
  currency: string;
  generatedAt: string;
  kpis: PdfKpiCard[];
  sections: PdfTableSection[];
  notes?: string[];
};

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function escapeCsvValue(value: unknown) {
  const text = String(value ?? '');
  return /[",\n\r]/.test(text)
    ? `"${text.replace(/"/g, '""')}"`
    : text;
}

export function downloadCsv(
  filename: string,
  headers: string[],
  rows: unknown[][],
) {
  const content = [headers, ...rows]
    .map((row) => row.map(escapeCsvValue).join(','))
    .join('\r\n');
  const blob = new Blob([`\uFEFF${content}`], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function printHtmlViaHiddenIframe(html: string) {
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.opacity = '0';
  iframe.setAttribute('aria-hidden', 'true');
  document.body.appendChild(iframe);

  const cleanup = () => {
    window.setTimeout(() => {
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    }, 1000);
  };

  const doc = iframe.contentWindow?.document;
  if (!doc || !iframe.contentWindow) {
    cleanup();
    throw new Error('Could not initialize PDF print preview.');
  }

  doc.open();
  doc.write(html);
  doc.close();

  const triggerPrint = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      cleanup();
    }
  };

  if (doc.readyState === 'complete') {
    window.setTimeout(triggerPrint, 120);
  } else {
    iframe.onload = () => window.setTimeout(triggerPrint, 120);
  }
}

export function printStructuredReportAsPdf(report: StructuredPdfReport) {
  const kpiHtml = report.kpis
    .map(
      (kpi) => `
      <div class="kpi-card">
        <div class="kpi-label">${escapeHtml(kpi.label)}</div>
        <div class="kpi-value">${escapeHtml(kpi.value)}</div>
        ${kpi.detail ? `<div class="kpi-detail">${escapeHtml(kpi.detail)}</div>` : ''}
      </div>`,
    )
    .join('');

  const sectionsHtml = report.sections
    .map((section) => {
      const rightCols = new Set(section.rightAlignColumns || []);
      const headerHtml = section.headers
        .map(
          (header, idx) =>
            `<th class="${rightCols.has(idx) ? 'num' : ''}">${escapeHtml(header)}</th>`,
        )
        .join('');

      const bodyHtml =
        section.rows.length === 0
          ? `<tr><td colspan="${Math.max(1, section.headers.length)}" class="empty-cell">No records found in this reporting period.</td></tr>`
          : section.rows
              .map(
                (row) =>
                  `<tr>${row
                    .map(
                      (val, idx) =>
                        `<td class="${rightCols.has(idx) ? 'num' : ''}">${escapeHtml(val)}</td>`,
                    )
                    .join('')}</tr>`,
              )
              .join('');

      return `
      <section class="report-section">
        <div class="section-header">
          <h2>${escapeHtml(section.title)}</h2>
          ${section.subtitle ? `<p>${escapeHtml(section.subtitle)}</p>` : ''}
        </div>
        <table>
          <thead><tr>${headerHtml}</tr></thead>
          <tbody>${bodyHtml}</tbody>
        </table>
      </section>`;
    })
    .join('');

  const notesHtml =
    report.notes && report.notes.length > 0
      ? `<footer class="report-notes">
          <strong>Report Methodology & Notes</strong>
          <ul>${report.notes.map((n) => `<li>${escapeHtml(n)}</li>`).join('')}</ul>
        </footer>`
      : '';

  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(report.restaurantName)} — ${escapeHtml(report.reportTitle)}</title>
  <style>
    @page { size: A4 landscape; margin: 12mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
      color: #0f172a;
      background: #ffffff;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
      font-size: 10px;
      line-height: 1.45;
    }
    .header-banner {
      background: #172033;
      color: #ffffff;
      padding: 16px 20px;
      border-radius: 10px;
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: 16px;
      margin-bottom: 14px;
    }
    .brand-tag {
      font-size: 9px;
      font-weight: 800;
      letter-spacing: 0.18em;
      text-transform: uppercase;
      color: #93c5fd;
      margin-bottom: 4px;
    }
    .header-banner h1 {
      margin: 0;
      font-size: 20px;
      font-weight: 800;
      letter-spacing: -0.02em;
    }
    .meta-grid {
      display: flex;
      gap: 18px;
      text-align: right;
      flex-wrap: wrap;
    }
    .meta-item {
      font-size: 9px;
      color: #cbd5e1;
    }
    .meta-item strong {
      display: block;
      font-size: 10.5px;
      color: #ffffff;
      margin-top: 2px;
    }
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 10px;
      margin-bottom: 16px;
      break-inside: avoid;
    }
    .kpi-card {
      border: 1px solid #dbe3ee;
      background: #f8fafc;
      border-radius: 8px;
      padding: 10px 12px;
      break-inside: avoid;
    }
    .kpi-label {
      font-size: 8.5px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: #475569;
    }
    .kpi-value {
      font-size: 15px;
      font-weight: 800;
      color: #0f172a;
      margin-top: 4px;
      word-break: break-word;
    }
    .kpi-detail {
      font-size: 8.5px;
      color: #64748b;
      margin-top: 2px;
    }
    .report-section {
      margin-top: 14px;
    }
    .section-header {
      margin-bottom: 6px;
      break-after: avoid;
    }
    .section-header h2 {
      margin: 0;
      font-size: 12.5px;
      font-weight: 800;
      color: #172033;
    }
    .section-header p {
      margin: 2px 0 0;
      font-size: 9px;
      color: #64748b;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 9.5px;
      margin-bottom: 8px;
    }
    thead {
      display: table-header-group;
    }
    tr {
      break-inside: avoid;
    }
    th {
      background: #1f3356;
      color: #ffffff;
      text-align: left;
      font-weight: 700;
      font-size: 8.5px;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      padding: 6px 8px;
      border: 1px solid #1f3356;
    }
    td {
      border: 1px solid #e2e8f0;
      padding: 5.5px 8px;
      color: #0f172a;
      vertical-align: top;
      word-break: break-word;
    }
    th.num, td.num {
      text-align: right;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    tbody tr:nth-child(even) {
      background: #f8fafc;
    }
    .empty-cell {
      text-align: center;
      color: #64748b;
      padding: 14px;
      font-style: italic;
    }
    .report-notes {
      margin-top: 14px;
      padding: 10px 12px;
      border: 1px solid #dbe3ee;
      background: #f8fafc;
      border-radius: 8px;
      font-size: 8.5px;
      color: #475569;
      break-inside: avoid;
    }
    .report-notes strong {
      color: #0f172a;
      display: block;
      margin-bottom: 4px;
      text-transform: uppercase;
      letter-spacing: 0.06em;
    }
    .report-notes ul {
      margin: 0;
      padding-left: 16px;
    }
  </style>
</head>
<body>
  <header class="header-banner">
    <div>
      <div class="brand-tag">PARTNER ANALYTICS · ${escapeHtml(report.restaurantName)}</div>
      <h1>${escapeHtml(report.reportTitle)}</h1>
    </div>
    <div class="meta-grid">
      <div class="meta-item">Period<strong>${escapeHtml(report.periodLabel)}</strong></div>
      <div class="meta-item">Currency<strong>${escapeHtml(report.currency)}</strong></div>
      <div class="meta-item">Generated<strong>${escapeHtml(report.generatedAt)}</strong></div>
    </div>
  </header>
  ${kpiHtml ? `<div class="kpi-grid">${kpiHtml}</div>` : ''}
  ${sectionsHtml}
  ${notesHtml}
</body>
</html>`;

  printHtmlViaHiddenIframe(html);
}

export function printReportAsPdf(
  title: string,
  headers: string[],
  rows: unknown[][],
) {
  printStructuredReportAsPdf({
    restaurantName: 'Restaurant Report',
    reportTitle: title,
    periodLabel: 'Selected Period',
    currency: '—',
    generatedAt: new Date().toLocaleString(),
    kpis: [],
    sections: [
      {
        title,
        headers,
        rows,
      },
    ],
  });
}

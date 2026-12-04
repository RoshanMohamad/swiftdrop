import type { DailyReportSummary } from "@swiftdrop/contracts";

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/**
 * Generates an Excel 2003 SpreadsheetML (.xls) document with explicit column
 * widths, SwiftDrop forest-green headers, KPI summary block, alternating rows,
 * color-coded outcomes, and a bold summary footer so dates never truncate to
 * `########` when opened in Microsoft Excel.
 */
export function buildStyledExcelXml(
  report: DailyReportSummary,
  generatedAt = new Date().toLocaleString(),
): string {
  const inTransitTotal = report.days.reduce(
    (sum, day) => sum + day.totalInTransit,
    0,
  );

  const dataRows =
    report.days.length === 0
      ? `<Row ss:Height="24">
          <Cell ss:MergeAcross="5" ss:StyleID="EmptyRow"><Data ss:Type="String">No delivery activity found in the selected date range.</Data></Cell>
        </Row>`
      : report.days
          .map((day, idx) => {
            const stripe = idx % 2 === 1 ? "Alt" : "";
            return `<Row ss:Height="22">
          <Cell ss:StyleID="DateCell${stripe}"><Data ss:Type="String">${escapeXml(day.date)}</Data></Cell>
          <Cell ss:StyleID="NumCell${stripe}"><Data ss:Type="Number">${day.totalBooked}</Data></Cell>
          <Cell ss:StyleID="SuccessCell${stripe}"><Data ss:Type="Number">${day.totalDelivered}</Data></Cell>
          <Cell ss:StyleID="DangerCell${stripe}"><Data ss:Type="Number">${day.totalFailed}</Data></Cell>
          <Cell ss:StyleID="NumCell${stripe}"><Data ss:Type="Number">${day.totalInTransit}</Data></Cell>
          <Cell ss:StyleID="PercentCell${stripe}"><Data ss:Type="Number">${(day.successRatePercent / 100).toFixed(4)}</Data></Cell>
        </Row>`;
          })
          .join("\n        ");

  return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
  xmlns:o="urn:schemas-microsoft-com:office:office"
  xmlns:x="urn:schemas-microsoft-com:office:excel"
  xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <DocumentProperties xmlns="urn:schemas-microsoft-com:office:office">
    <Title>SwiftDrop Daily Delivery Operations Report</Title>
    <Author>SwiftDrop Operations</Author>
  </DocumentProperties>
  <Styles>
    <Style ss:ID="Default" ss:Name="Normal">
      <Alignment ss:Vertical="Center"/>
      <Font ss:FontName="Calibri" ss:Size="11" ss:Color="#1A2E25"/>
    </Style>
    <Style ss:ID="TitleBanner">
      <Alignment ss:Horizontal="Left" ss:Vertical="Center" ss:Indent="1"/>
      <Font ss:FontName="Calibri" ss:Size="15" ss:Bold="1" ss:Color="#FFFFFF"/>
      <Interior ss:Color="#163C2C" ss:Pattern="Solid"/>
    </Style>
    <Style ss:ID="MetaRow">
      <Alignment ss:Horizontal="Left" ss:Vertical="Center" ss:Indent="1"/>
      <Font ss:FontName="Calibri" ss:Size="10" ss:Italic="1" ss:Color="#4A6358"/>
      <Interior ss:Color="#F0F5F2" ss:Pattern="Solid"/>
    </Style>
    <Style ss:ID="KpiLabel">
      <Alignment ss:Horizontal="Center" ss:Vertical="Center"/>
      <Font ss:FontName="Calibri" ss:Size="9" ss:Bold="1" ss:Color="#4A6358"/>
      <Interior ss:Color="#F6FAF8" ss:Pattern="Solid"/>
      <Borders>
        <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#D2E0D8"/>
        <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#D2E0D8"/>
        <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#D2E0D8"/>
      </Borders>
    </Style>
    <Style ss:ID="KpiValue">
      <Alignment ss:Horizontal="Center" ss:Vertical="Center"/>
      <Font ss:FontName="Calibri" ss:Size="14" ss:Bold="1" ss:Color="#163C2C"/>
      <Interior ss:Color="#F6FAF8" ss:Pattern="Solid"/>
      <Borders>
        <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#D2E0D8"/>
        <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#D2E0D8"/>
        <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#D2E0D8"/>
      </Borders>
    </Style>
    <Style ss:ID="KpiSuccess">
      <Alignment ss:Horizontal="Center" ss:Vertical="Center"/>
      <Font ss:FontName="Calibri" ss:Size="14" ss:Bold="1" ss:Color="#146C43"/>
      <Interior ss:Color="#ECF8F1" ss:Pattern="Solid"/>
      <Borders>
        <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#D2E0D8"/>
        <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#D2E0D8"/>
        <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#D2E0D8"/>
      </Borders>
    </Style>
    <Style ss:ID="KpiDanger">
      <Alignment ss:Horizontal="Center" ss:Vertical="Center"/>
      <Font ss:FontName="Calibri" ss:Size="14" ss:Bold="1" ss:Color="#B42318"/>
      <Interior ss:Color="#FDF2F2" ss:Pattern="Solid"/>
      <Borders>
        <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#D2E0D8"/>
        <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#D2E0D8"/>
        <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#D2E0D8"/>
      </Borders>
    </Style>
    <Style ss:ID="KpiPercent">
      <Alignment ss:Horizontal="Center" ss:Vertical="Center"/>
      <Font ss:FontName="Calibri" ss:Size="14" ss:Bold="1" ss:Color="#163C2C"/>
      <Interior ss:Color="#E6F2EC" ss:Pattern="Solid"/>
      <NumberFormat ss:Format="0.0%"/>
      <Borders>
        <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#D2E0D8"/>
        <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#D2E0D8"/>
        <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#D2E0D8"/>
      </Borders>
    </Style>
    <Style ss:ID="TableHeader">
      <Alignment ss:Horizontal="Center" ss:Vertical="Center"/>
      <Font ss:FontName="Calibri" ss:Size="11" ss:Bold="1" ss:Color="#FFFFFF"/>
      <Interior ss:Color="#1F513B" ss:Pattern="Solid"/>
      <Borders>
        <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="2" ss:Color="#163C2C"/>
      </Borders>
    </Style>
    <Style ss:ID="DateCell">
      <Alignment ss:Horizontal="Center" ss:Vertical="Center"/>
      <Font ss:FontName="Calibri" ss:Size="11" ss:Color="#1A2E25"/>
      <Borders>
        <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E3ECE7"/>
      </Borders>
    </Style>
    <Style ss:ID="DateCellAlt">
      <Alignment ss:Horizontal="Center" ss:Vertical="Center"/>
      <Font ss:FontName="Calibri" ss:Size="11" ss:Color="#1A2E25"/>
      <Interior ss:Color="#F6FAF8" ss:Pattern="Solid"/>
      <Borders>
        <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E3ECE7"/>
      </Borders>
    </Style>
    <Style ss:ID="NumCell">
      <Alignment ss:Horizontal="Right" ss:Vertical="Center"/>
      <NumberFormat ss:Format="#,##0"/>
      <Borders>
        <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E3ECE7"/>
      </Borders>
    </Style>
    <Style ss:ID="NumCellAlt">
      <Alignment ss:Horizontal="Right" ss:Vertical="Center"/>
      <Interior ss:Color="#F6FAF8" ss:Pattern="Solid"/>
      <NumberFormat ss:Format="#,##0"/>
      <Borders>
        <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E3ECE7"/>
      </Borders>
    </Style>
    <Style ss:ID="SuccessCell">
      <Alignment ss:Horizontal="Right" ss:Vertical="Center"/>
      <Font ss:FontName="Calibri" ss:Size="11" ss:Bold="1" ss:Color="#146C43"/>
      <NumberFormat ss:Format="#,##0"/>
      <Borders>
        <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E3ECE7"/>
      </Borders>
    </Style>
    <Style ss:ID="SuccessCellAlt">
      <Alignment ss:Horizontal="Right" ss:Vertical="Center"/>
      <Font ss:FontName="Calibri" ss:Size="11" ss:Bold="1" ss:Color="#146C43"/>
      <Interior ss:Color="#F6FAF8" ss:Pattern="Solid"/>
      <NumberFormat ss:Format="#,##0"/>
      <Borders>
        <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E3ECE7"/>
      </Borders>
    </Style>
    <Style ss:ID="DangerCell">
      <Alignment ss:Horizontal="Right" ss:Vertical="Center"/>
      <Font ss:FontName="Calibri" ss:Size="11" ss:Bold="1" ss:Color="#B42318"/>
      <NumberFormat ss:Format="#,##0"/>
      <Borders>
        <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E3ECE7"/>
      </Borders>
    </Style>
    <Style ss:ID="DangerCellAlt">
      <Alignment ss:Horizontal="Right" ss:Vertical="Center"/>
      <Font ss:FontName="Calibri" ss:Size="11" ss:Bold="1" ss:Color="#B42318"/>
      <Interior ss:Color="#F6FAF8" ss:Pattern="Solid"/>
      <NumberFormat ss:Format="#,##0"/>
      <Borders>
        <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E3ECE7"/>
      </Borders>
    </Style>
    <Style ss:ID="PercentCell">
      <Alignment ss:Horizontal="Right" ss:Vertical="Center"/>
      <Font ss:FontName="Calibri" ss:Size="11" ss:Bold="1" ss:Color="#163C2C"/>
      <NumberFormat ss:Format="0.0%"/>
      <Borders>
        <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E3ECE7"/>
      </Borders>
    </Style>
    <Style ss:ID="PercentCellAlt">
      <Alignment ss:Horizontal="Right" ss:Vertical="Center"/>
      <Font ss:FontName="Calibri" ss:Size="11" ss:Bold="1" ss:Color="#163C2C"/>
      <Interior ss:Color="#F6FAF8" ss:Pattern="Solid"/>
      <NumberFormat ss:Format="0.0%"/>
      <Borders>
        <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E3ECE7"/>
      </Borders>
    </Style>
    <Style ss:ID="SummaryLabel">
      <Alignment ss:Horizontal="Center" ss:Vertical="Center"/>
      <Font ss:FontName="Calibri" ss:Size="11" ss:Bold="1" ss:Color="#163C2C"/>
      <Interior ss:Color="#E6F2EC" ss:Pattern="Solid"/>
      <Borders>
        <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="2" ss:Color="#163C2C"/>
        <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="2" ss:Color="#163C2C"/>
      </Borders>
    </Style>
    <Style ss:ID="SummaryNum">
      <Alignment ss:Horizontal="Right" ss:Vertical="Center"/>
      <Font ss:FontName="Calibri" ss:Size="11" ss:Bold="1" ss:Color="#163C2C"/>
      <Interior ss:Color="#E6F2EC" ss:Pattern="Solid"/>
      <NumberFormat ss:Format="#,##0"/>
      <Borders>
        <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="2" ss:Color="#163C2C"/>
        <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="2" ss:Color="#163C2C"/>
      </Borders>
    </Style>
    <Style ss:ID="SummaryPercent">
      <Alignment ss:Horizontal="Right" ss:Vertical="Center"/>
      <Font ss:FontName="Calibri" ss:Size="11" ss:Bold="1" ss:Color="#163C2C"/>
      <Interior ss:Color="#E6F2EC" ss:Pattern="Solid"/>
      <NumberFormat ss:Format="0.0%"/>
      <Borders>
        <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="2" ss:Color="#163C2C"/>
        <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="2" ss:Color="#163C2C"/>
      </Borders>
    </Style>
    <Style ss:ID="EmptyRow">
      <Alignment ss:Horizontal="Center" ss:Vertical="Center"/>
      <Font ss:FontName="Calibri" ss:Size="11" ss:Italic="1" ss:Color="#64748B"/>
    </Style>
  </Styles>
  <Worksheet ss:Name="Daily Delivery Report">
    <Table>
      <Column ss:Width="115"/>
      <Column ss:Width="105"/>
      <Column ss:Width="115"/>
      <Column ss:Width="100"/>
      <Column ss:Width="115"/>
      <Column ss:Width="120"/>
      <Row ss:Height="32">
        <Cell ss:MergeAcross="5" ss:StyleID="TitleBanner"><Data ss:Type="String">SwiftDrop — Daily Delivery Operations Report</Data></Cell>
      </Row>
      <Row ss:Height="22">
        <Cell ss:MergeAcross="5" ss:StyleID="MetaRow"><Data ss:Type="String">Period: ${escapeXml(report.from)} to ${escapeXml(report.to)}   |   Generated: ${escapeXml(generatedAt)}</Data></Cell>
      </Row>
      <Row ss:Height="10"/>
      <Row ss:Height="20">
        <Cell ss:StyleID="KpiLabel"><Data ss:Type="String">TOTAL BOOKED</Data></Cell>
        <Cell ss:StyleID="KpiLabel"><Data ss:Type="String">DELIVERED</Data></Cell>
        <Cell ss:StyleID="KpiLabel"><Data ss:Type="String">FAILED</Data></Cell>
        <Cell ss:StyleID="KpiLabel"><Data ss:Type="String">IN TRANSIT</Data></Cell>
        <Cell ss:MergeAcross="1" ss:StyleID="KpiLabel"><Data ss:Type="String">OVERALL SUCCESS RATE</Data></Cell>
      </Row>
      <Row ss:Height="28">
        <Cell ss:StyleID="KpiValue"><Data ss:Type="Number">${report.totalBooked}</Data></Cell>
        <Cell ss:StyleID="KpiSuccess"><Data ss:Type="Number">${report.totalDelivered}</Data></Cell>
        <Cell ss:StyleID="KpiDanger"><Data ss:Type="Number">${report.totalFailed}</Data></Cell>
        <Cell ss:StyleID="KpiValue"><Data ss:Type="Number">${inTransitTotal}</Data></Cell>
        <Cell ss:MergeAcross="1" ss:StyleID="KpiPercent"><Data ss:Type="Number">${(report.overallSuccessRatePercent / 100).toFixed(4)}</Data></Cell>
      </Row>
      <Row ss:Height="12"/>
      <Row ss:Height="26">
        <Cell ss:StyleID="TableHeader"><Data ss:Type="String">Date</Data></Cell>
        <Cell ss:StyleID="TableHeader"><Data ss:Type="String">Total Booked</Data></Cell>
        <Cell ss:StyleID="TableHeader"><Data ss:Type="String">Total Delivered</Data></Cell>
        <Cell ss:StyleID="TableHeader"><Data ss:Type="String">Total Failed</Data></Cell>
        <Cell ss:StyleID="TableHeader"><Data ss:Type="String">In Transit</Data></Cell>
        <Cell ss:StyleID="TableHeader"><Data ss:Type="String">Success Rate</Data></Cell>
      </Row>
        ${dataRows}
      <Row ss:Height="26">
        <Cell ss:StyleID="SummaryLabel"><Data ss:Type="String">TOTAL SUMMARY</Data></Cell>
        <Cell ss:StyleID="SummaryNum"><Data ss:Type="Number">${report.totalBooked}</Data></Cell>
        <Cell ss:StyleID="SummaryNum"><Data ss:Type="Number">${report.totalDelivered}</Data></Cell>
        <Cell ss:StyleID="SummaryNum"><Data ss:Type="Number">${report.totalFailed}</Data></Cell>
        <Cell ss:StyleID="SummaryNum"><Data ss:Type="Number">${inTransitTotal}</Data></Cell>
        <Cell ss:StyleID="SummaryPercent"><Data ss:Type="Number">${(report.overallSuccessRatePercent / 100).toFixed(4)}</Data></Cell>
      </Row>
    </Table>
  </Worksheet>
</Workbook>`;
}

export function downloadStyledExcel(report: DailyReportSummary): void {
  const xml = buildStyledExcelXml(report);
  const blob = new Blob([xml], {
    type: "application/vnd.ms-excel;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `swiftdrop-daily-report-${report.from}-to-${report.to}.xls`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Generates a standalone branded HTML document ready for printing or
 * browser "Save as PDF".
 */
export function buildPrintableReportHtml(
  report: DailyReportSummary,
  generatedAt = new Date().toLocaleString(),
): string {
  const inTransitTotal = report.days.reduce(
    (sum, day) => sum + day.totalInTransit,
    0,
  );

  const rowsHtml =
    report.days.length === 0
      ? `<tr><td colspan="6" class="empty">No delivery activity found in the selected date range.</td></tr>`
      : report.days
          .map(
            (day) => `<tr>
            <td class="date">${escapeHtml(day.date)}</td>
            <td class="num">${day.totalBooked}</td>
            <td class="num ok">${day.totalDelivered}</td>
            <td class="num bad">${day.totalFailed}</td>
            <td class="num">${day.totalInTransit}</td>
            <td class="num rate">
              <span class="bar-wrap">
                <span class="bar" style="width:${Math.min(100, Math.max(0, day.successRatePercent))}%"></span>
              </span>
              <strong>${day.successRatePercent.toFixed(1)}%</strong>
            </td>
          </tr>`,
          )
          .join("\n");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>SwiftDrop Daily Delivery Report (${escapeHtml(report.from)} to ${escapeHtml(report.to)})</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 32px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      color: #16261f;
      background: #f6f9f7;
    }
    .sheet {
      max-width: 900px;
      margin: 0 auto;
      background: #ffffff;
      border-radius: 14px;
      overflow: hidden;
      box-shadow: 0 10px 30px rgba(22, 60, 44, 0.08);
      border: 1px solid #d9e5de;
    }
    .banner {
      background: linear-gradient(135deg, #163c2c 0%, #215740 100%);
      color: #ffffff;
      padding: 28px 32px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 16px;
    }
    .eyebrow {
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.12em;
      color: #a9d6be;
      font-weight: 700;
    }
    h1 { margin: 4px 0 6px; font-size: 24px; }
    .meta { font-size: 13px; color: #d8ece1; }
    .print-btn {
      background: #ffffff;
      color: #163c2c;
      border: none;
      border-radius: 8px;
      padding: 10px 16px;
      font-weight: 700;
      cursor: pointer;
      font-size: 13px;
    }
    .body { padding: 28px 32px 32px; }
    .kpis {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 14px;
      margin-bottom: 28px;
    }
    .kpi {
      background: #f6faf8;
      border: 1px solid #d8e5de;
      border-radius: 10px;
      padding: 14px 16px;
    }
    .kpi-label {
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: #536e61;
      font-weight: 700;
    }
    .kpi-val {
      margin-top: 6px;
      font-size: 26px;
      font-weight: 800;
      color: #163c2c;
    }
    .kpi.ok { background: #eef9f2; border-color: #bfe6cd; }
    .kpi.ok .kpi-val { color: #146c43; }
    .kpi.bad { background: #fef3f2; border-color: #f8c8c4; }
    .kpi.bad .kpi-val { color: #b42318; }
    .kpi.accent { background: #e6f2ec; border-color: #a8cfbb; }
    h2 {
      font-size: 15px;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: #425c50;
      margin: 0 0 12px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 14px;
    }
    thead th {
      background: #1f513b;
      color: #ffffff;
      text-align: left;
      padding: 11px 14px;
      font-weight: 600;
    }
    thead th.num, tbody td.num, tfoot td.num { text-align: right; }
    tbody td {
      padding: 11px 14px;
      border-bottom: 1px solid #e4ede8;
    }
    tbody tr:nth-child(even) { background: #f8fbf9; }
    td.date { font-weight: 600; white-space: nowrap; }
    td.ok { color: #146c43; font-weight: 700; }
    td.bad { color: #b42318; font-weight: 700; }
    td.rate { white-space: nowrap; }
    .bar-wrap {
      display: inline-block;
      width: 64px;
      height: 8px;
      background: #e1ece6;
      border-radius: 999px;
      vertical-align: middle;
      margin-right: 8px;
      overflow: hidden;
    }
    .bar {
      display: block;
      height: 100%;
      background: #1f7a51;
      border-radius: 999px;
    }
    tfoot td {
      padding: 12px 14px;
      background: #e6f2ec;
      font-weight: 800;
      color: #163c2c;
      border-top: 2px solid #163c2c;
    }
    .empty {
      text-align: center;
      padding: 28px;
      color: #64748b;
      font-style: italic;
    }
    .footer {
      margin-top: 22px;
      font-size: 12px;
      color: #647a70;
      display: flex;
      justify-content: space-between;
    }
    @media print {
      body { background: #ffffff; padding: 0; }
      .sheet { box-shadow: none; border: none; max-width: 100%; }
      .print-btn { display: none; }
      * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="banner">
      <div>
        <div class="eyebrow">SwiftDrop Operations &amp; Analytics</div>
        <h1>Daily Delivery Operations Report</h1>
        <div class="meta">Period: ${escapeHtml(report.from)} to ${escapeHtml(report.to)} &middot; Generated ${escapeHtml(generatedAt)}</div>
      </div>
      <button class="print-btn" onclick="window.print()">Print / Save PDF</button>
    </div>
    <div class="body">
      <div class="kpis">
        <div class="kpi">
          <div class="kpi-label">Total Booked</div>
          <div class="kpi-val">${report.totalBooked}</div>
        </div>
        <div class="kpi ok">
          <div class="kpi-label">Delivered</div>
          <div class="kpi-val">${report.totalDelivered}</div>
        </div>
        <div class="kpi bad">
          <div class="kpi-label">Failed</div>
          <div class="kpi-val">${report.totalFailed}</div>
        </div>
        <div class="kpi accent">
          <div class="kpi-label">Success Rate</div>
          <div class="kpi-val">${report.overallSuccessRatePercent.toFixed(1)}%</div>
        </div>
      </div>

      <h2>Daily Breakdown</h2>
      <table>
        <thead>
          <tr>
            <th>Date</th>
            <th class="num">Booked</th>
            <th class="num">Delivered</th>
            <th class="num">Failed</th>
            <th class="num">In Transit</th>
            <th class="num">Success Rate</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
        <tfoot>
          <tr>
            <td>TOTAL SUMMARY</td>
            <td class="num">${report.totalBooked}</td>
            <td class="num">${report.totalDelivered}</td>
            <td class="num">${report.totalFailed}</td>
            <td class="num">${inTransitTotal}</td>
            <td class="num">${report.overallSuccessRatePercent.toFixed(1)}%</td>
          </tr>
        </tfoot>
      </table>

      <div class="footer">
        <span>SwiftDrop Parcel &amp; Courier Management Platform</span>
        <span>${report.days.length} day(s) reported</span>
      </div>
    </div>
  </div>
  <script>window.addEventListener("load", () => { setTimeout(() => window.print(), 250); });</script>
</body>
</html>`;
}

export function openPrintableReport(report: DailyReportSummary): void {
  const html = buildPrintableReportHtml(report);
  const popup = window.open("", "_blank", "width=980,height=760");
  if (popup) {
    popup.document.open();
    popup.document.write(html);
    popup.document.close();
    return;
  }

  // Fallback if popups are blocked: print from a hidden iframe.
  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  document.body.appendChild(iframe);
  const doc = iframe.contentWindow?.document;
  if (doc) {
    doc.open();
    doc.write(html);
    doc.close();
    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      setTimeout(() => iframe.remove(), 1000);
    }, 300);
  }
}

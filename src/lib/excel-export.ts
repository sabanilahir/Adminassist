import ExcelJS from "exceljs";

interface Ticket {
  id: string;
  trackingId: string;
  title: string;
  description: string;
  status: string;
  priority: string;
  category?: { name: string } | null;
  customer?: { name: string; company?: string | null } | null;
  contract?: { contractNumber?: string | null } | null;
  agent?: { name: string } | null;
  user: { name: string; email: string };
  reporterName?: string | null;
  mandaysCategory?: string | null;
  mandaysSpent?: number;
  mandaysType?: string | null;
  rootCause?: string | null;
  resolution?: string | null;
  dueDate?: Date | string | null;
  slaBreached?: boolean;
  resolvedAt?: Date | string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export async function exportTicketsToExcel(tickets: Ticket[]): Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "ASSIST Helpdesk System";
  workbook.created = new Date();

  const calcMandays = (t: Ticket) => {
    const val = Number(t.mandaysSpent || 0);
    return t.mandaysType === "HOURS" ? Number((val / 8).toFixed(2)) : val;
  };

  const correctiveMd = tickets
    .filter((t) => (t.mandaysCategory || "CORRECTIVE") === "CORRECTIVE")
    .reduce((acc, t) => acc + calcMandays(t), 0);

  const preventiveMd = tickets
    .filter((t) => t.mandaysCategory === "PREVENTIVE")
    .reduce((acc, t) => acc + calcMandays(t), 0);

  // Sheet 1: Summary
  const summarySheet = workbook.addWorksheet("Summary");
  summarySheet.columns = [
    { header: "Metric", key: "metric", width: 34 },
    { header: "Value", key: "value", width: 22 },
  ];

  const statusCounts = tickets.reduce((acc, ticket) => {
    acc[ticket.status] = (acc[ticket.status] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  const priorityCounts = tickets.reduce((acc, ticket) => {
    acc[ticket.priority] = (acc[ticket.priority] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  summarySheet.addRows([
    { metric: "Total Tickets", value: tickets.length },
    { metric: "Corrective Mandays Used (MD)", value: Number(correctiveMd.toFixed(2)) },
    { metric: "Preventive Mandays Used (MD)", value: Number(preventiveMd.toFixed(2)) },
    { metric: "SLA Breached Tickets", value: tickets.filter((t) => t.slaBreached).length },
    { metric: "Report Generated", value: new Date().toLocaleString("id-ID") },
    { metric: "", value: "" },
    { metric: "By Status", value: "" },
    ...Object.entries(statusCounts).map(([status, count]) => ({
      metric: status.replace(/_/g, " "),
      value: count,
    })),
    { metric: "", value: "" },
    { metric: "By Priority", value: "" },
    ...Object.entries(priorityCounts).map(([priority, count]) => ({
      metric: priority,
      value: count,
    })),
  ]);

  // Sheet 2: Tickets
  const ticketsSheet = workbook.addWorksheet("Tickets");
  ticketsSheet.columns = [
    { header: "Tracking ID", key: "trackingId", width: 18 },
    { header: "Customer", key: "customer", width: 26 },
    { header: "Contract", key: "contract", width: 18 },
    { header: "Title", key: "title", width: 38 },
    { header: "Status", key: "status", width: 16 },
    { header: "Priority", key: "priority", width: 12 },
    { header: "Category", key: "category", width: 18 },
    { header: "Assigned To (PIC)", key: "agent", width: 20 },
    { header: "Pelapor", key: "reporter", width: 22 },
    { header: "Mandays Type", key: "mandaysCategory", width: 15 },
    { header: "Mandays (MD)", key: "mandays", width: 14 },
    { header: "SLA Target", key: "dueDate", width: 18 },
    { header: "SLA Status", key: "slaStatus", width: 14 },
    { header: "Root Cause", key: "rootCause", width: 35 },
    { header: "Resolution", key: "resolution", width: 35 },
    { header: "Created At", key: "createdAt", width: 18 },
    { header: "Resolved At", key: "resolvedAt", width: 18 },
  ];

  const headerRow = ticketsSheet.getRow(1);
  headerRow.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF0F172A" },
  };
  headerRow.font = { bold: true, color: { argb: "FFFFFFFF" } };

  tickets.forEach((ticket) => {
    const mdValue = calcMandays(ticket);
    const row = ticketsSheet.addRow({
      trackingId: ticket.trackingId,
      customer: ticket.customer?.company || ticket.customer?.name || "-",
      contract: ticket.contract?.contractNumber || "-",
      title: ticket.title,
      status: ticket.status.replace(/_/g, " "),
      priority: ticket.priority,
      category: ticket.category?.name || "N/A",
      agent: ticket.agent?.name || "Unassigned",
      reporter: ticket.reporterName || ticket.user.name,
      mandaysCategory: ticket.mandaysSpent ? ticket.mandaysCategory || "CORRECTIVE" : "-",
      mandays: mdValue,
      dueDate: ticket.dueDate ? formatDate(ticket.dueDate) : "-",
      slaStatus: ticket.slaBreached ? "BREACHED" : "ON TRACK",
      rootCause: ticket.rootCause || "-",
      resolution: ticket.resolution || "-",
      createdAt: formatDate(ticket.createdAt),
      resolvedAt: ticket.resolvedAt ? formatDate(ticket.resolvedAt) : "-",
    });

    const statusCell = row.getCell("status");
    switch (ticket.status) {
      case "NEW":
        statusCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF3498DB" } };
        break;
      case "IN_PROGRESS":
        statusCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF39C12" } };
        break;
      case "RESOLVED":
      case "CLOSED":
      case "CONFIRMED":
        statusCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF27AE60" } };
        break;
      case "ON_HOLD":
      case "REJECTED":
        statusCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE74C3C" } };
        break;
    }

    const slaCell = row.getCell("slaStatus");
    if (ticket.slaBreached) {
      slaCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFEE2E2" } };
      slaCell.font = { bold: true, color: { argb: "FF991B1B" } };
    }
  });

  ticketsSheet.autoFilter = {
    from: "A1",
    to: "Q1",
  };

  ticketsSheet.views = [
    {
      state: "frozen",
      xSplit: 0,
      ySplit: 1,
    },
  ];

  const buffer = await workbook.xlsx.writeBuffer();
  return new Uint8Array(buffer);
}

export async function exportTicketsToCSV(tickets: Ticket[]): Promise<string> {
  const headers = [
    "Tracking ID",
    "Title",
    "Status",
    "Priority",
    "Category",
    "Assigned To",
    "Created By",
    "Created At",
  ];

  const rows = tickets.map((ticket) => [
    ticket.trackingId,
    `"${ticket.title.replace(/"/g, '""')}"`,
    ticket.status.replace(/_/g, " "),
    ticket.priority,
    ticket.category?.name || "N/A",
    ticket.agent?.name || "Unassigned",
    ticket.user.name,
    formatDate(ticket.createdAt),
  ]);

  return [headers.join(","), ...rows.map((row) => row.join(","))].join("\n");
}

function formatDate(date: Date | string): string {
  const d = new Date(date);
  return d.toLocaleDateString("id-ID", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

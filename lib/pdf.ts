import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { Invoice, Profile } from "@/types";
import { formatCurrency, formatDate } from "@/lib/utils";

export function generateInvoicePDF(invoice: Invoice, businessProfile?: Profile | null) {
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const pageWidth = doc.internal.pageSize.getWidth();

  // Primary Brand Color (#4F46E5 - Indigo 600)
  const brandColor: [number, number, number] = [79, 70, 229];
  const darkTextColor: [number, number, number] = [17, 24, 39];
  const grayTextColor: [number, number, number] = [107, 114, 128];

  // Top Header Bar
  doc.setFillColor(...brandColor);
  doc.rect(0, 0, pageWidth, 6, "F");

  // Company Name / Logo text
  doc.setFont("helvetica", "bold");
  doc.setFontSize(22);
  doc.setTextColor(...brandColor);
  const companyName = businessProfile?.business_name || "PayPilot Merchant";
  doc.text(companyName, 14, 22);

  // Invoice Title
  doc.setFont("helvetica", "bold");
  doc.setFontSize(24);
  doc.setTextColor(...darkTextColor);
  doc.text("INVOICE", pageWidth - 14, 22, { align: "right" });

  // Invoice Meta (right-aligned under title)
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(...grayTextColor);
  doc.text(`Invoice Number: ${invoice.invoice_number}`, pageWidth - 14, 30, { align: "right" });
  doc.text(`Issue Date: ${formatDate(invoice.issue_date)}`, pageWidth - 14, 35, { align: "right" });
  doc.text(`Due Date: ${formatDate(invoice.due_date)}`, pageWidth - 14, 40, { align: "right" });
  doc.text(`Status: ${invoice.status.toUpperCase()}`, pageWidth - 14, 45, { align: "right" });

  // Issuer Details (left-aligned under company name)
  let issuerY = 30;
  doc.setFontSize(9);
  doc.setTextColor(...grayTextColor);
  if (businessProfile?.full_name) {
    doc.text(businessProfile.full_name, 14, issuerY);
    issuerY += 5;
  }
  if (businessProfile?.email) {
    doc.text(businessProfile.email, 14, issuerY);
    issuerY += 5;
  }
  if (businessProfile?.phone) {
    doc.text(businessProfile.phone, 14, issuerY);
    issuerY += 5;
  }
  if (businessProfile?.address) {
    doc.text(businessProfile.address, 14, issuerY);
    issuerY += 5;
  }
  if (businessProfile?.tax_id) {
    doc.text(`Tax ID: ${businessProfile.tax_id}`, 14, issuerY);
    issuerY += 5;
  }

  // Bill To Section
  const billToY = Math.max(issuerY + 8, 55);
  doc.setFillColor(243, 244, 246);
  doc.roundedRect(14, billToY, pageWidth - 28, 25, 2, 2, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(...darkTextColor);
  doc.text("BILL TO:", 18, billToY + 6);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(...grayTextColor);
  const clientName = invoice.customer?.name || "Valued Client";
  const clientBusiness = invoice.customer?.business_name ? ` (${invoice.customer.business_name})` : "";
  doc.text(`${clientName}${clientBusiness}`, 18, billToY + 12);
  doc.text(invoice.customer?.email || "", 18, billToY + 17);
  if (invoice.customer?.billing_address) {
    doc.text(invoice.customer.billing_address, 18, billToY + 22);
  }

  // Table of Items
  const tableY = billToY + 32;
  const items = invoice.items || [];
  const tableData = items.map((item, idx) => [
    idx + 1,
    item.description,
    Number(item.quantity).toFixed(2),
    formatCurrency(Number(item.unit_price), invoice.currency),
    formatCurrency(Number(item.total_price), invoice.currency),
  ]);

  autoTable(doc, {
    startY: tableY,
    head: [["#", "Description", "Qty", "Unit Price", "Total"]],
    body: tableData,
    theme: "striped",
    headStyles: {
      fillColor: brandColor,
      textColor: [255, 255, 255],
      fontStyle: "bold",
    },
    styles: {
      font: "helvetica",
      fontSize: 9,
      cellPadding: 3,
    },
    columnStyles: {
      0: { cellWidth: 10, halign: "center" },
      1: { cellWidth: "auto" },
      2: { cellWidth: 20, halign: "right" },
      3: { cellWidth: 28, halign: "right" },
      4: { cellWidth: 30, halign: "right" },
    },
    margin: { left: 14, right: 14 },
  });

  // Calculate totals positioning
  const finalY = (doc as any).lastAutoTable.finalY + 8;
  const totalsX = pageWidth - 70;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(...grayTextColor);

  doc.text("Subtotal:", totalsX, finalY);
  doc.text(formatCurrency(Number(invoice.subtotal), invoice.currency), pageWidth - 14, finalY, { align: "right" });

  let curTotalsY = finalY + 5;

  if (Number(invoice.tax_rate) > 0 || Number(invoice.tax_amount) > 0) {
    doc.text(`Tax (${Number(invoice.tax_rate)}%):`, totalsX, curTotalsY);
    doc.text(formatCurrency(Number(invoice.tax_amount), invoice.currency), pageWidth - 14, curTotalsY, { align: "right" });
    curTotalsY += 5;
  }

  if (Number(invoice.discount_amount) > 0) {
    doc.text("Discount:", totalsX, curTotalsY);
    doc.text(`-${formatCurrency(Number(invoice.discount_amount), invoice.currency)}`, pageWidth - 14, curTotalsY, { align: "right" });
    curTotalsY += 5;
  }

  // Final Total Banner
  doc.setFillColor(...brandColor);
  doc.roundedRect(totalsX - 4, curTotalsY, pageWidth - totalsX - 10, 8, 1, 1, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(255, 255, 255);
  doc.text("TOTAL DUE:", totalsX, curTotalsY + 5.5);
  doc.text(formatCurrency(Number(invoice.total_amount), invoice.currency), pageWidth - 14, curTotalsY + 5.5, { align: "right" });

  // Notes & Terms (on left side)
  if (invoice.notes || invoice.terms) {
    let notesY = finalY;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor(...darkTextColor);

    if (invoice.notes) {
      doc.text("Notes:", 14, notesY);
      doc.setFont("helvetica", "normal");
      doc.setTextColor(...grayTextColor);
      const splitNotes = doc.splitTextToSize(invoice.notes, totalsX - 25);
      doc.text(splitNotes, 14, notesY + 5);
      notesY += 6 + splitNotes.length * 4;
    }

    if (invoice.terms) {
      doc.setFont("helvetica", "bold");
      doc.setTextColor(...darkTextColor);
      doc.text("Terms & Conditions:", 14, notesY);
      doc.setFont("helvetica", "normal");
      doc.setTextColor(...grayTextColor);
      const splitTerms = doc.splitTextToSize(invoice.terms, totalsX - 25);
      doc.text(splitTerms, 14, notesY + 5);
    }
  }

  // Footer
  const pageHeight = doc.internal.pageSize.getHeight();
  doc.setFontSize(8);
  doc.setTextColor(156, 163, 175);
  doc.text(
    `Thank you for your business! Generated securely via PayPilot AI.`,
    pageWidth / 2,
    pageHeight - 8,
    { align: "center" }
  );

  return doc;
}

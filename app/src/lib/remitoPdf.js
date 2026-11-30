// Remito en PDF para mandarle al cliente por WhatsApp desde la tablet (o el celular) del vendedor.
// Se comparte con el menú nativo de Android/iOS (Web Share API). Si el navegador no puede compartir
// archivos, se descarga el PDF y se abre el chat del cliente en WhatsApp para adjuntarlo a mano.
// Import estático (no dinámico): así queda en la caché del service worker y anda sin señal.
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import logo from "../assets/logo.jpg";
import { fmt } from "./reglas";

const nro = p => "R-" + String(p.id).padStart(8, "0");

// Número argentino → formato wa.me (549 + característica + número). Otto los carga como 341xxxxxxx.
export function telWhatsApp(tel) {
  let d = String(tel || "").replace(/\D/g, "");
  if (!d) return "";
  if (d.startsWith("549")) return d;
  if (d.startsWith("54")) return "549" + d.slice(2);
  d = d.replace(/^0/, "");
  return d.length >= 10 ? "549" + d : "";
}

async function imagen(src) {
  const blob = await (await fetch(src)).blob();
  return new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(blob); });
}

export async function remitoPdf(p, c, v) {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  try { doc.addImage(await imagen(logo), "JPEG", 15, 12, 40, 20); } catch { /* sin logo igual sale el remito */ }
  doc.setFont("helvetica", "bold").setFontSize(16).text("REMITO", W - 15, 18, { align: "right" });
  doc.setFont("helvetica", "normal").setFontSize(10)
    .text(`N° ${nro(p)}`, W - 15, 24, { align: "right" })
    .text(`Fecha: ${p.fecha}`, W - 15, 29, { align: "right" })
    .setFontSize(8).text("Documento no válido como factura", W - 15, 34, { align: "right" });

  let y = 44;
  doc.setFontSize(10);
  const dato = (k, val) => { if (!val) return; doc.setFont("helvetica", "bold").text(k, 15, y); doc.setFont("helvetica", "normal").text(String(val), 38, y); y += 5.5; };
  dato("Cliente:", `${c.nombre}${c.codigo ? ` (#${c.codigo})` : ""}`);
  dato("Dirección:", [c.dir, c.localidad].filter(Boolean).join(" "));
  dato("CUIT:", c.cuit);
  dato("Vendedor:", v?.nombre);

  const filas = p.lineas.filter(l => l.cant > 0).map(l => [l.cant, l.nombre, fmt(l.precio), l.pct ? l.pct + "%" : "", fmt(l.total)]);
  const pie = [];
  if (p.descuentoTotal > 0) pie.push(["", "", "", "Descuento", "- " + fmt(p.descuentoTotal)]);
  pie.push(["", "", "", "TOTAL", fmt(p.total)]);
  autoTable(doc, {
    startY: y + 3,
    head: [["Cant.", "Producto", "Precio", "Desc.", "Total"]],
    body: filas,
    foot: pie,
    theme: "grid",
    styles: { fontSize: 9, cellPadding: 2 },
    headStyles: { fillColor: [40, 40, 40] },
    footStyles: { fillColor: [255, 255, 255], textColor: 20, fontStyle: "bold" },
    columnStyles: { 0: { halign: "center", cellWidth: 15 }, 2: { halign: "right" }, 3: { halign: "center", cellWidth: 16 }, 4: { halign: "right" } },
  });
  if (p.obs) doc.setFontSize(9).text(`Obs.: ${p.obs}`, 15, doc.lastAutoTable.finalY + 8, { maxWidth: W - 30 });
  return doc.output("blob");
}

// Devuelve un texto para el toast si hubo que usar el plan B.
export async function enviarRemitoWhatsApp(p, c, v) {
  const nombre = `Remito ${nro(p)} - ${c.nombre}.pdf`.replace(/[\\/:*?"<>|]/g, "");
  const file = new File([await remitoPdf(p, c, v)], nombre, { type: "application/pdf" });
  const texto = `Hola ${c.nombre}, te mandamos el remito de tu pedido #${p.id} de Rincón del Sur. Total: ${fmt(p.total)}.`;
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: nombre, text: texto }); }
    catch (e) { if (e.name !== "AbortError") throw e; }
    return null;
  }
  // Plan B (navegador de escritorio, etc.): baja el PDF y abre el chat.
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file); a.download = nombre; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  const tel = telWhatsApp(c.tel);
  window.open(`https://wa.me/${tel}?text=${encodeURIComponent(texto)}`, "_blank");
  return "Se descargó el PDF: adjuntalo en el chat de WhatsApp.";
}

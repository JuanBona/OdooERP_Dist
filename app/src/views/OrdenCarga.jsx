import { Icon } from "./icons.jsx";
import React, { useState } from "react";
import { useApp } from "../App.jsx";
import { api } from "../api";
import { diaDeCamion, fechaCorta } from "../lib/reglas";

// Orden de carga de un camión (Administración y Gerencia): los clientes del vendedor que van en ese camión
// (por su día de visita) más los que tienen pedido ahí. El lugar queda guardado en el cliente y sirve todas las
// semanas: Depósito ve los pedidos en este orden, y un pedido nuevo cae solo en su lugar.
export default function OrdenCarga() {
  const { db, user, go, params, toast } = useApp();
  const { vendedorId, fecha, titulo } = params;
  const dia = diaDeCamion(fecha);
  const conPedido = new Set(db.pedidos.filter(p => String(p.vendedorId) === vendedorId && p.fechaEntrega === fecha
    && !["anulado", "rechazado"].includes(p.estado)).map(p => p.clienteId));
  const inicial = db.clientes
    .filter(c => (String(c.vendedorId) === vendedorId && c.dia === dia) || conPedido.has(c.id))
    .sort((a, b) => (a.ordenCarga ?? Infinity) - (b.ordenCarga ?? Infinity) || a.nombre.localeCompare(b.nombre, "es"))
    .map(c => c.id);
  const [orden, setOrden] = useState(inicial);
  const [guardando, setGuardando] = useState(false);
  const cambiado = orden.some((id, i) => id !== inicial[i]) || orden.some(id => db.clientes.find(c => c.id === id)?.ordenCarga == null);
  const mover = (i, d) => setOrden(o => { const n = [...o]; [n[i], n[i + d]] = [n[i + d], n[i]]; return n; });
  const ponerEn = (i, pos) => setOrden(o => { const n = [...o]; const [x] = n.splice(i, 1); n.splice(Math.max(0, Math.min(n.length, pos - 1)), 0, x); return n; });
  const guardar = async () => {
    setGuardando(true);
    try { await api.ordenarCamion(user, orden); toast("Orden de carga guardado"); go("pedidos", { volver: true }); }
    catch (e) { toast(e.message); setGuardando(false); }
  };
  return (
    <>
      <button className="btn sm sec" onClick={() => go("pedidos", { volver: true })}><Icon n="atras" s={16} /> Pedidos</button>
      <div style={{ margin: "12px 0" }}>
        <div className="eyebrow">Orden de carga</div>
        <h1>{titulo}</h1>
        <p className="muted">Clientes de los {dia ? dia.toLowerCase() + "s" : "días"} que van en este camión. Ponelos en el orden en que se cargan (1° arriba).
          El orden queda guardado para todas las semanas; los pedidos que lleguen a Depósito se ubican solos en su lugar. Semana del {fechaCorta(fecha)}.</p>
      </div>
      <div className="card">
        {orden.length ? orden.map((id, i) => {
          const c = db.clientes.find(x => x.id === id);
          return (
            <div key={id} className="list-item" style={{ cursor: "default" }}>
              <input type="number" min={1} max={orden.length} value={i + 1} aria-label={`Lugar de ${c.nombre}`} style={{ width: 56, textAlign: "center" }}
                onChange={e => { const v = parseInt(e.target.value, 10); if (v >= 1) ponerEn(i, v); }} />
              <div style={{ flex: 1, minWidth: 0 }}><b>{c.nombre}</b>
                <div className="muted">{c.localidad || c.dir}{c.dia !== dia ? ` · ${c.dia || "sin día"} (movido a este camión)` : ""}{conPedido.has(id) ? " · con pedido" : ""}</div></div>
              <button className="btn sec sm" aria-label="Subir" disabled={i === 0} onClick={() => mover(i, -1)}><Icon n="atras" s={16} style={{ transform: "rotate(90deg)" }} /></button>
              <button className="btn sec sm" aria-label="Bajar" disabled={i === orden.length - 1} onClick={() => mover(i, 1)}><Icon n="atras" s={16} style={{ transform: "rotate(-90deg)" }} /></button>
            </div>
          );
        }) : <div className="empty">Este camión no tiene clientes asignados (vendedor y día de visita).</div>}
      </div>
      {orden.length > 0 && <button className="btn blk" style={{ marginTop: 12 }} disabled={!cambiado || guardando} onClick={guardar}>
        {guardando ? "Guardando…" : cambiado ? "Guardar orden" : "Sin cambios"}</button>}
    </>
  );
}

-- 1) Ventas de mostrador / retiro en depósito.
--    Administración o Gerencia le venden a un cliente sin vendedor y sin día de visita: es una compra en el momento.
--    No va a ningún camión de reparto (queda con fecha de hoy), no aparece en "Sin vendedor" de Pedidos,
--    Depósito la prepara y la entrega, y al entregarla va a la cuenta corriente del cliente como cualquier venta.
--    No genera comisión: la comisión sale del vendedor del cliente al cobrar, y este cliente no tiene.
alter table pedidos add column mostrador boolean not null default false;

create or replace function marcar_mostrador() returns trigger
language plpgsql security definer as $$
declare v_cli clientes;
begin
  select * into v_cli from clientes where id = new.cliente_id;
  if mi_rol() in ('admin','gerencia') and new.vendedor_id is null and v_cli.vendedor_id is null
     and coalesce(v_cli.dia, '') = '' then
    new.mostrador := true;
    new.fecha_entrega := new.fecha;
  end if;
  return new;
end $$;

-- Las que ya se cargaron así y siguen abiertas (ej.: quedaron en un camión bajo "Sin vendedor") pasan a mostrador.
-- Un pedido sin vendedor solo lo pudo cargar Administración o Gerencia (el del vendedor lleva su id).
update pedidos p set mostrador = true, fecha_entrega = p.fecha
  from clientes c
 where c.id = p.cliente_id and p.vendedor_id is null and c.vendedor_id is null and coalesce(c.dia, '') = ''
   and p.estado not in ('entregado','anulado','rechazado');

create trigger pedidos_mostrador before insert on pedidos for each row execute function marcar_mostrador();

-- Depósito puede dar por entregada una venta de mostrador ya preparada (el cliente la retiró).
create or replace function cambiar_estado(p_pedido bigint, p_estado estado_pedido, p_txt text default null)
returns void language plpgsql security definer as $$
declare v pedidos; v_rol rol := mi_rol();
begin
  select * into v from pedidos where id = p_pedido for update;
  if v is null then raise exception 'Pedido no encontrado'; end if;
  if p_estado in ('pendiente','enReparto','entregado','rechazado','anulado') and v_rol not in ('admin','gerencia')
     and not (v_rol = 'deposito' and v.mostrador and v.estado = 'preparado' and p_estado = 'entregado') then
    raise exception 'No tenés permiso para este cambio';
  end if;
  if p_estado in ('preparando','preparado') and v_rol not in ('deposito','admin','gerencia') then raise exception 'Solo depósito'; end if;
  if v.estado = 'porAutorizar' and p_estado = 'pendiente'
     and (v.desc_total_estado = 'pendiente'
          or exists (select 1 from pedido_lineas l where l.pedido_id = p_pedido and (l.precio_estado = 'pendiente' or l.desc_estado = 'pendiente'))) then
    raise exception 'Resolvé los cambios de precio o descuento antes de autorizar el pedido';
  end if;
  if p_estado in ('anulado','rechazado') then
    update productos p set stock = p.stock + l.cant from pedido_lineas l where l.pedido_id = p_pedido and l.producto_id = p.id;
  end if;
  if p_estado = 'entregado' then
    update clientes set saldo = saldo - v.total where id = v.cliente_id;
  end if;
  update pedidos set estado = p_estado,
    salio = case when p_estado = 'enReparto' then current_date else salio end,
    historial = historial || jsonb_build_object('fecha', now(), 'usuario', mi_nombre(), 'txt', coalesce(p_txt, p_estado::text))
  where id = p_pedido;
end $$;

-- 2) Orden de carga por camión.
--    Cada cliente tiene un día de visita y un vendedor, o sea un único camión: su lugar en ese camión se guarda
--    en el cliente y sirve todas las semanas. Depósito ve los pedidos en ese orden; los clientes sin lugar van al final.
alter table clientes add column orden_carga int;

-- Guarda el orden de un camión: p_clientes en el orden deseado (1°, 2°, 3°, ...).
create or replace function ordenar_camion(p_clientes bigint[]) returns void
language plpgsql security definer as $$
begin
  if mi_rol() not in ('admin','gerencia') then raise exception 'Solo Administración o Gerencia ordenan los camiones'; end if;
  update clientes c set orden_carga = o.pos
    from unnest(p_clientes) with ordinality as o(id, pos)
   where c.id = o.id and c.orden_carga is distinct from o.pos::int;
end $$;

revoke execute on function ordenar_camion(bigint[]) from public, anon;
grant execute on function ordenar_camion(bigint[]) to authenticated;
revoke execute on function marcar_mostrador() from public, anon, authenticated;

-- Seguridad: nadie sin sesión puede leer tablas ni llamar funciones.
-- Antes: anon leía `clientes` (la política dejaba pasar vendedor_id is null cuando mi_rol() es null)
-- y podía ejecutar cerrar_reparto() y otras funciones security definer.

revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke execute on all functions in schema public from anon, public;
grant execute on all functions in schema public to authenticated;

alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke execute on functions from anon, public;
alter default privileges in schema public grant execute on functions to authenticated;

-- Funciones internas (cron / triggers / llamadas desde otras funciones): ni siquiera usuarios logueados.
revoke execute on function cerrar_reparto() from authenticated;
revoke execute on function recalcular_total_pedido(bigint) from authenticated;
revoke execute on function auditar() from authenticated;
revoke execute on function cliente_codigo() from authenticated;

drop policy "ver clientes" on clientes;
create policy "ver clientes" on clientes for select to authenticated using (
  mi_rol() <> 'vendedor' or vendedor_id = auth.uid() or vendedor_id is null);

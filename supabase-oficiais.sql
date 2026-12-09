-- =====================================================================
-- CPR-L | Relatório de serviço — cadastro de oficiais e link de acesso
-- Usa as estruturas que já existem no projeto: public.usuarios,
-- public.e_admin(), privado.erro() e privado.salvar().
-- Pode rodar de novo sem perder dados.
-- =====================================================================

-- 1) Link de acesso individual de cada oficial (não é lido diretamente pelo site:
--    a tabela usuarios não tem permissão de SELECT para anon/authenticated).
alter table public.usuarios add column if not exists token_acesso text;
update public.usuarios set token_acesso = replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
 where token_acesso is null;
alter table public.usuarios alter column token_acesso set default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
alter table public.usuarios alter column token_acesso set not null;
create unique index if not exists usuarios_token_acesso_key on public.usuarios (token_acesso);
create index if not exists relatorios_usuario_id_idx on public.relatorios (usuario_id);

create or replace function privado.usuario_json(u public.usuarios)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', u.id, 'posto', u.posto, 'nome', u.nome, 'matricula', u.matricula,
    'email', u.email, 'telefone', u.telefone, 'papel', u.papel, 'ativo', u.ativo,
    'token', u.token_acesso, 'atualizado_em', u.atualizado_em,
    'relatorios', (select count(*) from public.relatorios r where r.usuario_id = u.id))
$$;

-- 2) Público: o oficial abre o link e o formulário se preenche.
create or replace function public.ler_acesso_oficial(p_token text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare u public.usuarios;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    perform privado.erro('Link de acesso inválido. Peça um novo link ao gestor.');
  end if;
  select * into u from public.usuarios where token_acesso = p_token and ativo;
  if not found then perform privado.erro('Link de acesso inválido ou desativado. Peça um novo link ao gestor.'); end if;
  return jsonb_build_object('id', u.id, 'posto', u.posto, 'nome', u.nome, 'matricula', u.matricula);
end $$;

-- 3) Gestor: listar oficiais.
create or replace function public.admin_listar_oficiais()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.e_admin() then perform privado.erro('Acesso administrativo não autorizado.'); end if;
  return coalesce((select jsonb_agg(privado.usuario_json(u)
      order by u.ativo desc, array_position(array['Maj PM','Cap PM','Ten PM','Asp Of PM'], u.posto), u.nome)
    from public.usuarios u), '[]'::jsonb);
end $$;

-- 4) Gestor: cadastrar (sem id) ou editar (com id).
create or replace function public.admin_salvar_oficial(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_id    uuid;
  v_posto text := btrim(coalesce(p ->> 'posto', ''));
  v_nome  text := regexp_replace(btrim(coalesce(p ->> 'nome', '')), '\s+', ' ', 'g');
  v_mat   text := regexp_replace(coalesce(p ->> 'matricula', ''), '[^0-9]', '', 'g');
  v_email text := lower(btrim(coalesce(p ->> 'email', '')));
  v_tel   text := regexp_replace(coalesce(p ->> 'telefone', ''), '[^0-9]', '', 'g');
  v_papel text := coalesce(nullif(p ->> 'papel', ''), 'coordenador');
  v_autor text := lower(coalesce(auth.jwt() ->> 'email', ''));
  u public.usuarios;
begin
  if not public.e_admin() then perform privado.erro('Acesso administrativo não autorizado.'); end if;
  begin v_id := nullif(p ->> 'id', '')::uuid; exception when others then perform privado.erro('Oficial não encontrado.'); end;
  if length(v_tel) in (12, 13) and v_tel like '55%' then v_tel := substr(v_tel, 3); end if;
  if v_posto not in ('Maj PM','Cap PM','Ten PM','Asp Of PM') then perform privado.erro('Selecione o posto.'); end if;
  if length(v_nome) < 3 or length(v_nome) > 120 then perform privado.erro('Informe o nome completo.'); end if;
  if v_mat !~ '^\d{1,15}$' then perform privado.erro('Informe a matrícula (apenas números).'); end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then perform privado.erro('Informe um e-mail válido.'); end if;
  if v_tel !~ '^\d{10,11}$' then perform privado.erro('Telefone inválido. Use DDD + número, por exemplo 71999998888.'); end if;
  if v_papel not in ('coordenador','gestor') then perform privado.erro('Papel inválido.'); end if;
  if v_id is not null and v_papel <> 'gestor' and v_email = v_autor then
    if exists (select 1 from public.usuarios x where x.id = v_id and x.papel = 'gestor')
       and not exists (select 1 from public.admins a where a.email = v_autor) then
      perform privado.erro('Você não pode retirar o seu próprio papel de gestor.');
    end if;
  end if;
  begin
    if v_id is null then
      insert into public.usuarios (posto, nome, matricula, email, telefone, papel, criado_por)
      values (v_posto, v_nome, v_mat, v_email, v_tel, v_papel, v_autor) returning * into u;
    else
      update public.usuarios set posto = v_posto, nome = v_nome, matricula = v_mat, email = v_email,
             telefone = v_tel, papel = v_papel, atualizado_em = now()
       where id = v_id returning * into u;
      if not found then perform privado.erro('Oficial não encontrado.'); end if;
    end if;
  exception when unique_violation then
    if exists (select 1 from public.usuarios x where x.matricula = v_mat and x.id is distinct from v_id) then
      perform privado.erro('Já existe um oficial cadastrado com a matrícula ' || v_mat || '.');
    end if;
    perform privado.erro('Já existe um oficial cadastrado com o e-mail ' || v_email || '.');
  end;
  return privado.usuario_json(u);
end $$;

-- 5) Gestor: ativar / desativar (o link de um oficial desativado para de funcionar).
create or replace function public.admin_status_oficial(p_id uuid, p_ativo boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare u public.usuarios;
begin
  if not public.e_admin() then perform privado.erro('Acesso administrativo não autorizado.'); end if;
  if not coalesce(p_ativo, false) and exists (select 1 from public.usuarios x where x.id = p_id
       and x.email = lower(coalesce(auth.jwt() ->> 'email', '')) and x.papel = 'gestor') then
    perform privado.erro('Você não pode desativar o seu próprio cadastro.');
  end if;
  update public.usuarios set ativo = coalesce(p_ativo, false), atualizado_em = now() where id = p_id returning * into u;
  if not found then perform privado.erro('Oficial não encontrado.'); end if;
  return privado.usuario_json(u);
end $$;

-- 6) Gestor: gerar novo link (o anterior deixa de funcionar).
create or replace function public.admin_novo_link_oficial(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare u public.usuarios;
begin
  if not public.e_admin() then perform privado.erro('Acesso administrativo não autorizado.'); end if;
  update public.usuarios set token_acesso = replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
         atualizado_em = now() where id = p_id returning * into u;
  if not found then perform privado.erro('Oficial não encontrado.'); end if;
  return privado.usuario_json(u);
end $$;

-- 7) Envio do relatório: igual ao anterior; se vier pelo link de acesso de um oficial
--    ativo, o relatório fica vinculado ao cadastro dele (relatorios.usuario_id).
create or replace function public.salvar_relatorio(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r jsonb; v_usuario uuid;
begin
  r := privado.salvar(p, null);
  if coalesce(p ->> 'acesso', '') ~ '^[0-9a-f]{64}$' then
    select u.id into v_usuario from public.usuarios u where u.token_acesso = p ->> 'acesso' and u.ativo;
    if v_usuario is not null then
      update public.relatorios set usuario_id = v_usuario where id = (r ->> 'id')::uuid and usuario_id is null;
    end if;
  end if;
  return r;
end $$;

-- 8) Permissões.
revoke execute on function privado.usuario_json(public.usuarios) from public, anon, authenticated;
revoke execute on function public.ler_acesso_oficial(text) from public;
revoke execute on function public.admin_listar_oficiais() from public, anon;
revoke execute on function public.admin_salvar_oficial(jsonb) from public, anon;
revoke execute on function public.admin_status_oficial(uuid, boolean) from public, anon;
revoke execute on function public.admin_novo_link_oficial(uuid) from public, anon;
revoke execute on function public.salvar_relatorio(jsonb) from public;
grant execute on function public.ler_acesso_oficial(text) to anon, authenticated;
grant execute on function public.admin_listar_oficiais() to authenticated;
grant execute on function public.admin_salvar_oficial(jsonb) to authenticated;
grant execute on function public.admin_status_oficial(uuid, boolean) to authenticated;
grant execute on function public.admin_novo_link_oficial(uuid) to authenticated;
grant execute on function public.salvar_relatorio(jsonb) to anon, authenticated;

notify pgrst, 'reload schema';

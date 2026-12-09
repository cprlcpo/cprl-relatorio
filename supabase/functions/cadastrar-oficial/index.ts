// CPR-L | Cadastro de oficial com conta de login (e-mail + senha).
// Só gestores (public.e_admin()) podem usar. A chave secreta fica no servidor.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const fail = (message: string, status = 400) => json({ code: "P0001", message }, status);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return fail("Método não permitido.", 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const authHeader = req.headers.get("Authorization") ?? "";
  const asUser = createClient(url, anon, { global: { headers: { Authorization: authHeader } }, auth: { persistSession: false } });
  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });

  const { data: isAdmin, error: adminErr } = await asUser.rpc("e_admin");
  if (adminErr || isAdmin !== true) return fail("Acesso administrativo não autorizado.", 403);

  let p: Record<string, unknown>;
  try { p = await req.json(); } catch { return fail("Dados inválidos."); }
  const senha = typeof p.senha === "string" ? p.senha : "";
  const novo = !p.id;
  if (novo && !senha) return fail("Defina a senha de acesso do oficial.");
  if (senha && (senha.length < 8 || senha.length > 72)) return fail("A senha deve ter de 8 a 72 caracteres.");
  delete p.senha;

  // 1) Grava/valida o cadastro com as regras do banco (como o gestor logado).
  const { data: oficial, error: saveErr } = await asUser.rpc("admin_salvar_oficial", { p });
  if (saveErr) return fail(saveErr.message || "Não foi possível salvar o cadastro.");

  // 2) Cria ou atualiza a conta de login.
  const email = String(oficial.email);
  let authId: string | null = oficial.user_id ?? null;
  try {
    if (authId) {
      const upd: Record<string, unknown> = { email, email_confirm: true };
      if (senha) upd.password = senha;
      const { error } = await admin.auth.admin.updateUserById(authId, upd);
      if (error) throw error;
    } else if (senha) {
      const { data, error } = await admin.auth.admin.createUser({ email, password: senha, email_confirm: true });
      if (data?.user) authId = data.user.id;
      else if (error && /already|registered|exists/i.test(error.message)) {
        const { data: found, error: linkErr } = await admin.rpc("svc_vincular_login", { p_usuario: oficial.id });
        if (linkErr) throw linkErr;
        authId = found;
        if (authId) {
          const { error: pwErr } = await admin.auth.admin.updateUserById(authId, { password: senha, email_confirm: true });
          if (pwErr) throw pwErr;
        }
      } else if (error) throw error;
    }
    if (authId && !oficial.user_id) {
      const { error } = await admin.rpc("svc_vincular_login", { p_usuario: oficial.id, p_auth_id: authId });
      if (error) throw error;
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return json({ ...oficial, tem_login: !!oficial.user_id, aviso: "Cadastro salvo, mas a conta de login não foi criada/atualizada: " + msg }, 200);
  }
  return json({ ...oficial, user_id: authId, tem_login: !!authId });
});

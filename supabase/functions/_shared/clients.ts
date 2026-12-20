import { createClient } from 'npm:@supabase/supabase-js@2'

function readKeySet(name: string) {
  const raw = Deno.env.get(name)
  return raw ? JSON.parse(raw) as Record<string, string> : {}
}

export function createAdminClient() {
  const url = Deno.env.get('SUPABASE_URL')
  const secretKeys = readKeySet('SUPABASE_SECRET_KEYS')
  const key =
    secretKeys.default ||
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ||
    Deno.env.get('SUPABASE_SECRET_KEY')

  if (!url || !key) {
    throw new Error('Faltan las credenciales privadas de Supabase para la función.')
  }

  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

export function createUserClient(authorization: string) {
  const url = Deno.env.get('SUPABASE_URL')
  const publishableKeys = readKeySet('SUPABASE_PUBLISHABLE_KEYS')
  const key =
    publishableKeys.default ||
    Deno.env.get('SUPABASE_ANON_KEY') ||
    Deno.env.get('SUPABASE_PUBLISHABLE_KEY')

  if (!url || !key) {
    throw new Error('Faltan las credenciales públicas de Supabase para la función.')
  }

  return createClient(url, key, {
    global: { headers: { Authorization: authorization } },
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

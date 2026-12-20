import { createAdminClient } from '../_shared/clients.ts'
import { corsHeaders, jsonResponse } from '../_shared/http.ts'

const maxRecentRequests = 3
const expectedTurnstileAction = 'teacher_access_request'

type TurnstileVerification = {
  success?: boolean
  action?: string
  hostname?: string
  'error-codes'?: string[]
}

function isEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length <= 254
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Método no permitido.' }, 405)
  }

  const secret = Deno.env.get('TURNSTILE_SECRET')?.trim()
  const expectedHostnames = new Set(
    (Deno.env.get('TURNSTILE_HOSTNAMES') || '')
      .split(',')
      .map((hostname) => hostname.trim().toLowerCase())
      .filter(Boolean)
  )
  if (!secret || expectedHostnames.size === 0) {
    console.error('[PANGEA] Falta configurar Turnstile en los secretos de Edge Functions.')
    return jsonResponse({ error: 'El CAPTCHA no está configurado todavía.' }, 503)
  }

  try {
    const contentLength = Number(request.headers.get('content-length') || 0)
    if (contentLength > 20_000) {
      return jsonResponse({ error: 'La solicitud es demasiado grande.' }, 413)
    }

    let body: Record<string, unknown>
    try {
      const parsed = await request.json()
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return jsonResponse({ error: 'La solicitud no tiene un formato válido.' }, 400)
      }
      body = parsed as Record<string, unknown>
    } catch {
      return jsonResponse({ error: 'La solicitud no tiene un formato válido.' }, 400)
    }
    if (body.mode !== 'submit') {
      return jsonResponse({ error: 'Ruta no encontrada.' }, 404)
    }

    const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : ''
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
    const password = typeof body.password === 'string' ? body.password : ''
    const turnstileToken =
      typeof body.turnstileToken === 'string' ? body.turnstileToken : ''
    if (fullName.length < 2 || fullName.length > 120 || !isEmail(email)) {
      return jsonResponse({ error: 'Escribe un nombre y un correo válidos.' }, 400)
    }
    if (password.length < 12 || password.length > 128) {
      return jsonResponse({ error: 'La contraseña debe tener entre 12 y 128 caracteres.' }, 400)
    }
    if (!turnstileToken || turnstileToken.length > 2_048) {
      return jsonResponse({ error: 'Completa Turnstile para enviar la solicitud.' }, 400)
    }

    let verification: TurnstileVerification
    try {
      const response = await fetch(
        'https://challenges.cloudflare.com/turnstile/v0/siteverify',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          signal: AbortSignal.timeout(10_000),
          body: new URLSearchParams({ secret, response: turnstileToken }),
        }
      )
      if (!response.ok) {
        throw new Error(`Turnstile siteverify respondió ${response.status}.`)
      }
      const result: unknown = await response.json()
      if (!result || typeof result !== 'object' || Array.isArray(result)) {
        throw new Error('Turnstile siteverify devolvió una respuesta inválida.')
      }
      verification = result as TurnstileVerification
    } catch (error) {
      console.error('[PANGEA] No se pudo contactar a Turnstile.', {
        message: error instanceof Error ? error.message : 'Error desconocido.',
      })
      return jsonResponse({ error: 'No se pudo validar Turnstile. Inténtalo otra vez.' }, 502)
    }

    const verifiedHostname =
      typeof verification.hostname === 'string' ? verification.hostname.toLowerCase() : ''
    if (
      verification.success !== true ||
      verification.action !== expectedTurnstileAction ||
      !expectedHostnames.has(verifiedHostname)
    ) {
      console.warn('[PANGEA] Turnstile rechazó la solicitud.', {
        actionMatches: verification.action === expectedTurnstileAction,
        hostnameAllowed: expectedHostnames.has(verifiedHostname),
      })
      return jsonResponse({ error: 'Turnstile no pudo validar la solicitud. Inténtalo otra vez.' }, 400)
    }

    const admin = createAdminClient()
    const { data: bootstrapAccount, error: bootstrapError } = await admin
      .from('bootstrap_accounts')
      .select('email')
      .eq('email', email)
      .maybeSingle()
    if (bootstrapError) throw bootstrapError
    if (bootstrapAccount) {
      return jsonResponse({ error: 'Ese correo está reservado para una cuenta inicial.' }, 409)
    }

    const { data: existingProfile, error: profileError } = await admin
      .from('user_profiles')
      .select('user_id')
      .eq('email', email)
      .maybeSingle()
    if (profileError) throw profileError
    if (existingProfile) {
      return jsonResponse({ error: 'Ya existe una cuenta asociada a ese correo.' }, 409)
    }

    const now = new Date().toISOString()
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
    const { data: recentRequests, error: rateError } = await admin
      .from('teacher_access_requests')
      .select('id')
      .eq('email', email)
      .gte('requested_at', since)
      .limit(maxRecentRequests)
    if (rateError) throw rateError
    if ((recentRequests || []).length >= maxRecentRequests) {
      return jsonResponse({ error: 'Ya se alcanzó el límite diario de solicitudes para este correo.' }, 429)
    }

    const { data: createdAccount, error: createError } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    })
    if (createError) {
      if (createError.code === 'user_already_exists' || createError.code === 'email_exists') {
        return jsonResponse({ error: 'Ya existe una cuenta asociada a ese correo.' }, 409)
      }
      throw createError
    }
    if (!createdAccount.user) {
      return jsonResponse({ error: 'Supabase no devolvió la cuenta creada.' }, 502)
    }

    const { error: insertError } = await admin.from('teacher_access_requests').insert({
      user_id: createdAccount.user.id,
      full_name: fullName,
      email,
    })
    if (insertError) {
      const { error: cleanupError } = await admin.auth.admin.deleteUser(createdAccount.user.id)
      if (cleanupError) {
        console.error('[PANGEA] No se pudo revertir una cuenta sin solicitud docente.', {
          code: cleanupError.code,
        })
        return jsonResponse({
          error: 'No se completó el registro. Contacta al administrador antes de volver a intentarlo.',
        }, 500)
      }
    }
    if (insertError?.code === '23505') {
      return jsonResponse({ error: 'Ya existe una solicitud pendiente para este correo.' }, 409)
    }
    if (insertError) throw insertError

    return jsonResponse({ ok: true })
  } catch (error) {
    const code = error && typeof error === 'object' && 'code' in error
      ? String(error.code)
      : 'unknown'
    console.error('[PANGEA] Error al procesar solicitud de acceso.', code)
    return jsonResponse({ error: 'No se pudo enviar la solicitud. Inténtalo más tarde.' }, 500)
  }
})

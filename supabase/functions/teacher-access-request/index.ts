import { createChallenge, randomInt, verifySolution } from 'npm:altcha-lib@2.10.0'
import { deriveKey } from 'npm:altcha-lib@2.10.0/algorithms/web/pbkdf2'
import { createAdminClient } from '../_shared/clients.ts'
import { corsHeaders, jsonResponse } from '../_shared/http.ts'

const challengeLifetimeMs = 10 * 60 * 1000
const maxRecentRequests = 3

function decodePayload(encoded: string) {
  const normalized = encoded.replace(/-/g, '+').replace(/_/g, '/')
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=')
  const binary = atob(padded)
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0))
  return JSON.parse(new TextDecoder().decode(bytes))
}

function isEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length <= 254
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  const secret = Deno.env.get('ALTCHA_HMAC_SECRET')
  if (!secret) {
    console.error('[PANGEA] Falta configurar ALTCHA_HMAC_SECRET en Edge Function Secrets.')
    return jsonResponse({ error: 'El CAPTCHA no está configurado todavía.' }, 503)
  }

  try {
    const admin = createAdminClient()
    const url = new URL(request.url)
    const mode = url.searchParams.get('mode')

    if (request.method === 'GET' && mode === 'challenge') {
      const challengeId = crypto.randomUUID()
      const expiresAt = new Date(Date.now() + challengeLifetimeMs)
      const challenge = await createChallenge({
        algorithm: 'PBKDF2/SHA-256',
        cost: 5_000,
        counter: randomInt(1_000, 2_500),
        data: { challengeId, purpose: 'teacher-access-request' },
        deriveKey,
        expiresAt,
        hmacSignatureSecret: secret,
      })

      const { error } = await admin.from('access_captcha_challenges').insert({
        challenge_id: challengeId,
        expires_at: expiresAt.toISOString(),
      })
      if (error) throw error

      const { error: cleanupError } = await admin
        .from('access_captcha_challenges')
        .delete()
        .lt('expires_at', new Date().toISOString())
      if (cleanupError) throw cleanupError

      return jsonResponse(challenge)
    }

    if (request.method !== 'POST') {
      return jsonResponse({ error: 'Ruta no encontrada.' }, 404)
    }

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
    if (mode !== 'submit' && body.mode !== 'submit') {
      return jsonResponse({ error: 'Ruta no encontrada.' }, 404)
    }

    const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : ''
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
    const altcha = typeof body.altcha === 'string' ? body.altcha : ''
    if (fullName.length < 2 || fullName.length > 120 || !isEmail(email)) {
      return jsonResponse({ error: 'Escribe un nombre y un correo válidos.' }, 400)
    }
    if (!altcha || altcha.length > 16_000) {
      return jsonResponse({ error: 'Completa el CAPTCHA para enviar la solicitud.' }, 400)
    }

    let payload: ReturnType<typeof decodePayload>
    try {
      payload = decodePayload(altcha)
    } catch {
      return jsonResponse({ error: 'El CAPTCHA enviado no es válido.' }, 400)
    }

    const challengeId = payload?.challenge?.parameters?.data?.challengeId
    const purpose = payload?.challenge?.parameters?.data?.purpose
    if (typeof challengeId !== 'string' || purpose !== 'teacher-access-request') {
      return jsonResponse({ error: 'El CAPTCHA enviado no es válido.' }, 400)
    }

    const verification = await verifySolution({
      challenge: payload.challenge,
      deriveKey,
      hmacSignatureSecret: secret,
      solution: payload.solution,
    })
    if (!verification.verified) {
      return jsonResponse({ error: 'No se pudo verificar el CAPTCHA. Inténtalo otra vez.' }, 400)
    }

    const now = new Date().toISOString()
    const { data: consumed, error: consumeError } = await admin
      .from('access_captcha_challenges')
      .update({ consumed_at: now })
      .eq('challenge_id', challengeId)
      .is('consumed_at', null)
      .gt('expires_at', now)
      .select('challenge_id')
      .maybeSingle()
    if (consumeError) throw consumeError
    if (!consumed) {
      return jsonResponse({ error: 'El CAPTCHA expiró o ya fue utilizado. Recarga e inténtalo otra vez.' }, 400)
    }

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

    const { error: insertError } = await admin.from('teacher_access_requests').insert({
      full_name: fullName,
      email,
    })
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

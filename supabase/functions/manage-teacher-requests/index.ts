import { createAdminClient, createUserClient } from '../_shared/clients.ts'
import { corsHeaders, jsonResponse } from '../_shared/http.ts'

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Método no permitido.' }, 405)
  }

  const authorization = request.headers.get('Authorization')
  if (!authorization?.startsWith('Bearer ')) {
    return jsonResponse({ error: 'Inicia sesión como superusuario.' }, 401)
  }

  try {
    const userClient = createUserClient(authorization)
    const token = authorization.slice('Bearer '.length)
    const { data: authData, error: authError } = await userClient.auth.getUser(token)
    if (authError || !authData.user) {
      return jsonResponse({ error: 'La sesión no es válida. Inicia sesión de nuevo.' }, 401)
    }

    const admin = createAdminClient()
    const { data: profile, error: profileError } = await admin
      .from('user_profiles')
      .select('role')
      .eq('user_id', authData.user.id)
      .maybeSingle()
    if (profileError) throw profileError
    if (profile?.role !== 'superadmin') {
      return jsonResponse({ error: 'Solo el superusuario puede administrar solicitudes.' }, 403)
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
    if (body.action === 'list') {
      const { data: requests, error: requestListError } = await admin
        .from('teacher_access_requests')
        .select('id, full_name, email, requested_at')
        .eq('status', 'pending')
        .order('requested_at', { ascending: true })
      if (requestListError) throw requestListError
      const { data: users, error: userListError } = await admin
        .from('user_profiles')
        .select('user_id, full_name, email, role, created_at')
        .in('role', ['teacher', 'superadmin'])
        .order('full_name', { ascending: true })
      if (userListError) throw userListError
      return jsonResponse({ requests, users })
    }

    const action = typeof body.action === 'string' ? body.action : ''
    const requestId = typeof body.id === 'string' ? body.id : ''
    if (!['approve', 'reject'].includes(action) || !isUuid(requestId)) {
      return jsonResponse({ error: 'La acción o solicitud no es válida.' }, 400)
    }

    const { data: accessRequest, error: requestError } = await admin
      .from('teacher_access_requests')
      .select('id, user_id, full_name, email, status')
      .eq('id', requestId)
      .maybeSingle()
    if (requestError) throw requestError
    if (!accessRequest || accessRequest.status !== 'pending') {
      return jsonResponse({ error: 'La solicitud ya fue atendida o no existe.' }, 404)
    }

    const now = new Date().toISOString()
    if (action === 'reject') {
      const { data: rejectedRequest, error } = await admin
        .from('teacher_access_requests')
        .update({
          status: 'rejected',
          handled_at: now,
          handled_by: authData.user.id,
        })
        .eq('id', accessRequest.id)
        .eq('status', 'pending')
        .select('id')
        .maybeSingle()
      if (error) throw error
      if (!rejectedRequest) {
        return jsonResponse({ error: 'La solicitud ya fue atendida.' }, 409)
      }
      if (accessRequest.user_id) {
        const { error: deleteError } = await admin.auth.admin.deleteUser(accessRequest.user_id)
        if (deleteError) {
          console.error('[PANGEA] No se pudo eliminar la cuenta docente rechazada.', {
            code: deleteError.code,
          })
          return jsonResponse({
            error: 'La solicitud fue rechazada, pero no se pudo eliminar su cuenta pendiente. Contacta al administrador.',
          }, 500)
        }
      }
      return jsonResponse({ ok: true })
    }

    if (!accessRequest.user_id) {
      return jsonResponse({
        error: 'Esta solicitud antigua no tiene una cuenta asociada. Recházala y pide al docente que se registre de nuevo.',
      }, 409)
    }

    const { data: bootstrapAccount, error: bootstrapError } = await admin
      .from('bootstrap_accounts')
      .select('email')
      .eq('email', accessRequest.email)
      .maybeSingle()
    if (bootstrapError) throw bootstrapError
    if (bootstrapAccount) {
      return jsonResponse({ error: 'Ese correo está reservado para una cuenta inicial.' }, 409)
    }

    const { data: pendingProfile, error: pendingProfileError } = await admin
      .from('user_profiles')
      .select('user_id')
      .eq('user_id', accessRequest.user_id)
      .eq('role', 'pending')
      .maybeSingle()
    if (pendingProfileError) throw pendingProfileError
    if (!pendingProfile) {
      return jsonResponse({ error: 'La cuenta pendiente no existe o ya fue aprobada.' }, 409)
    }

    const { data: approvedProfile, error: roleError } = await admin.from('user_profiles')
      .update({
        role: 'teacher',
        approved_at: now,
        approved_by: authData.user.id,
      })
      .eq('user_id', accessRequest.user_id)
      .eq('role', 'pending')
      .select('user_id')
      .maybeSingle()
    if (roleError) throw roleError
    if (!approvedProfile) {
      return jsonResponse({ error: 'La cuenta ya no está pendiente de aprobación.' }, 409)
    }

    const { data: updatedRequest, error: updateError } = await admin
      .from('teacher_access_requests')
      .update({
        status: 'approved',
        handled_at: now,
        handled_by: authData.user.id,
      })
      .eq('id', accessRequest.id)
      .eq('status', 'pending')
      .select('id')
      .maybeSingle()
    if (updateError || !updatedRequest) {
      const { error: downgradeError } = await admin
        .from('user_profiles')
        .update({ role: 'pending', approved_at: null, approved_by: null })
        .eq('user_id', accessRequest.user_id)
      if (downgradeError) {
        console.error('[PANGEA] No se pudo revertir la aprobación incompleta.', {
          code: downgradeError.code,
        })
      }
      if (updateError) throw updateError
      return jsonResponse({ error: 'La solicitud ya fue atendida.' }, 409)
    }

    return jsonResponse({ ok: true })
  } catch (error) {
    const code = error && typeof error === 'object' && 'code' in error
      ? String(error.code)
      : 'unknown'
    console.error('[PANGEA] Error al administrar solicitudes docentes.', code)
    return jsonResponse({ error: 'No se pudo administrar la solicitud. Inténtalo de nuevo.' }, 500)
  }
})

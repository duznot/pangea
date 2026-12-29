import { createAdminClient, createUserClient } from '../_shared/clients.ts'
import { corsHeaders, jsonResponse } from '../_shared/http.ts'

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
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
        .in('role', ['pending', 'teacher', 'superadmin'])
        .order('full_name', { ascending: true })
      if (userListError) throw userListError
      return jsonResponse({ requests, users, currentUserId: authData.user.id })
    }

    const now = new Date().toISOString()

    if (body.action === 'create_user') {
      const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : ''
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
      const password = typeof body.password === 'string' ? body.password : ''
      const role = body.role === 'superadmin' ? 'superadmin' : 'teacher'

      if (fullName.length < 2 || fullName.length > 120 || !isEmail(email)) {
        return jsonResponse({ error: 'Escribe un nombre y un correo válidos.' }, 400)
      }
      if (password.length < 12 || password.length > 128) {
        return jsonResponse({ error: 'La contraseña debe tener entre 12 y 128 caracteres.' }, 400)
      }

      const { data: existingProfile, error: existingError } = await admin
        .from('user_profiles')
        .select('user_id')
        .eq('email', email)
        .maybeSingle()
      if (existingError) throw existingError
      if (existingProfile) {
        return jsonResponse({ error: 'Ya existe una cuenta asociada a ese correo.' }, 409)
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

      const { error: upsertError } = await admin.from('user_profiles').upsert(
        {
          user_id: createdAccount.user.id,
          email,
          full_name: fullName,
          role,
          approved_at: now,
          approved_by: authData.user.id,
        },
        { onConflict: 'user_id' }
      )
      if (upsertError) {
        await admin.auth.admin.deleteUser(createdAccount.user.id)
        throw upsertError
      }

      await admin
        .from('teacher_access_requests')
        .update({ status: 'approved', handled_at: now, handled_by: authData.user.id })
        .eq('email', email)
        .eq('status', 'pending')

      return jsonResponse({ ok: true })
    }

    if (body.action === 'update_role') {
      const userId = typeof body.userId === 'string' ? body.userId : ''
      const role = typeof body.role === 'string' ? body.role : ''
      if (!isUuid(userId) || !['teacher', 'superadmin'].includes(role)) {
        return jsonResponse({ error: 'El usuario o rol indicado no es válido.' }, 400)
      }
      if (userId === authData.user.id) {
        return jsonResponse({ error: 'No puedes cambiar tu propio rol desde este panel.' }, 400)
      }

      const { data: updatedUser, error: roleError } = await admin
        .from('user_profiles')
        .update({
          role,
          approved_at: now,
          approved_by: authData.user.id,
        })
        .eq('user_id', userId)
        .select('user_id')
        .maybeSingle()
      if (roleError) throw roleError
      if (!updatedUser) {
        return jsonResponse({ error: 'No se encontró el usuario.' }, 404)
      }

      await admin
        .from('teacher_access_requests')
        .update({ status: 'approved', handled_at: now, handled_by: authData.user.id })
        .eq('user_id', userId)
        .eq('status', 'pending')

      return jsonResponse({ ok: true })
    }

    if (body.action === 'delete_user') {
      const userId = typeof body.userId === 'string' ? body.userId : ''
      if (!isUuid(userId)) {
        return jsonResponse({ error: 'El usuario indicado no es válido.' }, 400)
      }
      if (userId === authData.user.id) {
        return jsonResponse({ error: 'No puedes eliminar tu propia cuenta.' }, 400)
      }

      await admin
        .from('teacher_access_requests')
        .update({ status: 'rejected', handled_at: now, handled_by: authData.user.id })
        .eq('user_id', userId)
        .eq('status', 'pending')

      const { error: deleteError } = await admin.auth.admin.deleteUser(userId)
      if (deleteError) throw deleteError

      return jsonResponse({ ok: true })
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

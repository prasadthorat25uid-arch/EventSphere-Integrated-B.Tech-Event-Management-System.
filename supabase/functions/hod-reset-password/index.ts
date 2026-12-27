// Supabase Edge Function: hod-reset-password
// Server-side ONLY handler using SUPABASE_SERVICE_ROLE_KEY (never exposed to browser clients).
// Deploy with: supabase functions deploy hod-reset-password
// Authorized caller: Sachin Babulal Jadhav (hodibtech@sanjivani.edu.in) with app_metadata.role = 'admin'

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const AUTHORIZED_HOD_EMAIL = 'hodibtech@sanjivani.edu.in';

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405 });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

  const authHeader = req.headers.get('Authorization') ?? '';
  const callerClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: { user: caller }, error: authErr } = await callerClient.auth.getUser();
  if (authErr || !caller) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
  }

  const isAuthorizedHod =
    caller.app_metadata?.role === 'admin' &&
    caller.email?.toLowerCase() === AUTHORIZED_HOD_EMAIL;

  if (!isAuthorizedHod) {
    return new Response(
      JSON.stringify({ error: 'Forbidden: Only the authorized HOD Super Admin can execute this action.' }),
      { status: 403 }
    );
  }

  const body = await req.json();
  const { action, student_id, mode, delivery_channel = 'email', redirect_to } = body;

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: student, error: stErr } = await adminClient
    .from('profiles')
    .select('id, full_name, prn, email, mobile')
    .eq('id', student_id)
    .single();

  if (stErr || !student) {
    return new Response(JSON.stringify({ error: 'Student not found' }), { status: 404 });
  }

  if (action === 'reset_password') {
    if (mode === 'one_time_link') {
      const { data: linkData, error: linkErr } = await adminClient.auth.admin.generateLink({
        type: 'recovery',
        email: student.email,
        options: { redirectTo: redirect_to },
      });
      if (linkErr) {
        return new Response(JSON.stringify({ error: linkErr.message }), { status: 400 });
      }
      await adminClient.from('account_audit_logs').insert({
        student_id: student.id,
        action: 'password_reset_link',
        delivery_channel,
        initiated_by: caller.id,
        initiated_by_name: 'Sachin Babulal Jadhav',
        initiated_by_email: caller.email,
        details: `Supabase Auth Admin recovery link generated for ${student.email}`,
      });
      await adminClient.from('student_notifications').insert({
        user_id: student.id,
        type: 'security',
        title: 'Password Reset Initiated by HOD',
        message: 'A one-time password reset link has been sent to your verified channel.',
      });
      return new Response(
        JSON.stringify({ success: true, delivery_channel, action_link: linkData.properties?.action_link }),
        { headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (mode === 'revoke_sessions') {
      await adminClient.auth.admin.signOut(student.id, 'global');
    }
  }

  if (action === 'revoke_sessions') {
    await adminClient.auth.admin.signOut(student.id, 'global');
    await adminClient.from('account_audit_logs').insert({
      student_id: student.id,
      action: 'revoke_sessions',
      initiated_by: caller.id,
      initiated_by_name: 'Sachin Babulal Jadhav',
      initiated_by_email: caller.email,
      details: 'All active Supabase Auth sessions revoked globally.',
    });
    return new Response(JSON.stringify({ success: true }), { headers: { 'Content-Type': 'application/json' } });
  }

  if (action === 'deactivate' || action === 'reactivate') {
    const isDeactivating = action === 'deactivate';
    await adminClient.auth.admin.updateUserById(student.id, {
      ban_duration: isDeactivating ? '876000h' : 'none',
    });
    await adminClient.from('profiles').update({
      activation_status: isDeactivating ? 'deactivated' : 'active',
      is_active: !isDeactivating,
    }).eq('id', student.id);
    await adminClient.from('account_audit_logs').insert({
      student_id: student.id,
      action: isDeactivating ? 'deactivate_account' : 'reactivate_account',
      initiated_by: caller.id,
      initiated_by_name: 'Sachin Babulal Jadhav',
      initiated_by_email: caller.email,
      details: `Account ${isDeactivating ? 'deactivated' : 'reactivated'} via Supabase Auth Admin API.`,
    });
    return new Response(JSON.stringify({ success: true }), { headers: { 'Content-Type': 'application/json' } });
  }

  return new Response(JSON.stringify({ error: 'Unsupported action' }), { status: 400 });
});

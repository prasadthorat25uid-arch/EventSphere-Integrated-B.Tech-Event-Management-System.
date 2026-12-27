import { db } from './db.js';

export const DEFAULT_ADMIN_SMS_MOBILE = '7720930334';

export const DEFAULT_SMS_TEMPLATES = {
  new_registration:
    'EventSphere Admin Alert: New registration by {{STUDENT_NAME}} ({{PRN}}) for {{EVENT_NAME}}. Mobile: {{MOBILE}}. Status: Pending Approval.',
  registration_approved:
    'Sanjivani University EventSphere: Dear {{STUDENT_NAME}}, your registration for {{EVENT_NAME}} ({{EVENT_DATE}} at {{VENUE}}) is APPROVED. Pass ID: {{PASS_ID}}. Download pass: {{LINK}}',
  registration_rejected:
    'Sanjivani University EventSphere: Dear {{STUDENT_NAME}}, your registration for {{EVENT_NAME}} was not approved. Reason: {{REASON}}',
  pass_generated:
    'Sanjivani University EventSphere: QR Event Pass {{PASS_ID}} is ready for {{EVENT_NAME}} ({{EVENT_DATE}}, {{VENUE}}). Access pass: {{LINK}}',
  new_feedback:
    'EventSphere Admin Alert: New feedback submitted by {{STUDENT_NAME}} ({{PRN}}) for {{EVENT_NAME}}. Rating: {{RATING}}/5. Pending review.',
  feedback_approved:
    'Sanjivani University EventSphere: Dear {{STUDENT_NAME}}, your feedback for {{EVENT_NAME}} is APPROVED. Certificate ID: {{CERT_ID}}. Download: {{LINK}}',
  feedback_rejected:
    'Sanjivani University EventSphere: Dear {{STUDENT_NAME}}, your feedback for {{EVENT_NAME}} requires attention ({{STATUS}}). Remark: {{REASON}}',
  certificate_generated:
    'EventSphere Admin Alert: Certificate {{CERT_ID}} issued to {{STUDENT_NAME}} ({{PRN}}) for {{EVENT_NAME}}.',
  sms_failure:
    'EventSphere Alert: SMS delivery failed to {{MOBILE}} for {{TYPE}}. Check Admin > Notifications.',
};

export function getSmsGatewayConfig() {
  const settings = db.prepare('SELECT * FROM sms_settings WHERE id = 1').get();
  const adminMobile = String(settings?.admin_mobile || process.env.ADMIN_SMS_MOBILE || DEFAULT_ADMIN_SMS_MOBILE).replace(/\D/g, '').slice(-10);
  const senderId = String(settings?.sender_id || process.env.SMS_SENDER_ID || 'EVTSPH').trim();
  const providerPref = String(settings?.provider || 'auto').toLowerCase();

  let enabledEvents = {
    new_registration: true,
    registration_decision: true,
    pass_generated: true,
    new_feedback: true,
    feedback_decision: true,
    certificate_generated: true,
    sms_failure: true,
  };
  let templates = { ...DEFAULT_SMS_TEMPLATES };
  try {
    if (settings?.enabled_events) enabledEvents = { ...enabledEvents, ...JSON.parse(settings.enabled_events) };
  } catch { /* ignore */ }
  try {
    if (settings?.templates) templates = { ...templates, ...JSON.parse(settings.templates) };
  } catch { /* ignore */ }

  const hasFast2Sms = Boolean(process.env.FAST2SMS_API_KEY);
  const hasTwilio = Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_FROM_NUMBER);
  const hasMsg91 = Boolean(process.env.MSG91_AUTH_KEY);
  const hasWebhook = Boolean(process.env.SMS_WEBHOOK_URL);

  let activeProvider = 'none';
  if (providerPref === 'fast2sms' && hasFast2Sms) activeProvider = 'fast2sms';
  else if (providerPref === 'twilio' && hasTwilio) activeProvider = 'twilio';
  else if (providerPref === 'msg91' && hasMsg91) activeProvider = 'msg91';
  else if (providerPref === 'webhook' && hasWebhook) activeProvider = 'webhook';
  else if (providerPref === 'auto' || providerPref === 'none') {
    if (hasFast2Sms) activeProvider = 'fast2sms';
    else if (hasTwilio) activeProvider = 'twilio';
    else if (hasMsg91) activeProvider = 'msg91';
    else if (hasWebhook) activeProvider = 'webhook';
  }

  return {
    admin_mobile: adminMobile || DEFAULT_ADMIN_SMS_MOBILE,
    provider: providerPref,
    active_provider: activeProvider,
    configured: activeProvider !== 'none',
    sender_id: senderId,
    enabled_events: enabledEvents,
    templates,
    available_providers: {
      fast2sms: hasFast2Sms,
      twilio: hasTwilio,
      msg91: hasMsg91,
      webhook: hasWebhook,
    },
    updated_at: settings?.updated_at || null,
  };
}

export function renderSmsTemplate(templateStr, vars = {}) {
  return String(templateStr || '').replace(/\{\{(\w+)\}\}/g, (_, k) => String(vars[k] ?? ''));
}

function normalizeIndianMobile(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 10) return digits;
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  return digits;
}

async function dispatchToGateway(activeProvider, mobile10, message, senderId) {
  if (activeProvider === 'fast2sms') {
    const res = await fetch('https://www.fast2sms.com/dev/bulkV2', {
      method: 'POST',
      headers: {
        authorization: process.env.FAST2SMS_API_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        route: 'q',
        message,
        language: 'english',
        flash: 0,
        numbers: mobile10,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.return === false) {
      throw new Error(data.message?.[0] || data.message || `Fast2SMS HTTP ${res.status}`);
    }
    return { providerMessageId: String(data.request_id || '') };
  }

  if (activeProvider === 'twilio') {
    const sid = process.env.TWILIO_ACCOUNT_SID;
    const auth = process.env.TWILIO_AUTH_TOKEN;
    const from = process.env.TWILIO_FROM_NUMBER;
    const to = mobile10.startsWith('+') ? mobile10 : `+91${mobile10}`;
    const body = new URLSearchParams({ To: to, From: from, Body: message });
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${sid}:${auth}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.error_code) {
      throw new Error(data.message || `Twilio HTTP ${res.status}`);
    }
    return { providerMessageId: String(data.sid || '') };
  }

  if (activeProvider === 'msg91') {
    const res = await fetch('https://control.msg91.com/api/v5/flow/', {
      method: 'POST',
      headers: {
        authkey: process.env.MSG91_AUTH_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        sender: senderId || process.env.MSG91_SENDER_ID || 'EVTSPH',
        mobiles: `91${mobile10}`,
        message,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.type === 'error') {
      throw new Error(data.message || `MSG91 HTTP ${res.status}`);
    }
    return { providerMessageId: String(data.request_id || data.message || '') };
  }

  if (activeProvider === 'webhook') {
    const headers = { 'Content-Type': 'application/json' };
    if (process.env.SMS_WEBHOOK_TOKEN) headers.Authorization = `Bearer ${process.env.SMS_WEBHOOK_TOKEN}`;
    const res = await fetch(process.env.SMS_WEBHOOK_URL, {
      method: 'POST',
      headers,
      body: JSON.stringify({ to: `+91${mobile10}`, mobile: mobile10, message, sender_id: senderId }),
    });
    if (!res.ok) throw new Error(`SMS webhook HTTP ${res.status}`);
    const data = await res.json().catch(() => ({}));
    return { providerMessageId: String(data.id || data.message_id || '') };
  }

  throw new Error('SMS gateway not configured. Set FAST2SMS_API_KEY, TWILIO_ACCOUNT_SID/TWILIO_AUTH_TOKEN/TWILIO_FROM_NUMBER, MSG91_AUTH_KEY, or SMS_WEBHOOK_URL in server environment variables.');
}

/**
 * Send a real SMS through the configured gateway and log honest status in sms_notifications.
 * NEVER fakes 'sent' or 'delivered' without real provider confirmation.
 */
export async function sendSms({
  eventId = null,
  eventRegistrationId = null,
  recipientMobile,
  recipientRole = 'student',
  toggleKey = null,
  notificationType,
  messageBody,
  existingLogId = null,
}) {
  const cfg = getSmsGatewayConfig();
  if (toggleKey && cfg.enabled_events[toggleKey] === false) {
    return { ok: false, skipped: true, status: 'pending', error: 'Notification disabled in SMS settings.' };
  }

  const mobile10 = normalizeIndianMobile(recipientMobile);
  if (!/^\d{10}$/.test(mobile10)) {
    const errMsg = `Invalid recipient mobile number: "${recipientMobile || ''}"`;
    const ins = db.prepare(
      `INSERT INTO sms_notifications (event_id, event_registration_id, recipient_mobile, recipient_role, notification_type, message_body, provider, status, error_message, attempts)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'failed', ?, 1)`
    ).run(eventId, eventRegistrationId, String(recipientMobile || ''), recipientRole, notificationType, messageBody, cfg.active_provider, errMsg);
    return { ok: false, status: 'failed', id: Number(ins.lastInsertRowid), error: errMsg, configured: cfg.configured };
  }

  let status = 'failed';
  let providerMessageId = '';
  let errorMessage = '';
  let sentAt = null;

  if (!cfg.configured) {
    errorMessage = 'SMS gateway not configured on server. Add FAST2SMS_API_KEY, TWILIO_*, MSG91_AUTH_KEY, or SMS_WEBHOOK_URL to deliver real SMS.';
  } else {
    try {
      const result = await dispatchToGateway(cfg.active_provider, mobile10, messageBody, cfg.sender_id);
      status = 'sent';
      providerMessageId = result.providerMessageId || '';
      sentAt = new Date().toISOString().slice(0, 19).replace('T', ' ');
    } catch (err) {
      status = 'failed';
      errorMessage = String(err?.message || 'SMS provider rejected request.');
    }
  }

  if (existingLogId) {
    db.prepare(
      `UPDATE sms_notifications
       SET provider = ?, provider_message_id = ?, status = ?, error_message = ?,
           attempts = attempts + 1, sent_at = COALESCE(?, sent_at)
       WHERE id = ?`
    ).run(cfg.active_provider, providerMessageId, status, errorMessage, sentAt, existingLogId);
    return { ok: status === 'sent', status, id: existingLogId, provider: cfg.active_provider, error: errorMessage, configured: cfg.configured };
  }

  const ins = db.prepare(
    `INSERT INTO sms_notifications (event_id, event_registration_id, recipient_mobile, recipient_role, notification_type, message_body, provider, provider_message_id, status, error_message, attempts, sent_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
  ).run(eventId, eventRegistrationId, mobile10, recipientRole, notificationType, messageBody, cfg.active_provider, providerMessageId, status, errorMessage, sentAt);

  return {
    ok: status === 'sent',
    status,
    id: Number(ins.lastInsertRowid),
    provider: cfg.active_provider,
    providerMessageId,
    error: errorMessage,
    configured: cfg.configured,
  };
}

export async function notifyAdminSms({ eventId = null, eventRegistrationId = null, toggleKey = null, notificationType, messageBody }) {
  const cfg = getSmsGatewayConfig();
  return sendSms({
    eventId,
    eventRegistrationId,
    recipientMobile: cfg.admin_mobile,
    recipientRole: 'admin',
    toggleKey,
    notificationType,
    messageBody,
  });
}

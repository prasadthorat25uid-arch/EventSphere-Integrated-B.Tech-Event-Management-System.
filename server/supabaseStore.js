// Server-side Supabase PostgreSQL & Private Storage REST adapter.
// Requires SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (server-only, NEVER exposed to frontend).
// Uses native fetch (zero extra bundle dependency) for clean Vercel serverless compatibility.

import { getSupabaseConfig } from './supabaseAuth.js';

export function isSupabaseDbConfigured() {
  const cfg = getSupabaseConfig();
  return cfg.hasServiceRole;
}

function serviceHeaders(extra = {}) {
  const cfg = getSupabaseConfig();
  if (!cfg.hasServiceRole) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY is not configured on the server.');
  }
  return {
    apikey: cfg.serviceRoleKey,
    Authorization: `Bearer ${cfg.serviceRoleKey}`,
    ...extra,
  };
}

/**
 * PostgREST helper for persistent Supabase PostgreSQL operations.
 */
export async function sbRest(table, { method = 'GET', query = '', body = undefined, prefer = '' } = {}) {
  const cfg = getSupabaseConfig();
  const url = `${cfg.url}/rest/v1/${table}${query ? `?${query}` : ''}`;
  const headers = serviceHeaders({
    ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    ...(prefer ? { Prefer: prefer } : {}),
  });
  const res = await fetch(url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!res.ok) {
    const err = new Error(data?.message || data?.error || `Supabase PostgREST HTTP ${res.status}`);
    err.status = res.status;
    err.details = data;
    throw err;
  }
  return data;
}

/**
 * Upload a Buffer to a Supabase Storage bucket (event-posters, event-passes, event-certificates, event-feedback-photos).
 */
export async function sbStorageUpload(bucket, objectPath, buffer, contentType = 'application/octet-stream', upsert = true) {
  const cfg = getSupabaseConfig();
  const cleanPath = String(objectPath).replace(/^\/+/, '');
  const url = `${cfg.url}/storage/v1/object/${encodeURIComponent(bucket)}/${cleanPath}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: serviceHeaders({
      'Content-Type': contentType,
      'x-upsert': upsert ? 'true' : 'false',
    }),
    body: buffer,
  });
  if (!res.ok) {
    const msg = await res.text().catch(() => '');
    throw new Error(`Supabase Storage upload failed (${res.status}): ${msg}`);
  }
  return {
    bucket,
    path: cleanPath,
    publicUrl: `${cfg.url}/storage/v1/object/public/${encodeURIComponent(bucket)}/${cleanPath}`,
  };
}

/**
 * Delete an object from Supabase Storage.
 */
export async function sbStorageRemove(bucket, objectPath) {
  const cfg = getSupabaseConfig();
  const cleanPath = String(objectPath).replace(/^\/+/, '');
  const url = `${cfg.url}/storage/v1/object/${encodeURIComponent(bucket)}`;
  const res = await fetch(url, {
    method: 'DELETE',
    headers: serviceHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ prefixes: [cleanPath] }),
  });
  return res.ok;
}

/**
 * Create a time-limited signed URL for a private Supabase Storage file (passes, certificates, feedback photos).
 */
export async function sbStorageSignedUrl(bucket, objectPath, expiresInSeconds = 3600) {
  const cfg = getSupabaseConfig();
  const cleanPath = String(objectPath).replace(/^\/+/, '');
  const url = `${cfg.url}/storage/v1/object/sign/${encodeURIComponent(bucket)}/${cleanPath}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: serviceHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ expiresIn: expiresInSeconds }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.signedURL) {
    throw new Error(data?.message || data?.error || `Could not sign storage URL (${res.status}).`);
  }
  return `${cfg.url}/storage/v1${data.signedURL}`;
}

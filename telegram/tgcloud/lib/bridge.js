import { fetch } from 'sdk';
import { origin, key } from './config.js';

export async function post(action, data = {}) {
  const response = await fetch(origin + '/api/messages/bridge/' + action, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Chat-Key': key },
    body: JSON.stringify(data),
    redirect: 'error',
  });
  if (!response.ok) throw new Error('HTTP ' + response.status);
  if (action === 'claim' || action === 'broadcast') return response.json();
}

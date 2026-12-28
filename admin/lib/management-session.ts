import type { Session } from './api';
const key = 'vyapaar.management.session.v1';
export function readSession() {
  return sessionStorage.getItem(key) || localStorage.getItem(key);
}
export function clearSession() {
  sessionStorage.removeItem(key);
  localStorage.removeItem(key);
}
export function saveSession(session: Session, remember = true) {
  clearSession();
  (remember ? localStorage : sessionStorage).setItem(key, JSON.stringify(session));
}

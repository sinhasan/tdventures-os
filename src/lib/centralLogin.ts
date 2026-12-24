// Builds that use the staging API sign in only at staging.tdventure.vc.
import { TDVENTURE_API_BASE } from './conversionApi';

const KEY = 'tdventure_token';
const LOGIN = 'https://staging.tdventure.vc/login';
export const usesCentralLogin = TDVENTURE_API_BASE === 'https://staging.tdventure.vc/api';
let leaving = false;
const signedOut = () => document.cookie.split("; ").includes("tdv_staging_out=1");

function tokenExpired(): boolean {
  try {
    const part = (window.localStorage.getItem(KEY) ?? '').split('.')[1];
    const { exp } = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/')));
    return typeof exp === 'number' && exp * 1000 < Date.now();
  } catch {
    return false;
  }
}

function go(query: string) {
  if (leaving) return;
  leaving = true;
  window.localStorage.removeItem(KEY);
  window.location.replace(`${LOGIN}?${query}`);
}

export const signOutCentrally = () => go('logout=1');

// Returns true when the person is being sent to sign in.
export function signInCentrally(error: string): boolean {
  if (!usesCentralLogin) return false;
  // Keep other errors on screen, so a failed launch cannot loop.
  if (!tokenExpired() && (window.localStorage.getItem(KEY) || error)) return false;
  go('next=conversion');
  return true;
}

export function watchExpiry() {
  if (!usesCentralLogin) return;
  const check = () => {
    // A new launch link replaces the old login, so leave it to be exchanged.
    if (new URLSearchParams(window.location.search).has('launch')) return;
    if (tokenExpired() || (signedOut() && window.localStorage.getItem(KEY))) go('next=conversion');
  };
  check();
  window.setInterval(check, 30_000);
  document.addEventListener('visibilitychange', check);
}

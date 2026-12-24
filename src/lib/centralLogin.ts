// Staging and the live site sign in only at their own main site.
import { TDVENTURE_API_BASE } from './conversionApi';

const KEY = 'tdventure_token';
const staging = TDVENTURE_API_BASE === 'https://staging.tdventure.vc/api';
const live = TDVENTURE_API_BASE === 'https://tdventure.vc/api' &&
  window.location.hostname === 'conversion.tdventure.vc';
export const MAIN_SITE = staging ? 'https://staging.tdventure.vc' : 'https://tdventure.vc';
const LOGIN = `${MAIN_SITE}/login`;
const SIGNED_OUT = staging ? 'tdv_staging_out=1' : 'tdv_prod_out=1';
export const usesCentralLogin = staging || live;
let leaving = false;
const signedOut = () => document.cookie.split("; ").includes(SIGNED_OUT);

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

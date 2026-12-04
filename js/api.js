// Talks to the Apps Script web app. Every call is a POST with a text/plain
// body, which browsers send without a CORS preflight.

export const API_VERSION = 1;

export class ApiError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

let conn = null;
export const setConn = (c) => { conn = c; };
export const getConn = () => conn;

export async function call(action, payload = {}, opts = {}) {
  const c = opts.conn || conn;
  if (!c) throw new ApiError('not_connected', 'This device is not connected to a sheet yet.');
  if (!navigator.onLine) throw new ApiError('offline', 'You are offline.');
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), opts.timeout || 60000);
  let res, text;
  try {
    res = await fetch(c.url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action, passcode: c.passcode, device: c.device, apiVersion: API_VERSION, ...payload }),
      signal: ctl.signal,
      redirect: 'follow',
      cache: 'no-store'
    });
    text = await res.text(); // inside the try, so a stalled answer also times out
  } catch (e) {
    if (e.name === 'AbortError') throw new ApiError('timeout', 'The sheet took too long to answer. It will try again.');
    throw new ApiError(navigator.onLine ? 'network' : 'offline', navigator.onLine
      ? "Can't reach the sheet. Check the internet connection. If this keeps happening, check the web app URL ends with /exec and the deployment's \"Who has access\" is \"Anyone\"."
      : 'You are offline.');
  } finally {
    clearTimeout(timer);
  }
  let j;
  try {
    j = JSON.parse(text);
  } catch (e) {
    throw new ApiError('not_json', "This web app URL didn't answer like the Wedding Guest Manager script. Check that it ends with /exec and that the deployment's \"Who has access\" is \"Anyone\".");
  }
  if (!j.ok) throw new ApiError(j.error || 'server_error', j.message || 'The sheet returned an error.');
  if (j.apiVersion && j.apiVersion < API_VERSION) {
    throw new ApiError('old_script', 'The Apps Script code in your sheet is older than this app. Paste the latest Code.gs and deploy a new version (README, "Updating the script").');
  }
  return j;
}

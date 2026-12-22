// Which values show as ***. Graph marks some secrets itself; here are the ones it returns readable, told by the name of the setting.
import { hash } from './match';

/** A switch, or a placeholder Intune fills in per device ({{DEVICEREGISTRATION}}), is no secret under any name. */
const SWITCH = /^\s*(true|false|yes|no|enabled|disabled|allowed|blocked|notconfigured|\{\{[^{}]*\}\})\s*$/i;

/** Names of onboarding packages and deployment keys, in lower case without separators, so key_info, KeyInfo and "Key info" are the same. */
const KEY = /(on|off)boarding(info|blob|package|script|json)|^(on|off)boarding$|^keyinfo|(registration|enroll?ment|provisioning|install(ation)?|site|deploy(ment)?|activation)(token|key|code|secret)|licen[cs]ekey|productkey|apikey|activationid$/;
const SMALL_NUMBER = /^\s*(\d{1,5}(\.\d+)*)?\s*$/;
export const isDeploymentKey = (name: string, value: string): boolean =>
  !SWITCH.test(value) && !SMALL_NUMBER.test(value) && KEY.test(name.toLowerCase().replace(/[^a-z0-9]/g, ''));

const SECRET = /password|secret|token|passphrase|sharedkey|privatekey/i;
/** Words that make a number a rule about passwords ("password minimum length") instead of a password of digits. */
const COUNTED = new Set(['minimum', 'min', 'maximum', 'max', 'length', 'count', 'day', 'days', 'hours', 'minutes', 'seconds', 'limit', 'age', 'attempts', 'retries', 'expiry', 'expiration', 'history', 'previous', 'characters', 'period', 'interval', 'timeout']);
/** Last words of settings with a fixed choice, such as "alphanumeric" or "daily". */
const CHOICE = new Set(['type', 'complexity', 'quality', 'unlock']);
const words = (name: string) => name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

/** Whether the value of a setting named like a password, secret or token may be one. Rules about passwords are not; when in doubt it is. */
export function isSecret(name: string, value: string): boolean {
  if (!SECRET.test(name) || SWITCH.test(value)) return false;
  const w = words(name);
  if (/^\d{1,5}$/.test(value)) return !w.some((x) => COUNTED.has(x));
  return !(/^[a-z]{1,40}$/i.test(value) && CHOICE.has(w[w.length - 1]));
}

/** Tells two hidden values apart, so profiles with different ones still conflict. Stays in the model: no view or export has it. */
export const secretId = (value: string): { secretId: string } => ({ secretId: hash(value) });

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const mailer = require('./mailer');

const FILE = path.join(__dirname, 'attendance-data.json');
const COLLECTIONS = ['users', 'orgs', 'events', 'registrations', 'notifications', 'reports', 'logs'];
const ALL_PRIVS = ['verify_accounts', 'manage_subscriptions', 'monitor_events', 'view_reports', 'manage_events', 'approve_events'];
const DEPARTMENTS = [
  'College of Arts and Sciences',
  'College of Computer Studies',
  'College of Criminal Justice',
  'College of Business Administration',
  'College of Customs Administration',
  'College of Engineering',
  'College of Nursing',
  'College of Social Work',
  'College of Teacher Education'
];
const YEARS = ['1', '2', '3', '4'];
const DEFAULT_PRIVS = {
  student: [],
  organization: ['manage_events'],
  personnel: ['verify_accounts', 'manage_subscriptions', 'monitor_events', 'view_reports', 'approve_events'],
  superadmin: ALL_PRIVS.slice()
};

let data = {};
try {
  data = JSON.parse(fs.readFileSync(FILE, 'utf8'));
} catch (err) {
  data = {};
}
COLLECTIONS.forEach((k) => {
  if (!Array.isArray(data[k])) data[k] = [];
});
if (!data.settings || typeof data.settings !== 'object') data.settings = {};
data.settings = { wallet_name: '', wallet_number: '', wallet_qr: '', paid_rate: 5, free_fee: 100, ...data.settings };
data.users.forEach((u) => {
  u.email = String(u.email || '').toLowerCase();
  if (!Array.isArray(u.privileges)) u.privileges = (DEFAULT_PRIVS[u.role] || []).slice();
  if (!u.status) u.status = 'active';
});

const save = () => {
  const tmp = FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, FILE);
};

if (!data.approvalMigrated) {
  data.users.forEach((u) => {
    if (u.role === 'personnel' && !u.privileges.includes('approve_events')) u.privileges.push('approve_events');
  });
  data.approvalMigrated = true;
  save();
}

const uid = (prefix) => prefix + crypto.randomBytes(6).toString('hex');
const now = () => new Date().toISOString();
const findUser = (key) => {
  const k = String(key || '').trim().toLowerCase();
  return data.users.find((u) => u.email === k || (u.username && u.username.toLowerCase() === k));
};
const hasPriv = (u, p) => u.role === 'superadmin' || (u.privileges || []).includes(p);

const log = (actor, action, detail) => {
  data.logs.push({
    id: uid('l_'),
    at: now(),
    actor_id: actor ? actor.id : null,
    actor_name: actor ? actor.name : 'System',
    actor_role: actor ? actor.role : 'system',
    action,
    detail: detail || ''
  });
  if (data.logs.length > 5000) data.logs.splice(0, data.logs.length - 5000);
  save();
};

const notify = (userId, title, message) => {
  data.notifications.push({ id: uid('n_'), user_id: userId, title, message, created_at: now(), read: false });
  save();
  const user = data.users.find((u) => u.id === userId);
  if (user) mailer.send(user.email, title, message).catch(() => {});
};

const pub = (u) => {
  const { password, reset_code, reset_expires, ...rest } = u;
  const org = u.org_id ? data.orgs.find((o) => o.id === u.org_id) : null;
  const member = u.member_org_id ? data.orgs.find((o) => o.id === u.member_org_id) : null;
  return { ...rest, member_org_name: member ? member.name : '', org_name: org ? org.name : null, org_status: org ? org.status : null, org_department: org ? org.department || '' : '' };
};

module.exports = { data, save, uid, now, findUser, hasPriv, log, notify, pub, ALL_PRIVS, DEFAULT_PRIVS, DEPARTMENTS, YEARS };

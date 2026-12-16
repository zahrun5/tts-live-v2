// services/subscriptionHelper.js
// Helper terpusat untuk: bikin subscription free, get active, expire check.
const Subscription = require('../models/Subscription');
const User = require('../models/User');
const { PLAN_PRICES, PLAN_ORDER, isPlanAtLeast } = require('../config/plans');

const ACTIVE_STATUSES = ['active', 'trialing'];

/**
 * Bikin subscription FREE 30 hari SEKALI per user.
 * Idempotent: kalau user sudah pernah punya subscription (status apa pun,
 * termasuk yang sudah expired), tidak dibuat trial baru — kalau tidak, trial
 * bisa diulang tiap login setelah expired.
 */
async function ensureFreeSubscription(userId) {
  const existing = await Subscription.findOne({ userId }).sort({ createdAt: -1 });
  if (existing) return existing;
  const now = new Date();
  const plan = PLAN_PRICES.free;
  return Subscription.create({
    userId,
    plan: 'free',
    status: 'trialing',
    startedAt: now,
    expiresAt: new Date(now.getTime() + plan.durationDays * 24 * 60 * 60 * 1000),
    autoRenew: false
  });
}

/**
 * Get subscription aktif dengan plan tertinggi (atau null kalau semua expired / tidak ada).
 * Yang sudah lewat expiresAt otomatis ditandai 'expired'. Subscription 'pending'
 * (belum dibayar) tidak dihitung dan tidak menutupi trial/paket aktif yang ada.
 */
// Pemilik produk tidak boleh terkunci langganan sendiri: email di
// OWNER_EMAILS (pisah koma) selalu dianggap paket Pro aktif.
// Bawaan: email pemilik. Ganti lewat env kalau pemilik berganti.
const OWNER_EMAILS = (process.env.OWNER_EMAILS || 'zahrunalfirdaus7@gmail.com')
  .split(',').map(e => e.trim().toLowerCase()).filter(Boolean);

async function getActiveSubscription(userId) {
  const now = new Date();
  try {
    const user = await User.findById(userId).select('email').lean();
    if (user && user.email && OWNER_EMAILS.includes(user.email.toLowerCase())) {
      return {
        userId, plan: 'pro', status: 'active', owner: true,
        startedAt: now, expiresAt: new Date(now.getTime() + 3650 * 24 * 60 * 60 * 1000)
      };
    }
  } catch (e) { /* cek pemilik gagal, lanjut cek langganan biasa */ }
  await Subscription.updateMany(
    { userId, status: { $in: ACTIVE_STATUSES }, expiresAt: { $lt: now } },
    { $set: { status: 'expired', updatedAt: now } }
  );
  const subs = await Subscription.find({ userId, status: { $in: ACTIVE_STATUSES } });
  if (!subs.length) return null;
  subs.sort((a, b) =>
    (PLAN_ORDER.indexOf(b.plan) - PLAN_ORDER.indexOf(a.plan)) ||
    (b.expiresAt - a.expiresAt)
  );
  return subs[0];
}

/** Batas fitur untuk satu plan (fallback ke batas free). */
function getPlanLimits(plan) {
  return (PLAN_PRICES[plan] || PLAN_PRICES.free).limits;
}

module.exports = { ensureFreeSubscription, getActiveSubscription, getPlanLimits, isPlanAtLeast };

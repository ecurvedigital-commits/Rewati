/**
 * Loads demo data into an empty Rewati database, so every screen has something to show.
 *
 *   - 2 demo users: "store" (Operator) and "mis" (Supervisor)
 *   - 20 reels linked to the Rewati master codes, bought over the last ~50 days,
 *     with usage entries (some reels partly used, some fully used)
 *   - 10 sheet lots with cut/outward entries, a return and a stock adjustment
 *   - 3 purchase orders (approved, waiting for approval, draft)
 *   - entries made by the Operator that wait in the approval queue
 *
 * Everything is created through the same services the API uses, so serial numbers,
 * history, approvals and dashboard figures stay consistent.
 *
 * Refuses to run if the database already has reels, sheets or purchase orders.
 *
 * Usage:  npm run seed:demo
 * Demo user password: DEMO_USER_PASSWORD in .env (default Demo@12345)
 */
import { connectDb, disconnectDb } from '../src/core/database/db.js';
import { env } from '../src/core/config/env.js';
import { ROLES } from '../src/core/constants/roles.js';
import { hashPassword } from '../src/core/utils/password.js';
import { User } from '../src/modules/users/models/user.model.js';
import { ensureSettings } from '../src/modules/settings/services/setting.service.js';
import { ensureInitialMasterCodes } from '../src/modules/reels/services/masterCode.service.js';
import { MasterCode } from '../src/modules/reels/models/masterCode.model.js';
import { Reel } from '../src/modules/reels/models/reel.model.js';
import { createReel } from '../src/modules/reels/services/reel.service.js';
import { recordUsage } from '../src/modules/reels/services/usage.service.js';
import { Sheet } from '../src/modules/sheets/models/sheet.model.js';
import {
  createSheet,
  recordSheetUsage,
  returnSheetStock,
  adjustSheetStock,
} from '../src/modules/sheets/services/sheet.service.js';
import { PurchaseOrder } from '../src/modules/purchase-orders/models/purchaseOrder.model.js';
import {
  createPurchaseOrder,
  submitPurchaseOrderForApproval,
  approvePurchaseOrder,
} from '../src/modules/purchase-orders/services/purchaseOrder.service.js';

const DEMO_PASSWORD = process.env.DEMO_USER_PASSWORD || 'Demo@12345';

/** YYYY-MM-DD for "n days ago" */
const daysAgo = (n) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
};
const daysAhead = (n) => daysAgo(-n);

const toActor = (u) => ({ id: u._id.toString(), name: u.name, role: u.role, username: u.username });

async function ensureUser({ name, username, role, email }) {
  let user = await User.findOne({ username });
  if (user) return user;
  user = await User.create({
    name,
    username,
    email,
    password_hash: await hashPassword(DEMO_PASSWORD),
    plain_password: DEMO_PASSWORD,
    role,
    is_active: true,
    must_change_password: false,
  });
  console.log(`Created demo user "${username}" (${role})`);
  return user;
}

// Master code number -> reel spec. [code, size cm, weight kg, rate/kg, supplier, mill, bought days ago]
const SUPPLIERS = {
  A: { supplier_name: 'Shree Ganesh Paper Traders', mill_name: 'Kamakhya Paper Mills' },
  B: { supplier_name: 'Om Sai Kraft Suppliers', mill_name: 'Ganga Kraft Mills' },
  C: { supplier_name: 'Balaji Paper Agency', mill_name: 'Narmada Paper Mills' },
  D: { supplier_name: 'Krishna Board & Paper Co.', mill_name: 'Shivam Kraft Mills' },
};

const REELS = [
  ['1', 100, 640, 38, 'A', 52],
  ['2', 110, 720, 39, 'A', 50],
  ['3', 120, 850, 40, 'B', 47],
  ['3', 95, 610, 40, 'B', 47],
  ['4', 120, 880, 42, 'C', 44],
  ['5', 105, 760, 43, 'C', 41],
  ['6', 130, 980, 41, 'B', 38],
  ['7', 125, 940, 44, 'D', 35],
  ['8', 140, 1050, 45, 'D', 33],
  ['9', 115, 870, 46, 'A', 30],
  ['10', 150, 1180, 48, 'C', 27],
  ['11', 100, 760, 42, 'B', 24],
  ['12', 135, 1020, 50, 'D', 20],
  ['13', 120, 900, 47, 'A', 17],
  ['14', 145, 1120, 52, 'C', 14],
  ['15', 160, 1240, 55, 'D', 10],
  ['7', 90, 650, 44, 'B', 8],
  ['9', 128, 960, 46, 'C', 6],
  ['12', 112, 840, 50, 'A', 4],
  ['6', 98, 700, 41, 'D', 2],
];

// [reel index, station, weight left after use, used days ago, by "admin" | "mis"]
const REEL_USAGE = [
  [0, 'E-Flute', 410, 45, 'mis'],
  [0, 'Narrow-Flute', 180, 30, 'mis'],
  [1, 'E-Flute', 0, 40, 'admin'], // fully used -> NILL
  [2, 'Sheater', 520, 38, 'mis'],
  [3, 'E-Flute', 0, 33, 'mis'], // fully used -> NILL
  [4, 'Narrow-Flute', 615, 30, 'admin'],
  [4, 'E-Flute', 300, 18, 'mis'],
  [5, 'Sold', 400, 26, 'admin'],
  [6, 'E-Flute', 720, 22, 'mis'],
  [7, 'Sheater', 0, 20, 'mis'], // fully used -> NILL
  [8, 'Narrow-Flute', 810, 15, 'admin'],
  [9, 'E-Flute', 640, 12, 'mis'],
  [10, 'Return', 1100, 10, 'admin'],
  [12, 'E-Flute', 780, 7, 'mis'],
  [13, 'Others', 845, 5, 'mis'],
  [15, 'Narrow-Flute', 990, 3, 'mis'],
];

const SHEETS = [
  { party_name: 'Mahadev Foods', job_name: 'Namkeen Carton 200g', quality: 'duplex', deckle: 58.5, cutting: 74.5, gsm: 300, quantity: 4000, supplier_name: 'Krishna Board & Paper Co.' },
  { party_name: 'Mahadev Foods', job_name: 'Biscuit Outer Box', quality: 'duplex', deckle: 70, cutting: 100, gsm: 350, quantity: 2500, supplier_name: 'Krishna Board & Paper Co.' },
  { party_name: 'Sunrise Pharma', job_name: 'Tablet Mono Carton', quality: 'FBB', deckle: 63.5, cutting: 91.4, gsm: 300, quantity: 6000, supplier_name: 'Balaji Paper Agency' },
  { party_name: 'Sunrise Pharma', job_name: 'Syrup Bottle Carton', quality: 'FBB', deckle: 50.8, cutting: 76.2, gsm: 350, quantity: 3500, supplier_name: 'Balaji Paper Agency' },
  { party_name: 'Green Valley Agro', job_name: 'Tea Pack 250g', quality: 'SBS', deckle: 55, cutting: 80, gsm: 280, quantity: 5000, supplier_name: 'Shree Ganesh Paper Traders' },
  { party_name: 'Green Valley Agro', job_name: 'Spice Box 100g', quality: 'duplex', deckle: 45.5, cutting: 60.25, gsm: 250, quantity: 8000, supplier_name: 'Shree Ganesh Paper Traders' },
  { party_name: 'Royal Sweets', job_name: 'Mithai Box 1kg', quality: 'SBS', deckle: 66, cutting: 96.5, gsm: 400, quantity: 1500, supplier_name: 'Om Sai Kraft Suppliers' },
  { party_name: 'Royal Sweets', job_name: 'Mithai Box 500g', quality: 'SBS', deckle: 52, cutting: 78, gsm: 350, quantity: 2000, supplier_name: 'Om Sai Kraft Suppliers' },
];

const OPERATOR_SHEETS = [
  { party_name: 'Sunrise Pharma', job_name: 'Ointment Tube Carton', quality: 'FBB', deckle: 40.5, cutting: 55.5, gsm: 300, quantity: 3000, supplier_name: 'Balaji Paper Agency' },
  { party_name: 'Mahadev Foods', job_name: 'Chips Display Box', quality: 'duplex', deckle: 72, cutting: 102, gsm: 400, quantity: 1200, supplier_name: 'Krishna Board & Paper Co.' },
];

async function run() {
  let exitCode = 0;
  try {
    await connectDb();
    await ensureSettings();
    await ensureInitialMasterCodes();

    const [reelCount, sheetCount, poCount] = await Promise.all([
      Reel.countDocuments(),
      Sheet.countDocuments(),
      PurchaseOrder.countDocuments(),
    ]);
    if (reelCount || sheetCount || poCount) {
      console.log(`Demo data was not added: the database already has ${reelCount} reels, ${sheetCount} sheet lots and ${poCount} purchase orders.`);
      return;
    }

    const adminUser = await User.findOne({ username: env.SEED_ADMIN_USERNAME.toLowerCase().trim() });
    if (!adminUser) throw new Error('Admin user not found. Run "npm run seed" first.');
    const admin = toActor(adminUser);
    const mis = toActor(await ensureUser({ name: 'MIS (Supervisor)', username: 'mis', role: ROLES.SUPERVISOR, email: 'mis@example.com' }));
    const store = toActor(await ensureUser({ name: 'Store (Operator)', username: 'store', role: ROLES.OPERATOR, email: 'store@example.com' }));
    const actors = { admin, mis };

    // ── Reels ────────────────────────────────────────
    const codes = new Map((await MasterCode.find().lean()).map((m) => [m.master_code, m]));
    const reels = [];
    for (let i = 0; i < REELS.length; i += 1) {
      const [code, size, weight, rate, sup, bought] = REELS[i];
      const mc = codes.get(code);
      if (!mc) throw new Error(`Master code ${code} is missing.`);
      const { reel } = await createReel({
        input: {
          reel_no: `R-${1001 + i}`,
          quality: mc.quality,
          bf: mc.bf,
          gsm: mc.gsm,
          size,
          max_weight: weight,
          rate_per_kg: rate,
          purchase_date: daysAgo(bought),
          master_code: mc.master_code,
          custom_fields: {},
          ...SUPPLIERS[sup],
        },
        actor: i % 3 === 0 ? admin : mis,
      });
      reels.push(reel);
    }
    console.log(`Created ${reels.length} reels (R-1001 to R-${1000 + reels.length})`);

    for (const [idx, station, left, usedAgo, by] of REEL_USAGE) {
      await recordUsage({
        id: reels[idx].id,
        input: { station, current_weight_entered: left, usage_date: daysAgo(usedAgo) },
        actor: actors[by],
      });
    }
    console.log(`Recorded ${REEL_USAGE.length} reel usage entries`);

    // Operator entries waiting for approval
    for (const [n, code, size, weight] of [[21, '3', 108, 790], [22, '10', 132, 1010]]) {
      const mc = codes.get(code);
      await createReel({
        input: {
          reel_no: `R-${1000 + n}`, quality: mc.quality, bf: mc.bf, gsm: mc.gsm, size, max_weight: weight,
          rate_per_kg: 45, purchase_date: daysAgo(0), master_code: mc.master_code, custom_fields: {}, ...SUPPLIERS.B,
        },
        actor: store,
      });
    }
    await recordUsage({ id: reels[11].id, input: { station: 'E-Flute', current_weight_entered: 520, usage_date: daysAgo(0) }, actor: store });
    console.log('Added 2 new reels and 1 usage entry by the Operator (waiting for approval)');

    // ── Sheets ───────────────────────────────────────
    const sheets = [];
    for (let i = 0; i < SHEETS.length; i += 1) {
      const res = await createSheet({
        input: { ...SHEETS[i], received_date: daysAgo(40 - i * 5) },
        actor: i % 2 === 0 ? admin : mis,
      });
      sheets.push(res.sheet || res);
    }
    console.log(`Created ${sheets.length} sheet lots`);

    const sheetId = (s) => s.id || s._id;
    const cuts = [
      [0, 1500, 'Offset Printing', 'JC-101', mis],
      [0, 1200, 'Die Cutting', 'JC-108', mis],
      [1, 2500, 'Offset Printing', 'JC-112', admin], // fully used
      [2, 2000, 'Offset Printing', 'JC-115', mis],
      [4, 1800, 'Die Cutting', 'JC-121', mis],
      [5, 3000, 'Pasting', 'JC-126', admin],
      [6, 600, 'Offset Printing', 'JC-130', mis],
    ];
    for (const [idx, qty, station, job, actor] of cuts) {
      await recordSheetUsage({ id: sheetId(sheets[idx]), input: { consumed_quantity: qty, station, job_card_no: job, notes: '' }, actor });
    }
    await returnSheetStock({ id: sheetId(sheets[5]), input: { returned_quantity: 250, reason: 'Unused sheets returned from pasting' }, actor: mis });
    await adjustSheetStock({ id: sheetId(sheets[3]), input: { new_quantity: 3460, reason: 'Physical stock count' }, actor: admin });
    console.log(`Recorded ${cuts.length} cut/outward entries, 1 return and 1 stock adjustment`);

    for (const s of OPERATOR_SHEETS) {
      await createSheet({ input: { ...s, received_date: daysAgo(0) }, actor: store });
    }
    await recordSheetUsage({ id: sheetId(sheets[7]), input: { consumed_quantity: 400, station: 'Offset Printing', job_card_no: 'JC-140', notes: '' }, actor: store });
    console.log('Added 2 sheet inwards and 1 cut entry by the Operator (waiting for approval)');

    // ── Purchase orders ──────────────────────────────
    const approved = await createPurchaseOrder({
      input: {
        po_date: daysAgo(12), delivery_date: daysAgo(2), payment_terms: '30 days credit',
        supplier_name: 'Krishna Board & Paper Co.', contact_person: 'Mr. R. Verma', phone_email: '9000000001 / sales@example.com',
        notes: 'Deliver to main store',
        items: [
          { client_name: 'Mahadev Foods', job_name: 'Namkeen Carton 200g', deckle: 58.5, cutting: 74.5, gsm: 300, ordered_quantity: 4000 },
          { client_name: 'Mahadev Foods', job_name: 'Biscuit Outer Box', deckle: 70, cutting: 100, gsm: 350, ordered_quantity: 2500 },
        ],
      },
      actor: store,
    });
    await submitPurchaseOrderForApproval({ id: approved.id || approved._id, actor: store });
    await approvePurchaseOrder({ id: approved.id || approved._id, actor: mis });

    const pending = await createPurchaseOrder({
      input: {
        po_date: daysAgo(1), delivery_date: daysAhead(10), payment_terms: '45 days credit',
        supplier_name: 'Balaji Paper Agency', contact_person: 'Mr. S. Gupta', phone_email: '9000000002 / orders@example.com',
        notes: '',
        items: [
          { client_name: 'Sunrise Pharma', job_name: 'Tablet Mono Carton', deckle: 63.5, cutting: 91.4, gsm: 300, ordered_quantity: 5000 },
          { client_name: 'Sunrise Pharma', job_name: 'Syrup Bottle Carton', deckle: 50.8, cutting: 76.2, gsm: 350, ordered_quantity: 3000 },
          { client_name: 'Sunrise Pharma', job_name: 'Ointment Tube Carton', deckle: 40.5, cutting: 55.5, gsm: 300, ordered_quantity: 2500 },
        ],
      },
      actor: store,
    });
    await submitPurchaseOrderForApproval({ id: pending.id || pending._id, actor: store });

    await createPurchaseOrder({
      input: {
        po_date: daysAgo(0), delivery_date: daysAhead(15), payment_terms: 'Advance',
        supplier_name: 'Om Sai Kraft Suppliers', contact_person: '', phone_email: '',
        notes: 'Draft — confirm rates before submitting',
        items: [
          { client_name: 'Royal Sweets', job_name: 'Mithai Box 1kg', deckle: 66, cutting: 96.5, gsm: 400, ordered_quantity: 1500 },
        ],
      },
      actor: admin,
    });
    console.log('Created 3 purchase orders (approved, waiting for approval, draft)');

    console.log('\nDemo data loaded.');
    console.log(`Demo logins: "store" (Operator) and "mis" (Supervisor), password: ${DEMO_PASSWORD}`);
  } catch (error) {
    console.error('Demo seed failed:', error.message);
    exitCode = 1;
  } finally {
    await disconnectDb();
    process.exit(exitCode);
  }
}

run();

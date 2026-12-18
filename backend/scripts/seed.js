/**
 * Prepares a fresh Rewati database with:
 *   - system settings
 *   - the Rewati master code list (see src/modules/reels/services/masterCode.service.js)
 *   - one Admin user (from SEED_ADMIN_* variables)
 *
 * No stock is created: reels, sheets and purchase orders are entered in the app.
 *
 * Usage: npm run seed
 */
import { connectDb, disconnectDb } from '../src/core/database/db.js';
import { env } from '../src/core/config/env.js';
import { ROLES } from '../src/core/constants/roles.js';
import { hashPassword } from '../src/core/utils/password.js';
import { User } from '../src/modules/users/models/user.model.js';
import { ensureSettings } from '../src/modules/settings/services/setting.service.js';
import { ensureInitialMasterCodes } from '../src/modules/reels/services/masterCode.service.js';

async function ensureSeedAdmin() {
  const username = env.SEED_ADMIN_USERNAME.toLowerCase().trim();
  let admin = await User.findOne({ username });
  if (admin) {
    console.log(`Admin user "${username}" already exists.`);
    return admin;
  }
  const password = env.SEED_ADMIN_PASSWORD;
  admin = await User.create({
    name: env.SEED_ADMIN_NAME,
    username,
    email: env.SEED_ADMIN_EMAIL.toLowerCase().trim(),
    password_hash: await hashPassword(password),
    plain_password: password,
    role: ROLES.ADMIN,
    is_active: true,
    must_change_password: false,
  });
  console.log(`Created Admin user "${username}".`);
  return admin;
}

async function run() {
  let exitCode = 0;
  try {
    await connectDb();
    await ensureSettings();
    await ensureInitialMasterCodes();
    console.log('Settings and master codes are in place.');

    const admin = await ensureSeedAdmin();

    console.log('\nSeed complete.');
    console.log(`Sign in as "${admin.username}" with SEED_ADMIN_PASSWORD from backend/.env.`);
  } catch (error) {
    console.error('Seed failed:', error.message);
    exitCode = 1;
  } finally {
    await disconnectDb();
    process.exit(exitCode);
  }
}

run();

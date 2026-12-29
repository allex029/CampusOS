#!/usr/bin/env node
/**
 * Grant or revoke CampusOS admin role for an existing user by email.
 * Usage:
 *   node scripts/set-admin.js grant user@example.com
 *   node scripts/set-admin.js revoke user@example.com
 */
import 'dotenv/config';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { User } from '../src/models/User.js';

const [, , action, rawEmail] = process.argv;
const email = String(rawEmail || '').trim().toLowerCase();

if (!['grant', 'revoke'].includes(action) || !email || !email.includes('@')) {
  console.error('Usage: node scripts/set-admin.js <grant|revoke> <email>');
  process.exit(1);
}

await connectDB();
try {
  const nextRole = action === 'grant' ? 'admin' : 'student';
  const user = await User.findOneAndUpdate(
    { email },
    { $set: { role: nextRole } },
    { returnDocument: 'after' },
  );

  if (!user) {
    console.error(`User not found for email: ${email}. Sign in once with that account first.`);
    process.exitCode = 1;
  } else {
    console.log(`Updated ${email} -> role="${user.role}" (id=${user._id})`);
  }
} finally {
  await disconnectDB();
}

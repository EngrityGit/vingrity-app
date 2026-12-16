import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { db, closeDb } from './index';

/** Creates the first administrator when the users table is empty. */
export async function seedAdminIfEmpty() {
  const row = await db.get<{ count: number }>('SELECT COUNT(*) AS count FROM users');
  if (row && row.count > 0) return;
  const email = (process.env.ADMIN_EMAIL || 'admin@vingrity.com').toLowerCase();
  const generated = !process.env.ADMIN_PASSWORD;
  const password = process.env.ADMIN_PASSWORD || crypto.randomBytes(9).toString('base64url');
  await db.run(`INSERT INTO users (id, email, password_hash, name, role, requested_role, status, cert_level, must_change_password)
    VALUES (?, ?, ?, 'Administrator', 'admin', 'admin', 'approved', 'Level III', ?)`, [uuidv4(), email, await bcrypt.hash(password, 12), generated]);
  console.log('────────────────────────────────────────────────────────');
  console.log(' First-run administrator account created');
  console.log(`   Email:    ${email}`);
  if (generated) console.log(`   Password: ${password}   (shown once, you will be asked to change it)`);
  console.log('────────────────────────────────────────────────────────');
}

/** Starter list of common codes. Admins can edit, add or remove everything from the Library page. */
export async function seedLibraryOnce() {
  if (await db.get("SELECT 1 FROM settings WHERE key = 'library_seeded'")) return;
  const E = 'examination_std', A = 'acceptance_std';
  const rows: [string, string, string, string | null, string[]][] = [
    [E, 'ASME', 'ASME V Article 2', 'Radiographic examination', ['RT']],
    [E, 'ASME', 'ASME V Article 4', 'Ultrasonic examination, welds', ['UT']],
    [E, 'ASME', 'ASME V Article 6', 'Liquid penetrant examination', ['PT']],
    [E, 'ASME', 'ASME V Article 7', 'Magnetic particle examination', ['MT']],
    [E, 'ASME', 'ASME V Article 9', 'Visual examination', ['VT']],
    [E, 'ASTM', 'ASTM E 164', 'Contact ultrasonic examination of weldments', ['UT']],
    [E, 'ASTM', 'ASTM E 165', 'Liquid penetrant testing', ['PT']],
    [E, 'ASTM', 'ASTM E 709', 'Guide for magnetic particle testing', ['MT']],
    [E, 'ASTM', 'ASTM E 1444', 'Magnetic particle testing', ['MT']],
    [E, 'CSA', 'CSA W59', 'Welded steel construction', []],
    [E, 'CSA', 'CSA W59, Sect 8.2', null, []],
    [E, 'AWS', 'AWS D1.1', 'Structural welding code, steel', []],
    [E, 'AWS', 'AWS D1.1, Sect 6, Part F', null, []],
    [E, 'AWS', 'AWS D1.5', 'Bridge welding code', []],
    [E, 'ISO', 'ISO 17638', 'Magnetic particle testing of welds', ['MT']],
    [E, 'ISO', 'ISO 3452-1', 'Penetrant testing', ['PT']],
    [E, 'ISO', 'ISO 17640', 'Ultrasonic testing of welded joints', ['UT']],
    [E, 'ISO', 'ISO 17637', 'Visual testing of fusion-welded joints', ['VT']],
    [A, 'ASME', 'ASME I', 'Power boilers', []],
    [A, 'ASME', 'ASME VIII, Div 1, App 8', null, []],
    [A, 'ASME', 'ASME VIII, Div 2, Sect 7.5.7.2', null, []],
    [A, 'ASME', 'ASME B31.1', 'Power piping', []],
    [A, 'ASME', 'ASME B31.3', 'Process piping', []],
    [A, 'CSA', 'CSA W59', null, []],
    [A, 'CSA', 'CSA W59, Sect 11', null, []],
    [A, 'CSA', 'CSA W59, Sect 12', null, []],
    [A, 'CSA', 'CSA Z662', 'Oil and gas pipeline systems', []],
    [A, 'AWS', 'AWS D1.1', null, []],
    [A, 'AWS', 'AWS D1.5', null, []],
    [A, 'API', 'API 1104', 'Welding of pipelines and related facilities', []],
    [A, 'ISO', 'ISO 5817', 'Quality levels for imperfections', []],
    [A, 'ISO', 'ISO 23278', 'Magnetic particle acceptance levels', ['MT']],
    [A, 'ISO', 'ISO 23277', 'Penetrant acceptance levels', ['PT']],
    [A, 'ISO', 'ISO 11666', 'Ultrasonic acceptance levels', ['UT']],
  ];
  await db.tx(async t => {
    for (const [kind, category, code, title, methods] of rows)
      await t.run('INSERT INTO library_items (id, kind, category, code, title, methods) VALUES (?, ?, ?, ?, ?, ?)', [uuidv4(), kind, category, code, title, JSON.stringify(methods)]);
    await t.run("INSERT INTO settings (key, value) VALUES ('library_seeded', 'true'::jsonb)");
  });
}

if (require.main === module) {
  (async () => { await seedAdminIfEmpty(); await seedLibraryOnce(); await closeDb(); })().catch(e => { console.error(e.message); process.exit(1); });
}

import { createCsv } from './csv';
import { userColumns, userRows } from './dashboardDetails';

test('CSV preserves Unicode, commas, quotes, and newlines while escaping Excel formulas', () => {
  const columns = [{ label: 'Name', value: (row) => row.name }, { label: 'Phone', value: (row) => row.phone, text: true }];
  const csv = createCsv(columns, [{ name: 'आदित्य, "Jha"\nNagpur', phone: '+919999001234' }, { name: '=HYPERLINK("bad")' }]);
  expect(csv.startsWith('\uFEFF')).toBe(true);
  expect(csv).toContain('"आदित्य, ""Jha""\nNagpur"');
  expect(csv).toContain('"\'+919999001234"');
  expect(csv).toContain('"\'=HYPERLINK(""bad"")"');
  expect(csv).toContain('\r\n');
});

test('user exports include all addresses and users without addresses', () => {
  const rows = userRows([{ userId: 'one', addresses: [{ line1: 'Home' }, { line1: 'Work' }] }, { userId: 'two', addresses: [] }]);
  expect(rows).toHaveLength(3);
  const csv = createCsv(userColumns, rows);
  expect(csv).toContain('"Home"');
  expect(csv).toContain('"Work"');
  expect(csv).toContain('"two"');
});

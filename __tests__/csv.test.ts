import { toCsv } from '@/lib/csv';

const BOM = '﻿';

describe('toCsv', () => {
  it('writes a BOM, semicolons and CRLF, for Excel in a French locale', () => {
    const csv = toCsv(['pnr', 'amount'], [{ pnr: 'TKX1', amount: 5000 }], { pnr: 'Réf.', amount: 'Montant' });
    expect(csv).toBe(`${BOM}Réf.;Montant\r\nTKX1;5000\r\n`);
  });

  it('quotes cells containing the separator, quotes or line breaks', () => {
    const csv = toCsv(['note'], [{ note: 'Abidjan; gare "nord"' }, { note: 'a\nb' }]);
    expect(csv.split('\r\n')[1]).toBe('"Abidjan; gare ""nord"""');
    expect(csv.split('\r\n')[2]).toBe('"a\nb"');
  });

  it('neutralises text that a spreadsheet would run as a formula', () => {
    const csv = toCsv(['name'], [{ name: '=HYPERLINK("x")' }, { name: '@SUM(A1)' }]);
    expect(csv).toContain(`'=HYPERLINK`);
    expect(csv).toContain(`'@SUM`);
  });

  it('leaves negative amounts alone, as numbers or as text', () => {
    const csv = toCsv(['amount', 'text'], [{ amount: -360, text: '-4050.000' }]);
    expect(csv.split('\r\n')[1]).toBe('-360;-4050.000');
  });

  it('writes empty cells for missing values and follows the column order', () => {
    const csv = toCsv(['b', 'a'], [{ a: 1 }]);
    expect(csv.split('\r\n')[1]).toBe(';1');
  });
});

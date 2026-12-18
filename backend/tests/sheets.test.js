import { test, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'module';
import {
  calculateSheetArea,
  calculateSingleSheetWeight,
  calculateTotalWeight,
  calculateRemainingWeight,
  calculateConsumedWeight,
  deriveSheetStatus,
  validateSheetSpecs,
  roundTwoDecimals,
} from '../src/modules/sheets/utils/sheetCalculations.js';
import { parseSheetExcel } from '../src/modules/sheets/services/sheetImport.service.js';
import { SHEET_STATUS } from '../src/modules/sheets/constants/sheetStatus.js';

const XLSX = createRequire(import.meta.url)('xlsx');

describe('Sheet (Board Stock) Calculation Engine', () => {
  it('1. Calculates sheet area accurately in m²', () => {
    // 66 cm × 100 cm = 6,600 cm² = 0.66 m²
    assert.equal(calculateSheetArea(66, 100), 0.66);
    // 20.25 cm × 30.4 cm = 615.6 cm² = 0.0616 m²
    assert.equal(calculateSheetArea(20.25, 30.4), 0.0616);
    // Handles invalid / zero
    assert.equal(calculateSheetArea(0, 100), 0);
    assert.equal(calculateSheetArea(-10, 50), 0);
  });

  it('2. Calculates individual sheet weight in kg', () => {
    // (66 × 100 × 240) / 10,000,000 = 0.1584 kg
    assert.equal(calculateSingleSheetWeight(66, 100, 240), 0.1584);
    // (20.25 × 30.4 × 320) / 10,000,000 = 0.0196992 kg
    const w = calculateSingleSheetWeight(20.25, 30.4, 320);
    assert.ok(Math.abs(w - 0.0196992) < 0.000001);
  });

  it('3. Calculates total lot weight for integer and fractional dimensions', () => {
    // Row 1: MAHALAXMI (66 × 100 × 240 × 8640) / 10,000,000 = 1368.576 => 1368.58 kg
    assert.equal(calculateTotalWeight(66, 100, 240, 8640), 1368.58);

    // Row 2: RAJATDEEP (68 × 73.5 × 263 × 3888) / 10,000,000 = 511.0674... => 511.07 kg
    assert.equal(calculateTotalWeight(68, 73.5, 263, 3888), 511.07);

    // Row 3: (20.25 × 30.4 × 320 × 5200) / 10,000,000 = 102.4358... => 102.44 kg
    assert.equal(calculateTotalWeight(20.25, 30.4, 320, 5200), 102.44);

    // Row 37: LUMINOUS (73 × 81 × 280 × 18720) / 10,000,000 = 3099.358... => 3099.36 kg
    assert.equal(calculateTotalWeight(73, 81, 280, 18720), 3099.36);
  });

  it('4. Avoids subtraction drift: derived remaining + consumed weights reconcile cleanly', () => {
    const deckle = 66;
    const cutting = 100;
    const gsm = 240;
    const initialQty = 8640;
    const consumedQty = 3640;
    const remainingQty = initialQty - consumedQty; // 5000

    const totalWeight = calculateTotalWeight(deckle, cutting, gsm, initialQty); // 1368.58
    const consumedWeight = calculateConsumedWeight(deckle, cutting, gsm, consumedQty); // 576.58
    const remainingWeight = calculateRemainingWeight(deckle, cutting, gsm, remainingQty); // 792.00

    assert.equal(totalWeight, 1368.58);
    assert.equal(consumedWeight, 576.58);
    assert.equal(remainingWeight, 792.00);
    assert.equal(roundTwoDecimals(consumedWeight + remainingWeight), totalWeight);
  });

  it('5. Derives sheet lifecycle status correctly', () => {
    assert.equal(deriveSheetStatus(1000, 1000), SHEET_STATUS.AVAILABLE);
    assert.equal(deriveSheetStatus(500, 1000), SHEET_STATUS.PARTIALLY_CONSUMED);
    assert.equal(deriveSheetStatus(0, 1000), SHEET_STATUS.DEPLETED);
    assert.equal(deriveSheetStatus(-1, 1000), SHEET_STATUS.DEPLETED);
  });

  it('6. Validates sheet specifications and inputs', () => {
    const valid = validateSheetSpecs({ deckle: 66, cutting: 100, gsm: 240, quantity: 5000 });
    assert.equal(valid.valid, true);
    assert.equal(valid.errors.length, 0);

    const invalid = validateSheetSpecs({ deckle: -5, cutting: 0, gsm: 'invalid', quantity: 2.5 });
    assert.equal(invalid.valid, false);
    assert.ok(invalid.errors.length >= 3);
  });
});

describe('Board Stock Excel Register Parsing', () => {
  const buildWorkbook = () => {
    const rows = [
      ['Stock of Board on 15-03-2026'],
      ['S.No', 'PARTY NAMRE', 'Job Name', 'Quality', 'Dackle(cm)', 'Cutting(cm)', 'GSM', 'Qty', 'Total wt (kg)'],
      [1, 'PARTY ONE', 'Job A', 'duplex', 58.5, 74.5, 300, 2000, 261.5],
      [2, 'PARTY TWO', '', 'fbb', 20.25, 30.4, 320, 1584, 31.2],
      [3, 'PARTY ONE & PARTY TWO', 'Job C', 'sbs', 63.5, 91.4, 350, 1500, 304.71],
      ['TOTAL', '', '', '', '', '', '', 5084, 597.41],
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'Stock');
    return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  };

  it('1. Parses rows, totals and the register date from a workbook buffer', () => {
    const parsed = parseSheetExcel(buildWorkbook());

    // The TOTAL row is skipped
    assert.equal(parsed.rows.length, 3);
    assert.equal(parsed.totalExcelQty, 5084);
    assert.ok(Math.abs(parsed.totalExcelWt - 597.41) < 0.01);
    assert.equal(parsed.effectiveDate.toISOString().slice(0, 10), '2026-03-15');
  });

  it('2. Preserves special cases without dropping data', () => {
    const parsed = parseSheetExcel(buildWorkbook());

    // Blank job name handled
    const two = parsed.rows.find((r) => r.party_name === 'PARTY TWO');
    assert.ok(two);
    assert.equal(two.job_name, '');
    assert.equal(two.quantity, 1584);

    // Combined party name preserved
    const combined = parsed.rows.find((r) => r.party_name.includes('&'));
    assert.equal(combined.party_name, 'PARTY ONE & PARTY TWO');

    // Fractional dimensions preserved and quality upper-cased
    assert.equal(two.deckle, 20.25);
    assert.equal(two.cutting, 30.4);
    assert.equal(two.gsm, 320);
    assert.equal(two.quality, 'FBB');

    // Weight is recalculated with the standard formula
    const one = parsed.rows.find((r) => r.source_sno === 1);
    assert.equal(one.calculated_weight, calculateTotalWeight(58.5, 74.5, 300, 2000));
  });
});

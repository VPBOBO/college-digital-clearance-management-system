import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { compareCatalogs } from './catalog-comparator.js';

function emptyCatalog(overrides = {}) {
  return {
    relations: [],
    columns: [],
    constraints: [],
    indexes: [],
    triggers: [],
    functions: [],
    sequences: [],
    ...overrides
  };
}

describe('TD-R09 PostgreSQL catalog comparator', () => {
  test('detects generated-column expression changes', () => {
    const expected = emptyCatalog({
      columns: [{ table_name: 'sample', column_name: 'generated_value', is_generated: 'ALWAYS', generation_expression: '(source_value + 1)' }]
    });
    const actual = emptyCatalog({
      columns: [{ table_name: 'sample', column_name: 'generated_value', is_generated: 'ALWAYS', generation_expression: '(source_value + 2)' }]
    });

    const result = compareCatalogs(expected, actual);
    assert.equal(result.equivalent, false);
    assert.ok(result.differences.some((difference) => difference.property === 'generation_expression'));
  });

  test('detects trigger definition changes even when trigger enabled state is unchanged', () => {
    const expected = emptyCatalog({
      triggers: [{ table_name: 'sample', tgname: 'sample_audit', tgenabled: 'O', tgtype: 7, trigger_def: 'CREATE TRIGGER sample_audit AFTER INSERT ON sample FOR EACH ROW EXECUTE FUNCTION audit_row()' }]
    });
    const actual = emptyCatalog({
      triggers: [{ table_name: 'sample', tgname: 'sample_audit', tgenabled: 'O', tgtype: 7, trigger_def: 'CREATE TRIGGER sample_audit AFTER UPDATE ON sample FOR EACH ROW EXECUTE FUNCTION audit_row()' }]
    });

    const result = compareCatalogs(expected, actual);
    assert.equal(result.equivalent, false);
    assert.ok(result.differences.some((difference) => difference.property === 'trigger_def'));
  });

  test('detects validation-state and constraint-definition differences', () => {
    const expected = emptyCatalog({
      constraints: [{ table_name: 'sample', conname: 'sample_check', contype: 'c', convalidated: true, check_expression: '(value > 0)', constraint_definition: 'CHECK ((value > 0))' }]
    });
    const actual = emptyCatalog({
      constraints: [{ table_name: 'sample', conname: 'sample_check', contype: 'c', convalidated: false, check_expression: '(value > 0)', constraint_definition: 'CHECK ((value > 0)) NOT VALID' }]
    });

    const result = compareCatalogs(expected, actual);
    assert.equal(result.equivalent, false);
    assert.ok(result.differences.some((difference) => difference.property === 'convalidated'));
    assert.ok(result.differences.some((difference) => difference.property === 'constraint_definition'));
  });
});

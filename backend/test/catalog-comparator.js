/**
 * Structured PostgreSQL catalog comparison for TD-R09 rollback/equivalence tests.
 * Covers public relations, columns, constraints, indexes, triggers, functions,
 * and sequence definitions. Sequence current values are intentionally excluded
 * because they are data state, not schema definition.
 */

export async function extractCatalogMetadata(clientOrPool) {
  const isPool = typeof clientOrPool.totalCount === 'number' || typeof clientOrPool.idleCount === 'number';
  const client = isPool ? await clientOrPool.connect() : clientOrPool;

  try {
    // A pg Client executes one query at a time. Keep these catalog reads
    // sequential when using a checked-out client to avoid overlapping-query
    // deprecation warnings and preserve deterministic error handling.
    const relationsResult = await client.query(`
        SELECT c.relname AS relation_name,
               c.relkind,
               c.relpersistence,
               c.relrowsecurity,
               c.relforcerowsecurity,
               c.relreplident,
               COALESCE(array_to_string(c.reloptions, ','), '') AS reloptions
          FROM pg_class c
          JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'public'
           AND c.relkind IN ('r', 'p', 'v', 'm', 'S', 'f')
         ORDER BY c.relname;
      `);
    const colsResult = await client.query(`
        SELECT table_name,
               column_name,
               data_type,
               udt_schema,
               udt_name,
               character_maximum_length,
               numeric_precision,
               numeric_scale,
               datetime_precision,
               is_nullable,
               column_default,
               collation_name,
               is_identity,
               identity_generation,
               is_generated,
               generation_expression
          FROM information_schema.columns
         WHERE table_schema = 'public'
         ORDER BY table_name, column_name;
      `);
    const constraintsResult = await client.query(`
        SELECT c.conname,
               c.contype,
               c.conrelid::regclass::text AS table_name,
               CASE WHEN c.confrelid = 0 THEN NULL ELSE c.confrelid::regclass::text END AS foreign_table_name,
               c.confupdtype,
               c.confdeltype,
               c.confmatchtype,
               c.convalidated,
               c.condeferrable,
               c.condeferred,
               c.conislocal,
               c.coninhcount,
               c.connoinherit,
               ARRAY(
                 SELECT a.attname
                   FROM unnest(c.conkey) WITH ORDINALITY AS conkey_item(attnum, ord)
                   JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = conkey_item.attnum
                  ORDER BY conkey_item.ord
               ) AS columns,
               ARRAY(
                 SELECT a.attname
                   FROM unnest(c.confkey) WITH ORDINALITY AS conkey_item(attnum, ord)
                   JOIN pg_attribute a ON a.attrelid = c.confrelid AND a.attnum = conkey_item.attnum
                  ORDER BY conkey_item.ord
               ) AS foreign_columns,
               CASE
                 WHEN c.contype = 'c' THEN pg_get_expr(c.conbin, c.conrelid)
                 ELSE NULL
               END AS check_expression,
               pg_get_constraintdef(c.oid, false) AS constraint_definition
          FROM pg_constraint c
          JOIN pg_namespace n ON n.oid = c.connamespace
         WHERE n.nspname = 'public'
         ORDER BY c.conrelid::regclass::text, c.conname;
      `);
    const indexesResult = await client.query(`
        SELECT schemaname, tablename, indexname, indexdef
          FROM pg_indexes
         WHERE schemaname = 'public'
         ORDER BY tablename, indexname;
      `);
    const triggersResult = await client.query(`
        SELECT t.tgname,
               c.relname AS table_name,
               t.tgenabled,
               t.tgtype,
               pg_get_triggerdef(t.oid, false) AS trigger_def
          FROM pg_trigger t
          JOIN pg_class c ON c.oid = t.tgrelid
          JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'public' AND NOT t.tgisinternal
         ORDER BY c.relname, t.tgname;
      `);
    const functionsResult = await client.query(`
        SELECT p.proname,
               pg_get_function_identity_arguments(p.oid) AS identity_arguments,
               pg_get_function_result(p.oid) AS result_type,
               p.prokind,
               l.lanname AS language,
               p.provolatile,
               p.proisstrict,
               p.prosecdef,
               pg_get_functiondef(p.oid) AS function_def
          FROM pg_proc p
          JOIN pg_namespace n ON n.oid = p.pronamespace
          JOIN pg_language l ON l.oid = p.prolang
         WHERE n.nspname = 'public'
         ORDER BY p.proname, identity_arguments;
      `);
    const sequencesResult = await client.query(`
        SELECT c.relname AS sequence_name,
               s.seqtypid::regtype::text AS data_type,
               s.seqstart AS start_value,
               s.seqincrement AS increment_by,
               s.seqmax AS max_value,
               s.seqmin AS min_value,
               s.seqcache AS cache_size,
               s.seqcycle AS cycle,
               owner.relname AS owned_by_table,
               owner_col.attname AS owned_by_column
          FROM pg_class c
          JOIN pg_namespace n ON n.oid = c.relnamespace
          JOIN pg_sequence s ON s.seqrelid = c.oid
          LEFT JOIN pg_depend d
            ON d.classid = 'pg_class'::regclass
           AND d.objid = c.oid
           AND d.refclassid = 'pg_class'::regclass
           AND d.deptype IN ('a', 'i')
          LEFT JOIN pg_class owner ON owner.oid = d.refobjid
          LEFT JOIN pg_attribute owner_col
            ON owner_col.attrelid = owner.oid
           AND owner_col.attnum = d.refobjsubid
         WHERE n.nspname = 'public' AND c.relkind = 'S'
         ORDER BY c.relname;
      `);

    return {
      relations: relationsResult.rows,
      columns: colsResult.rows,
      constraints: constraintsResult.rows,
      indexes: indexesResult.rows,
      triggers: triggersResult.rows,
      functions: functionsResult.rows,
      sequences: sequencesResult.rows
    };
  } finally {
    if (isPool) client.release();
  }
}

function compareMap({ refItems, targetItems, keyOf, label, properties, arrayProperties = [] }) {
  const differences = [];
  const refMap = new Map(refItems.map((item) => [keyOf(item), item]));
  const targetMap = new Map(targetItems.map((item) => [keyOf(item), item]));

  for (const [key, refItem] of refMap) {
    const targetItem = targetMap.get(key);
    if (!targetItem) {
      differences.push({ type: `MISSING_${label}`, key });
      continue;
    }

    for (const property of properties) {
      if (refItem[property] !== targetItem[property]) {
        differences.push({
          type: `${label}_PROPERTY_MISMATCH`,
          key,
          property,
          expected: refItem[property],
          actual: targetItem[property]
        });
      }
    }

    for (const property of arrayProperties) {
      if (JSON.stringify(refItem[property]) !== JSON.stringify(targetItem[property])) {
        differences.push({
          type: `${label}_ARRAY_MISMATCH`,
          key,
          property,
          expected: refItem[property],
          actual: targetItem[property]
        });
      }
    }
  }

  for (const key of targetMap.keys()) {
    if (!refMap.has(key)) differences.push({ type: `EXTRA_${label}`, key });
  }

  return differences;
}

export function compareCatalogs(refCatalog, targetCatalog) {
  const differences = [];

  differences.push(...compareMap({
    refItems: refCatalog.relations ?? [],
    targetItems: targetCatalog.relations ?? [],
    keyOf: (item) => item.relation_name,
    label: 'RELATION',
    properties: ['relkind', 'relpersistence', 'relrowsecurity', 'relforcerowsecurity', 'relreplident', 'reloptions']
  }));

  differences.push(...compareMap({
    refItems: refCatalog.columns,
    targetItems: targetCatalog.columns,
    keyOf: (item) => `${item.table_name}.${item.column_name}`,
    label: 'COLUMN',
    properties: [
      'data_type', 'udt_schema', 'udt_name', 'character_maximum_length',
      'numeric_precision', 'numeric_scale', 'datetime_precision', 'is_nullable',
      'column_default', 'collation_name', 'is_identity', 'identity_generation',
      'is_generated', 'generation_expression'
    ]
  }));

  differences.push(...compareMap({
    refItems: refCatalog.constraints,
    targetItems: targetCatalog.constraints,
    keyOf: (item) => `${item.table_name}.${item.conname}`,
    label: 'CONSTRAINT',
    properties: [
      'contype', 'table_name', 'foreign_table_name', 'confupdtype', 'confdeltype',
      'confmatchtype', 'convalidated', 'condeferrable', 'condeferred',
      'conislocal', 'coninhcount', 'connoinherit', 'check_expression',
      'constraint_definition'
    ],
    arrayProperties: ['columns', 'foreign_columns']
  }));

  differences.push(...compareMap({
    refItems: refCatalog.indexes,
    targetItems: targetCatalog.indexes,
    keyOf: (item) => `${item.schemaname}.${item.tablename}.${item.indexname}`,
    label: 'INDEX',
    properties: ['indexdef']
  }));

  differences.push(...compareMap({
    refItems: refCatalog.triggers,
    targetItems: targetCatalog.triggers,
    keyOf: (item) => `${item.table_name}.${item.tgname}`,
    label: 'TRIGGER',
    properties: ['tgenabled', 'tgtype', 'trigger_def']
  }));

  differences.push(...compareMap({
    refItems: refCatalog.functions,
    targetItems: targetCatalog.functions,
    keyOf: (item) => `${item.proname}(${item.identity_arguments})`,
    label: 'FUNCTION',
    properties: ['result_type', 'prokind', 'language', 'provolatile', 'proisstrict', 'prosecdef', 'function_def']
  }));

  differences.push(...compareMap({
    refItems: refCatalog.sequences ?? [],
    targetItems: targetCatalog.sequences ?? [],
    keyOf: (item) => item.sequence_name,
    label: 'SEQUENCE',
    properties: [
      'data_type', 'start_value', 'increment_by', 'max_value', 'min_value',
      'cache_size', 'cycle', 'owned_by_table', 'owned_by_column'
    ]
  }));

  return {
    equivalent: differences.length === 0,
    differences
  };
}

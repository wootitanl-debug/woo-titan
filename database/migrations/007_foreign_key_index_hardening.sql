BEGIN;

-- Woo Titan Migration 007: Foreign-Key Index Hardening
-- Creates a B-tree index for each foreign key in the six application schemas
-- that is not already covered by a valid, ready, non-partial B-tree index.
-- Existing indexes and constraints are not dropped or modified.

DO $migration$
DECLARE
    fk RECORD;
    column_list TEXT;
    new_index_name TEXT;
    indexes_created INTEGER := 0;
BEGIN
    FOR fk IN
        SELECT
            con.oid AS constraint_oid,
            con.conrelid AS table_oid,
            ns.nspname AS schema_name,
            tbl.relname AS table_name,
            con.conname AS constraint_name,
            con.conkey AS key_columns
        FROM pg_constraint con
        JOIN pg_class tbl
            ON tbl.oid = con.conrelid
        JOIN pg_namespace ns
            ON ns.oid = tbl.relnamespace
        WHERE con.contype = 'f'
          AND ns.nspname IN (
              'identity',
              'finance',
              'game',
              'operations',
              'security',
              'system'
          )
          AND NOT EXISTS (
              SELECT 1
              FROM pg_index idx
              JOIN pg_class idx_table
                  ON idx_table.oid = idx.indexrelid
              JOIN pg_am am
                  ON am.oid = idx_table.relam
              WHERE idx.indrelid = con.conrelid
                AND idx.indisvalid
                AND idx.indisready
                AND idx.indpred IS NULL
                AND am.amname = 'btree'
                AND con.conkey <@ ARRAY(
                    SELECT idx.indkey[position]::SMALLINT
                    FROM generate_series(
                        0,
                        idx.indnkeyatts - 1
                    ) AS position
                )
          )
        ORDER BY ns.nspname, tbl.relname, con.conname
    LOOP
        SELECT string_agg(format('%I', att.attname), ', ' ORDER BY key_column.ordinality)
        INTO column_list
        FROM unnest(fk.key_columns) WITH ORDINALITY AS key_column(attnum, ordinality)
        JOIN pg_attribute att
            ON att.attrelid = fk.table_oid
           AND att.attnum = key_column.attnum
           AND NOT att.attisdropped;

        new_index_name :=
            left('idx_fk_' || fk.constraint_name, 48)
            || '_'
            || substr(md5(fk.table_oid::TEXT || ':' || fk.constraint_oid::TEXT), 1, 10);

        EXECUTE format(
            'CREATE INDEX IF NOT EXISTS %I ON %I.%I USING btree (%s)',
            new_index_name,
            fk.schema_name,
            fk.table_name,
            column_list
        );

        indexes_created := indexes_created + 1;
    END LOOP;

    RAISE NOTICE 'Woo Titan FK index hardening created % index(es).', indexes_created;
END
$migration$;

COMMIT;

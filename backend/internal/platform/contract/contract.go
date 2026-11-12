// Package contract prints a deterministic snapshot of the tables and views the
// current database role can read in some schemas. The snapshot of the other
// app's public views is committed, fed to sqlc, and checked by the database
// tests, so a change on the other side is noticed here instead of in production.
package contract

import (
	"context"
	"fmt"
	"regexp"
	"sort"
	"strings"

	"github.com/jackc/pgx/v5"
)

// Querier is the part of a pgx connection or pool the snapshot needs.
type Querier interface {
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
}

// Column is one column of a readable table or view.
type Column struct {
	Schema string
	Table  string
	Name   string
	// Type is the type as format_type prints it, with extension types
	// already qualified by their schema.
	Type string
}

// columnsSQL lists every column of every table or view in the given schemas
// that the current role may SELECT, in column order. type_schema is the schema
// of the column's type (or of the element type for arrays).
const columnsSQL = `
SELECT n.nspname, c.relname, a.attname,
       pg_catalog.format_type(a.atttypid, a.atttypmod),
       coalesce(en.nspname, tn.nspname)
FROM pg_catalog.pg_class c
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
JOIN pg_catalog.pg_attribute a ON a.attrelid = c.oid
JOIN pg_catalog.pg_type t ON t.oid = a.atttypid
JOIN pg_catalog.pg_namespace tn ON tn.oid = t.typnamespace
LEFT JOIN pg_catalog.pg_type et ON et.oid = t.typelem AND t.typcategory = 'A'
LEFT JOIN pg_catalog.pg_namespace en ON en.oid = et.typnamespace
WHERE n.nspname = ANY($1)
  AND c.relkind IN ('r', 'v', 'p')
  AND pg_catalog.has_table_privilege(current_user, c.oid, 'SELECT')
  AND a.attnum > 0 AND NOT a.attisdropped
ORDER BY n.nspname, c.relname, a.attnum`

// Snapshot returns the snapshot text for schemas, led by the header comment.
func Snapshot(ctx context.Context, q Querier, schemas []string, header string) (string, error) {
	rows, err := q.Query(ctx, columnsSQL, schemas)
	if err != nil {
		return "", fmt.Errorf("list columns: %w", err)
	}
	defer rows.Close()
	var cols []Column
	for rows.Next() {
		var c Column
		var typeSchema string
		if err := rows.Scan(&c.Schema, &c.Table, &c.Name, &c.Type, &typeSchema); err != nil {
			return "", fmt.Errorf("scan column: %w", err)
		}
		c.Type = qualifyType(c.Type, typeSchema)
		cols = append(cols, c)
	}
	if err := rows.Err(); err != nil {
		return "", fmt.Errorf("read columns: %w", err)
	}
	return Render(cols, schemas, header), nil
}

// qualifyType puts the schema in front of a type that lives outside
// pg_catalog, unless format_type already did (it does when the schema is not
// on the search path).
func qualifyType(formatted, typeSchema string) string {
	if typeSchema == "" || typeSchema == "pg_catalog" || typeSchema == "information_schema" {
		return formatted
	}
	if strings.HasPrefix(formatted, typeSchema+".") || strings.HasPrefix(formatted, `"`+typeSchema+`".`) {
		return formatted
	}
	return typeSchema + "." + formatted
}

var simpleIdent = regexp.MustCompile(`^[a-z_][a-z0-9_]*$`)

func ident(s string) string {
	if simpleIdent.MatchString(s) {
		return s
	}
	return `"` + strings.ReplaceAll(s, `"`, `""`) + `"`
}

// Render prints columns (already in column order within each table) as the
// snapshot text. It is pure, so it can be tested without a database.
func Render(cols []Column, schemas []string, header string) string {
	sortedSchemas := append([]string(nil), schemas...)
	sort.Strings(sortedSchemas)

	type key struct{ schema, table string }
	byTable := map[key][]Column{}
	var keys []key
	for _, c := range cols {
		k := key{c.Schema, c.Table}
		if _, ok := byTable[k]; !ok {
			keys = append(keys, k)
		}
		byTable[k] = append(byTable[k], c)
	}
	sort.SliceStable(keys, func(i, j int) bool {
		if keys[i].schema != keys[j].schema {
			return keys[i].schema < keys[j].schema
		}
		return keys[i].table < keys[j].table
	})

	var b strings.Builder
	b.WriteString(strings.TrimRight(header, "\n"))
	b.WriteString("\n\n")
	for _, s := range sortedSchemas {
		fmt.Fprintf(&b, "CREATE SCHEMA %s;\n", ident(s))
	}
	for _, k := range keys {
		fmt.Fprintf(&b, "\nCREATE TABLE %s.%s (\n", ident(k.schema), ident(k.table))
		tc := byTable[k]
		for i, c := range tc {
			sep := ","
			if i == len(tc)-1 {
				sep = ""
			}
			fmt.Fprintf(&b, "  %s %s%s\n", ident(c.Name), c.Type, sep)
		}
		b.WriteString(");\n")
	}
	return b.String()
}

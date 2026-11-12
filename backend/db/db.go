// Package db embeds this repo's migrations. The store owns only the commerce
// and analytics schemas; it never migrates a Mission Control schema.
package db

import "embed"

// Migrations holds migrations/*.sql, run by cmd/migrate.
//
//go:embed migrations
var Migrations embed.FS

// VersionTable is goose's bookkeeping table for this repo. Both apps share
// one database, so each keeps its own table, inside its own schema.
const VersionTable = "commerce.store_goose_db_version"

// Vikunja is a to-do list application to facilitate your life.
// Copyright 2018-present Vikunja and contributors. All rights reserved.
//
// This program is free software: you can redistribute it and/or modify
// it under the terms of the GNU Affero General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.
//
// This program is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU Affero General Public License for more details.
//
// You should have received a copy of the GNU Affero General Public License
// along with this program.  If not, see <https://www.gnu.org/licenses/>.

package branding

import (
	"fmt"
	"go/ast"
	"go/parser"
	"go/token"
	"io/fs"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// Literals which keep the upstream name on purpose: file, a part of the literal.
var goLiteralExceptions = map[string][]string{
	// Names the export file of Vikunja itself
	"pkg/modules/migration/errors.go":               {"Vikunja data file", "Vikunja version that is too old"},
	"pkg/modules/migration/vikunja-file/vikunja.go": {"[Vikunja File Import] ", "The Vikunja export is too large"},
	// Technical: path of the data directory
	"pkg/db/db.go": {"Vikunja"},
}

// TestGoStringLiteralsHaveNoProductName finds user visible texts which still
// carry the upstream name, for example after merging a new upstream version.
func TestGoStringLiteralsHaveNoProductName(t *testing.T) {
	files := []string{"../main.go"}
	err := filepath.WalkDir("../pkg", func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() {
			// The license package stays as upstream, the v2 texts only end up
			// in the OpenAPI document, which is branded when served.
			if path == filepath.FromSlash("../pkg/license") || path == filepath.FromSlash("../pkg/routes/api/v2") {
				return filepath.SkipDir
			}
			return nil
		}
		if strings.HasSuffix(path, ".go") && !strings.HasSuffix(path, "_test.go") {
			files = append(files, path)
		}
		return nil
	})
	require.NoError(t, err)

	var found []string
	for _, path := range files {
		found = append(found, literalsWithProductName(t, path)...)
	}
	assert.Empty(t, found, "use branding.Name() in these literals:\n%s", strings.Join(found, "\n"))
}

func literalsWithProductName(t *testing.T, path string) (found []string) {
	src, err := os.ReadFile(path)
	require.NoError(t, err)
	fset := token.NewFileSet()
	file, err := parser.ParseFile(fset, path, src, parser.ParseComments)
	require.NoError(t, err)
	// swag's header is not the standard one ast.IsGenerated recognises.
	header := string(src[:fset.Position(file.Package).Offset])
	if strings.Contains(header, "Code generated") && strings.Contains(header, "DO NOT EDIT") {
		return nil
	}

	name := strings.TrimPrefix(filepath.ToSlash(path), "../")
	// Struct tags like doc:"..." only end up in the OpenAPI document.
	tags := map[*ast.BasicLit]bool{}
	ast.Inspect(file, func(n ast.Node) bool {
		if field, ok := n.(*ast.Field); ok && field.Tag != nil {
			tags[field.Tag] = true
		}
		lit, ok := n.(*ast.BasicLit)
		if !ok || lit.Kind != token.STRING || tags[lit] {
			return true
		}
		value, err := strconv.Unquote(lit.Value)
		require.NoError(t, err)
		if ReplaceProductName(value) == value || isException(name, value) {
			return true
		}
		found = append(found, fmt.Sprintf("%s:%d: %q", name, fset.Position(lit.Pos()).Line, value))
		return true
	})
	return found
}

func isException(file, value string) bool {
	for _, part := range goLiteralExceptions[file] {
		if strings.Contains(value, part) {
			return true
		}
	}
	return false
}

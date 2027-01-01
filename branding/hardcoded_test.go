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
	"bytes"
	"fmt"
	"io/fs"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// Web source lines which keep the upstream name on purpose: file, the exact
// text. The rest of such a line is still checked.
var webSourceExceptions = map[string]string{
	// Names the export file of Vikunja itself
	"frontend/src/views/migrate/migrators.ts": `'Vikunja Export'`,
	// The hosted service of upstream
	"frontend/src/views/user/DesktopLogin.vue": `Vikunja Cloud`,
	// The replacement rule itself has to spell out what it replaces
	"frontend/src/branding/index.ts": `/(?<![A-Za-z0-9_])(?<!X-)Vikunja(?![A-Z0-9_])|ויקוניה/g`,
}

// Text containing the product name which may stay when the product is renamed:
// file, the exact text. The rest of such a line is still checked.
var brandNameExceptions = map[string]string{
	// Address of the fork's repository
	"Dockerfile": `github.com/dolistsrite/VikuShop-server`,
}

// repoFiles returns all files below the given files and folders, relative to
// the repository root and with forward slashes. Dependencies and build output
// are not sources.
func repoFiles(t *testing.T, roots ...string) (files []string) {
	for _, root := range roots {
		err := filepath.WalkDir(filepath.Join("..", filepath.FromSlash(root)), func(path string, d fs.DirEntry, err error) error {
			if err != nil {
				return err
			}
			if d.IsDir() {
				if d.Name() == "node_modules" || d.Name() == "dist" {
					return filepath.SkipDir
				}
				return nil
			}
			files = append(files, strings.TrimPrefix(filepath.ToSlash(path), "../"))
			return nil
		})
		require.NoError(t, err)
	}
	return files
}

// Renaming the product has to be a change of brand.json alone (followed by the
// asset script), so no other source may spell the name out.
func TestBrandNameOnlyInBrandJSON(t *testing.T) {
	skip := append(
		strings.Split(string(readRepoFile(t, "branding/"+generatedList)), "\n"),
		"branding/brand.json",
		"branding/hardcoded_test.go",
	)

	var found []string
	for _, path := range repoFiles(t,
		"pkg", "main.go", "branding",
		"frontend/src", "frontend/public", "frontend/index.html", "frontend/vite.config.ts",
		"mobile/src", "mobile/public", "mobile/index.html", "mobile/vite.config.ts", "mobile/manifest.json",
		"Dockerfile",
	) {
		if slices.Contains(skip, path) {
			continue
		}
		data := readRepoFile(t, path)
		// binary files
		if bytes.IndexByte(data, 0) >= 0 {
			continue
		}
		for i, line := range strings.Split(string(data), "\n") {
			checked := line
			if exception, ok := brandNameExceptions[path]; ok {
				checked = strings.ReplaceAll(checked, exception, "")
			}
			if strings.Contains(checked, Name()) || strings.Contains(checked, ShortName()) {
				found = append(found, fmt.Sprintf("%s:%d: %s", path, i+1, strings.TrimSpace(line)))
			}
		}
	}
	assert.Empty(t, found, "take the product name from brand.json here:\n%s", strings.Join(found, "\n"))
}

// TestWebSourcesHaveNoProductName finds user visible texts in the web apps
// which still carry the upstream name, for example after merging a new upstream
// version. Translations are branded when loaded.
func TestWebSourcesHaveNoProductName(t *testing.T) {
	var found []string
	for _, path := range repoFiles(t,
		"frontend/src", "frontend/index.html", "frontend/vite.config.ts",
		"mobile/src", "mobile/index.html",
	) {
		if !isCheckedWebSource(path) {
			continue
		}
		for i, line := range strings.Split(string(readRepoFile(t, path)), "\n") {
			checked := line
			if exception, ok := webSourceExceptions[path]; ok {
				checked = strings.ReplaceAll(checked, exception, "")
			}
			if isCommentLine(checked) || ReplaceProductName(checked) == checked {
				continue
			}
			found = append(found, fmt.Sprintf("%s:%d: %s", path, i+1, strings.TrimSpace(line)))
		}
	}
	assert.Empty(t, found, "use the product name from brand.json here:\n%s", strings.Join(found, "\n"))
}

func isCheckedWebSource(path string) bool {
	if strings.Contains(path, "client/generated/") || strings.Contains(path, "i18n/lang/") ||
		strings.HasSuffix(path, ".test.ts") || strings.HasSuffix(path, ".spec.ts") {
		return false
	}
	return slices.Contains([]string{".ts", ".vue", ".html", ".js", ".svg"}, filepath.Ext(path))
}

func isCommentLine(line string) bool {
	trimmed := strings.TrimSpace(line)
	for _, prefix := range []string{"//", "*", "/*", "<!--"} {
		if strings.HasPrefix(trimmed, prefix) {
			return true
		}
	}
	return false
}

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

package mcp

import (
	"testing"

	"code.vikunja.io/api/branding"

	"github.com/stretchr/testify/assert"
)

// The markdown files keep the upstream name, clients have to see ours.
func TestEmbeddedDocsUseTheProductName(t *testing.T) {
	texts := map[string]string{filterSyntaxURI: filterSyntax}
	for _, s := range loadTestSkills(t) {
		texts[s.prompt.Name+" description"] = s.prompt.Description
		texts[s.prompt.Name+" frontmatter"] = s.entry.Frontmatter.Description()
		texts[s.prompt.Name+" prompt"] = s.promptText
		for _, f := range s.files {
			texts[f.uri] = f.text
		}
	}
	for name, text := range texts {
		assert.Equal(t, branding.ReplaceProductName(text), text, name)
	}
}
